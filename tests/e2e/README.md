# @visto/e2e

Suite E2E de la API con Jest + supertest. Recorre el flujo registro, login, carrito y pedido a través del API Gateway, con Stripe simulado por `fake-stripe/`.

## Qué cubre

| Spec | Casos |
| --- | --- |
| `auth` | Registro, login, contraseña incorrecta (401), login del admin, token ausente o inválido (401) |
| `catalog` | Listado `{ data, meta }`, producto por slug, slug inexistente (404) |
| `cart-wishlist` | Carrito vacío, agregar, actualizar y quitar ítems, cantidad inválida (400), lista de deseos |
| `purchase` | Pedido con reserva de stock, webhook firmado de pago, carrito vaciado, webhook repetido idempotente, sesión expirada (`PAYMENT_FAILED` y stock liberado), pedido reemplazado (`REPLACED`) |
| `expiration` | El job de expiración cancela el pedido (`EXPIRED`), expira la sesión en Stripe y libera el stock |
| `admin-orders` | `PAID` a `SHIPPED` (200), transición inválida (409), cliente sin permiso (403) |
| `access` | Pedido ajeno (404), sin token (401), webhook sin firma o con firma inválida (400) |

Cada spec crea sus propios clientes y calcula el stock como diferencia respecto al valor leído al inicio. Si la variante elegida tiene poco stock, la suite lo repone vía API de admin.

## Requisitos

- Stack levantado con el perfil `e2e`:

```
docker compose -f docker-compose.yml -f docker-compose.e2e.yml --profile e2e up -d --build --wait
```

- Catálogo y admin sembrados (`admin@visto.local`).
- Docker disponible en el PATH: el spec de expiración fuerza `expires_at` con `docker compose exec postgres psql` desde la raíz del repo.

## Cómo correrla

```
yarn test:e2e
```

Corre con `--runInBand` porque los specs comparten el stock del catálogo. No forma parte de `yarn test`: el paquete no define el script `test`.

Duración aproximada: 1 minuto, casi todo es la espera del job de expiración (corre cada 60 s).

El login está limitado a 10 por minuto en el gateway. La suite hace pocos logins (el del admin se comparte), pero no la corras en bucle sin pausas.

## Variables de entorno

| Variable | Valor por defecto |
| --- | --- |
| `API_URL` | `http://localhost:3000` |
| `FAKE_STRIPE_URL` | `http://localhost:12111` |
| `STRIPE_WEBHOOK_SECRET` | `whsec_local_placeholder` |
| `ADMIN_EMAIL` | `admin@visto.local` |
| `ADMIN_PASSWORD` | `change-me-admin-123` |
| `E2E_PRODUCT_SLUG` | `tinta` |
