# order-service

Microservicio de ordenes de Visto (NestJS, hibrido). Consume la cola `order_queue` de RabbitMQ y expone solo `GET /health` por HTTP (uso interno, no es publico). Crea y consulta ordenes, reserva stock, consume los eventos de pago y expira las ordenes vencidas.

## Variables de entorno

Ver `.env.example`. La app falla al arrancar si falta una requerida.

| Variable         | Requerida | Default       | Descripcion                                                                |
| ---------------- | --------- | ------------- | -------------------------------------------------------------------------- |
| `NODE_ENV`       | no        | `development` | `development`, `test` o `production`                                       |
| `PORT`           | no        | `3104`        | Puerto HTTP (solo `/health`)                                               |
| `RABBITMQ_URL`   | si        | -             | URL de RabbitMQ (ej. `amqp://visto:visto@localhost:5672`)                  |
| `DATABASE_URL`   | si        | -             | Postgres `order_db` (ej. `postgresql://visto:visto@localhost:5432/order_db`) |
| `RPC_TIMEOUT_MS` | no        | `3000`        | Entero mayor o igual a 1. Timeout de las llamadas RPC internas; tiene que ser menor que el del gateway |
| `LOG_LEVEL`      | no        | `info`        | Nivel de pino                                                              |

## Como correrlo

```
docker compose up -d --wait postgres rabbitmq
cp .env.example .env
yarn workspace order-service prisma:migrate
yarn turbo dev --filter=order-service
```

## Scripts

- `yarn workspace order-service dev`: genera el cliente Prisma y arranca con watch.
- `yarn workspace order-service build` / `start`: compila y ejecuta `dist/main.js`.
- `yarn workspace order-service lint` / `typecheck` / `test`.
- `yarn workspace order-service test:integration`: Testcontainers con `postgres:17-alpine` (requiere Docker).
- `yarn workspace order-service prisma:generate` / `prisma:migrate` / `prisma:deploy`.

## Modelo de datos

Prisma 7 con `@prisma/adapter-pg` (pool de 5 conexiones). Ids uuid, columnas en snake_case, montos en pesos enteros. `user_id`, `variant_id` y `product_id` referencian datos de otros servicios (sin claves foraneas).

| Tabla | Descripcion | Claves e indices |
| --- | --- | --- |
| `orders` | Orden: `status` (`PENDING_PAYMENT`, `PAID`, `CANCELLED`, `SHIPPED`), `total`, `item_count`, `checkout_session_id`, `expires_at`, `paid_at`, `cancelled_at`, `cancel_reason` (`PAYMENT_FAILED`, `EXPIRED`, `ADMIN`, `REPLACED`), `shipped_at`, `side_effects_settled_at` | unico `checkout_session_id`; indices `(user_id, created_at)`, `(status, expires_at)`, `(status, created_at)`, `(status, side_effects_settled_at)` |
| `order_items` | Lineas con snapshot del producto (slug, nombre, color, sku, imagen, `unit_price`, `quantity`, `line_total`) | FK `order_id` con borrado en cascada; indice `order_id` |
| `processed_events` | Eventos ya procesados (idempotencia): `event_id`, `event_name`, `processed_at` | PK `event_id` |

## Liquidacion de efectos secundarios

Toda transicion de estado pasa por `OrderLifecycleService`. Despues de pasar a `PAID` se confirma el stock en catalog y se vacia el carrito; despues de `CANCELLED` se libera el stock. Si el efecto obligatorio (confirmar o liberar stock) termina bien, se setea `side_effects_settled_at`; si falla, se loguea el error, se propaga y la columna queda en `null`. Vaciar el carrito es best effort: si falla solo se loguea un warn y no se reintenta (para no borrar items que el cliente agregue despues de pagar). `markShipped` solo transiciona.

`settle(orderId)` reintenta el efecto obligatorio segun el estado actual (`PAID`/`SHIPPED` confirma, `CANCELLED` libera; es idempotente por `orderId` en catalog) y setea la columna. Un 409 o 404 de catalog se loguea como error y la orden se marca liquidada para no reintentar para siempre; un 503 se propaga y queda pendiente. Un `markPaid`/`cancel` duplicado sobre una orden sin liquidar tambien llama a `settle`. `findUnsettledOrderIds(olderThan, limit)` lista las ordenes pendientes de liquidar (para el job de reconciliacion).

## Pedidos (handlers RPC)

Cola `order_queue`. Todos los patterns salen de `ORDER_PATTERNS`.

| Pattern | Rol | Descripcion |
| --- | --- | --- |
| `order.create` | cliente | Crea una orden desde el carrito del usuario |
| `order.list-mine` | cliente | Ordenes del usuario, `createdAt` descendente, paginadas |
| `order.get-mine` | cliente | Detalle de una orden propia; otra orden o uuid invalido responde 404 `Pedido no encontrado.` |
| `order.list-all` | admin | Todas las ordenes, paginadas, filtros opcionales `status` y `userId` |
| `order.update-status` | admin | `PENDING_PAYMENT -> CANCELLED` o `PAID -> SHIPPED` |

### Creacion de la orden

1. Reemplaza las ordenes `PENDING_PAYMENT` previas del usuario: expira su sesion de Stripe en payment-service; si ya estaba pagada la marca `PAID` y responde 409, si no la cancela con motivo `REPLACED`.
2. Lee el carrito: vacio o con productos no disponibles responde 409.
3. Reserva stock en catalog (su 409 se propaga tal cual).
4. Crea la orden con sus items copiados del carrito en una sola transaccion (vence a los `ORDER_RULES.PAYMENT_WINDOW_MINUTES`). Si falla, libera el stock.
5. Crea la sesion de checkout; si falla, cancela la orden con `PAYMENT_FAILED` (libera stock) y relanza el error original.
6. Guarda `checkout_session_id` y el vencimiento que devuelve payment-service, publica `order.created` (hoy `EVENT_SUBSCRIBERS` no tiene colas suscriptoras, asi que solo se registra en el log; un fallo al publicar solo se loguea) y devuelve `{ orderId, checkoutUrl, expiresAt }`.

La cancelacion del admin usa el mismo flujo de expirar sesion antes de cancelar. Si una transicion pierde una carrera responde 409 `No se puede pasar el pedido de X a Y.`

## Tests de integracion

`yarn workspace order-service test:integration` (requiere Docker). `test/order-schema.int-spec.ts` aplica las migraciones en un Postgres efimero y verifica unicos, cascada de items y claves foraneas. `test/order-flow.int-spec.ts` verifica la creacion de ordenes (items con precios copiados, reemplazo de pendientes) y el aislamiento por usuario. `test/events-expiration.int-spec.ts` cubre el consumo de eventos de pago y el job de expiracion.

## Eventos de pago

`PaymentEventsController` consume `payment.succeeded` y `payment.failed` (publicados por payment-service a `order_queue`). Los mensajes que no pasan `isEventMessage` o no tienen la forma esperada se ignoran con un warn. `PaymentEventsService` es idempotente por `eventId`: si ya existe en `processed_events` lo saltea; si no, llama a `markPaid` (succeeded) o `cancel` con `PAYMENT_FAILED` (failed) y **solo despues** registra el evento. Una carrera sobre la clave unica cuenta como ya procesado. Si el lifecycle falla se loguea el error y se relanza sin registrar el evento (el mensaje se ackea igual; el job de reconciliacion lo corrige y un reintento de Stripe puede reprocesarlo). Si la orden no existe se loguea un warn y el evento se registra igual.

## Job de expiracion

`ExpirationService` corre cada 60 s (`@Interval`, `ScheduleModule.forRoot()` en `AppModule`) con un `correlationId` nuevo por corrida y un flag `isRunning` en memoria que evita corridas solapadas. `runOnce(now)` hace dos pasos y loguea un resumen con conteos:

1. Ordenes `PENDING_PAYMENT` con `expires_at < now` (mas viejas primero, hasta `ORDER_RULES.EXPIRATION_BATCH_SIZE`): se llama a `payment.expireCheckoutSession`; `ALREADY_PAID` ejecuta `markPaid`, `EXPIRED` o `NOT_FOUND` ejecuta `cancel` con `EXPIRED`.
2. Reconciliacion: `findUnsettledOrderIds(now - 60 s, batch)` y `settle` por cada orden.

Un error en una orden se loguea y no corta el lote. Con varias replicas es seguro porque las transiciones del lifecycle son `updateMany` condicionales por estado y `settle` es idempotente; a lo sumo se repite trabajo redundante.

## Dependencias

`@nestjs/schedule` se usa para el job de expiracion de ordenes.
