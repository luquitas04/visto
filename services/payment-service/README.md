# payment-service

Microservicio de pagos de Visto (NestJS, hibrido). Consume la cola `payment_queue` de RabbitMQ y expone solo `GET /health` por HTTP (uso interno, no es publico). Por ahora es solo el esqueleto: sin handlers ni logica de negocio. Solo este servicio habla con Stripe.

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

`yarn workspace payment-service test:integration` (requiere Docker). `test/payment-schema.int-spec.ts` aplica las migraciones y verifica los unicos de ambas tablas.

## Dependencias

El SDK oficial `stripe` esta instalado pero todavia no se usa.
