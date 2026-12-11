# order-service

Microservicio de ordenes de Visto (NestJS, hibrido). Consume la cola `order_queue` de RabbitMQ y expone solo `GET /health` por HTTP (uso interno, no es publico). Por ahora es solo el esqueleto: sin handlers ni logica de negocio.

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
| `orders` | Orden: `status` (`PENDING_PAYMENT`, `PAID`, `CANCELLED`, `SHIPPED`), `total`, `item_count`, `checkout_session_id`, `expires_at`, `paid_at`, `cancelled_at`, `cancel_reason` (`PAYMENT_FAILED`, `EXPIRED`, `ADMIN`), `shipped_at`, `side_effects_settled_at` | unico `checkout_session_id`; indices `(user_id, created_at)`, `(status, expires_at)`, `(status, created_at)`, `(status, side_effects_settled_at)` |
| `order_items` | Lineas con snapshot del producto (slug, nombre, color, sku, imagen, `unit_price`, `quantity`, `line_total`) | FK `order_id` con borrado en cascada; indice `order_id` |
| `processed_events` | Eventos ya procesados (idempotencia): `event_id`, `event_name`, `processed_at` | PK `event_id` |

## Liquidacion de efectos secundarios

Toda transicion de estado pasa por `OrderLifecycleService`. Despues de pasar a `PAID` se confirma el stock en catalog y se vacia el carrito; despues de `CANCELLED` se libera el stock. Si el efecto obligatorio (confirmar o liberar stock) termina bien, se setea `side_effects_settled_at`; si falla, se loguea el error, se propaga y la columna queda en `null`. Vaciar el carrito es best effort: si falla solo se loguea un warn y no se reintenta (para no borrar items que el cliente agregue despues de pagar). `markShipped` solo transiciona.

`settle(orderId)` reintenta el efecto obligatorio segun el estado actual (`PAID`/`SHIPPED` confirma, `CANCELLED` libera; es idempotente por `orderId` en catalog) y setea la columna. Un 409 o 404 de catalog se loguea como error y la orden se marca liquidada para no reintentar para siempre; un 503 se propaga y queda pendiente. Un `markPaid`/`cancel` duplicado sobre una orden sin liquidar tambien llama a `settle`. `findUnsettledOrderIds(olderThan, limit)` lista las ordenes pendientes de liquidar (para el job de reconciliacion).

## Tests de integracion

`yarn workspace order-service test:integration` (requiere Docker). `test/order-schema.int-spec.ts` aplica las migraciones en un Postgres efimero y verifica unicos, cascada de items y claves foraneas.

## Dependencias

`@nestjs/schedule` esta instalado para el job de expiracion de ordenes; todavia no se usa.
