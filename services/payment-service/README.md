# payment-service

Microservicio de pagos de Visto (NestJS, hibrido). Consume la cola `payment_queue` de RabbitMQ y expone solo `GET /health` por HTTP (uso interno, no es publico). Solo este servicio habla con Stripe (Checkout Sessions y webhook).

## Variables de entorno

Ver `.env.example`. La app falla al arrancar si falta una requerida. Nunca commitear claves reales.

| Variable                | Requerida | Default       | Descripcion                                                                 |
| ----------------------- | --------- | ------------- | --------------------------------------------------------------------------- |
| `NODE_ENV`              | no        | `development` | `development`, `test` o `production`                                        |
| `PORT`                  | no        | `3105`        | Puerto HTTP (solo `/health`)                                                |
| `RABBITMQ_URL`          | si        | -             | URL de RabbitMQ                                                             |
| `DATABASE_URL`          | si        | -             | Postgres `payment_db` (ej. `postgresql://visto:visto@localhost:5432/payment_db`) |
| `STRIPE_SECRET_KEY`     | si        | -             | Debe empezar con `sk_test_` o `sk_live_`                                    |
| `STRIPE_WEBHOOK_SECRET` | si        | -             | Debe empezar con `whsec_`                                                   |
| `CHECKOUT_SUCCESS_URL`  | si        | -             | URL http/https (acepta localhost) a la que vuelve Stripe tras pagar; puede llevar el placeholder `{ORDER_ID}` |
| `CHECKOUT_CANCEL_URL`   | si        | -             | Igual que la anterior, para un checkout cancelado                           |
| `STRIPE_API_BASE_URL`   | no        | -             | Solo local/e2e: URL http/https de un Stripe falso (ej. `http://fake-stripe:12111`). Si no se define se usa la API real de Stripe. Nunca en produccion |
| `LOG_LEVEL`             | no        | `info`        | Nivel de pino                                                               |

## Como correrlo

```
docker compose up -d --wait postgres rabbitmq
cp .env.example .env
yarn workspace payment-service prisma:migrate
yarn turbo dev --filter=payment-service
```

## Scripts

- `yarn workspace payment-service dev`: genera el cliente Prisma y arranca con watch.
- `yarn workspace payment-service build` / `start`: compila y ejecuta `dist/main.js`.
- `yarn workspace payment-service lint` / `typecheck` / `test`.
- `yarn workspace payment-service test:integration`: Testcontainers con `postgres:17-alpine` (requiere Docker).
- `yarn workspace payment-service prisma:generate` / `prisma:migrate` / `prisma:deploy`.

## Modelo de datos

Prisma 7 con `@prisma/adapter-pg` (pool de 5 conexiones). Ids uuid, columnas en snake_case. Montos en pesos enteros; solo este servicio convertira a centavos al hablar con Stripe.

| Tabla | Descripcion | Claves |
| --- | --- | --- |
| `payments` | Pago por orden: `order_id`, `user_id`, `stripe_session_id`, `checkout_url`, `amount`, `currency`, `status` (`PENDING`, `SUCCEEDED`, `FAILED`, `EXPIRED`), `expires_at` | unicos `order_id` y `stripe_session_id` |
| `processed_stripe_events` | Eventos de Stripe ya procesados (idempotencia del webhook): `id`, `type`, `processed_at` | PK `id` (id del evento de Stripe) |

## Tests de integracion

`yarn workspace payment-service test:integration` (requiere Docker). `test/payment-schema.int-spec.ts` aplica las migraciones y verifica los unicos de ambas tablas. `test/payment-flow.int-spec.ts` prueba contra Postgres (con `StripeGateway` y `EventPublisher` simulados) la idempotencia de la creacion por `orderId` y del webhook (un solo publish y un solo evento registrado).

## Patrones RPC

Constantes en `PAYMENT_PATTERNS` de `@visto/contracts`.

| Patron | Quien llama | Descripcion |
| --- | --- | --- |
| `payment.create-checkout-session` | order-service (meta con el `userId` del cliente) | Crea la sesion de Stripe Checkout y el `Payment` PENDING |
| `payment.expire-checkout-session` | order-service | Expira la sesion de un pedido (sin usuario) |
| `payment.handle-webhook` | api-gateway (`POST /payments/webhook`) | Verifica y procesa un evento de Stripe |

## Sesiones de Checkout

- Valida items no vacios, `quantity` entero >= 1, `unitPrice` entero >= 0 y `total == suma(unitPrice * quantity)` (400 si no).
- Idempotente por `orderId`: si ya hay un `Payment` PENDING lo devuelve sin crear otra sesion; si esta en otro estado responde 409. Ademas Stripe recibe la idempotency key `checkout-session-<orderId>`.
- Convierte pesos a centavos (`STRIPE_MINOR_UNITS_PER_PESO`, x100) solo aqui. Moneda `ars`. Las imagenes solo se envian si son URLs `https` absolutas.
- `expires_at`: Stripe exige al menos 30 minutos; se usa `max(expiresAt pedido, ahora + 31 min)` y se devuelve el valor efectivo (order-service lo guarda).
- `success_url` / `cancel_url` salen del entorno con `{ORDER_ID}` reemplazado.
- Errores de Stripe: 503 `El servicio de pagos no esta disponible...` (se loguea la causa, nunca claves).

`expire-checkout-session` devuelve `NOT_FOUND` (sin pago), `ALREADY_PAID` (pago SUCCEEDED o sesion completa y pagada, que se marca SUCCEEDED sin evento) o `EXPIRED` (FAILED/EXPIRED, o sesion abierta que se expira en Stripe, o ya expirada). Una sesion completa pero no pagada (metodo asincrono pendiente) responde 409.

## Webhook

1. Se decodifica `rawBodyBase64` y `stripe.webhooks.constructEvent` verifica la firma con `STRIPE_WEBHOOK_SECRET` (400 `Firma del webhook invalida.` si falla).
2. Si el `event.id` ya esta en `processed_stripe_events` se responde `{ received: true, isDuplicate: true }` sin efectos.
3. Segun el tipo:
   - `checkout.session.completed` con `paid` / `no_payment_required` y `checkout.session.async_payment_succeeded`: Payment -> SUCCEEDED y evento `payment.succeeded`.
   - `checkout.session.completed` con `unpaid`: sin cambios.
   - `checkout.session.async_payment_failed`: FAILED y `payment.failed` (reason `FAILED`).
   - `checkout.session.expired`: EXPIRED y `payment.failed` (reason `EXPIRED`). Si el pago ya esta SUCCEEDED no se hace nada.
   - Otros tipos, o sesiones sin `Payment` (se busca por session id y luego por `metadata.orderId`; se loguea warn): solo se registran.
4. Orden: actualizar el pago, publicar el evento (con `eventId = event.id` y el `correlationId` del mensaje) y recien despues insertar en `processed_stripe_events`. Si publicar falla se responde 503 para que Stripe reintente; el duplicado eventual lo descarta order-service por `eventId`.

## Probar en local con Stripe CLI

```
stripe login
stripe listen --forward-to localhost:3000/payments/webhook
```

Copiar el `whsec_...` que imprime a `STRIPE_WEBHOOK_SECRET` en `.env` (y la clave de test a `STRIPE_SECRET_KEY`). Las claves van solo en `.env`, nunca en el codigo. Luego `stripe trigger checkout.session.completed` o pagar una sesion real con la tarjeta `4242 4242 4242 4242`.

## Probar sin cuenta de Stripe (e2e)

`STRIPE_API_BASE_URL` apunta el cliente a `tests/e2e/fake-stripe`, un servidor falso que implementa solo crear, obtener y expirar sesiones. Ver `docs/testing.md` para correr el flujo completo de compra.

## Dependencias

`stripe` (SDK oficial) se usa a traves de `StripeGateway`, que encapsula todas las llamadas y mapea fallos a 503.
