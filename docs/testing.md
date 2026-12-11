# Tests

| Tipo | Herramienta | Qué cubre | Cuándo corre |
| --- | --- | --- | --- |
| Unitarios (backend) | Jest | Lógica de negocio de cada service, con dependencias mockeadas | Cada push |
| Unitarios (domain) | Vitest | Funciones puras de `packages/domain` | Cada push |
| Integración (backend) | Jest + Testcontainers | Servicio contra Postgres y RabbitMQ reales | Cada Merge Request |
| E2E (API) | Jest + supertest | Flujo registro → login → carrito → pedido a través del gateway | Cada Merge Request |
| E2E (web) | Playwright | Navegar el catálogo, agregar al carrito, pagar con tarjeta de prueba | Cada Merge Request |
| Carga | k6 | 100 usuarios virtuales navegando y comprando durante 5 minutos | Manual, antes de cada release |

Reglas:
- Toda lógica de negocio nueva viene con sus tests. Todo bug corregido viene con un test que lo reproduce.
- Cobertura mínima del **80 %** en los `service` del backend y en `packages/domain`. No se persigue cobertura en controllers ni en código generado.
- Los tests no dependen del orden ni de datos de otros tests. Cada uno prepara y limpia lo suyo.
- **Criterio de aceptación de la prueba de carga:** con 100 usuarios virtuales se cumplen la latencia p95 y la tasa de error de la tabla de capacidad.

## Flujo de compra E2E sin Stripe real

La suite `@visto/e2e` (`tests/e2e`, Jest + supertest) recorre el flujo contra el stack en Docker: registro y login, catálogo, carrito y lista de deseos, pedido con reserva de stock, webhook firmado de pago, expiración, reemplazo, transiciones de admin y control de acceso. Son 26 tests en 7 suites (`auth`, `catalog`, `cart-wishlist`, `purchase`, `expiration`, `admin-orders`, `access`). No necesita cuenta de Stripe: `tests/e2e/fake-stripe/` es un servidor HTTP mínimo que implementa solo crear, obtener y expirar sesiones de Checkout, y los specs firman los webhooks con `stripe.webhooks.generateTestHeaderString`.

```
docker compose -f docker-compose.yml -f docker-compose.e2e.yml --profile e2e up -d --build --wait
yarn test:e2e
```

- Corre con `--runInBand` y tarda cerca de 1 minuto, casi todo la espera del job de expiración (cada 60 s). No forma parte de `yarn test`.
- El perfil `e2e` levanta `fake-stripe` (puerto 12111) y `docker-compose.e2e.yml` apunta payment-service a él con `STRIPE_API_BASE_URL=http://fake-stripe:12111`. Un `docker compose up` normal no lo arranca.
- Requiere el catálogo y el admin sembrados (`admin@visto.local`, ver `services/auth-service/.env.example`) y que el secreto del webhook coincida con el de compose (`STRIPE_WEBHOOK_SECRET`, por defecto `whsec_local_placeholder`).
- Variables opcionales: `API_URL`, `FAKE_STRIPE_URL`, `STRIPE_WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `E2E_PRODUCT_SLUG`.
- El spec de expiración fuerza `expires_at` con `docker compose exec postgres psql`, así que Docker debe estar en el PATH.
- Cada spec crea sus propios clientes; el login está limitado a 10 por minuto en el gateway, así que no conviene correr la suite en bucle. Detalle en `tests/e2e/README.md`.

## Prueba de carga

El detalle (qué mide, variables, cómo leer el resultado) está en [`tests/load/README.md`](../tests/load/README.md). Simula 100 usuarios virtuales durante 5 minutos (80 navegan, 20 compran) con k6 contra el stack en Docker y Stripe falso. `docker-compose.load.yml` sube los límites de rate limiting del gateway.

```
docker compose -f docker-compose.yml -f docker-compose.e2e.yml -f docker-compose.load.yml --profile e2e up -d --build --wait
docker compose -f docker-compose.yml -f docker-compose.e2e.yml -f docker-compose.load.yml --profile e2e --profile load run --rm --no-deps k6
```

Umbrales (k6 sale con código distinto de 0 si alguno falla):

| Métrica | Umbral |
| --- | --- |
| `http_req_duration{type:read}` | p(95) < 300 ms |
| `http_req_duration{type:create_order}` | p(95) < 800 ms |
| `http_req_failed` | tasa < 1 % |
| `checks` | tasa > 99 % |

Resultados medidos: [Resultado de la prueba de carga](architecture.md#resultado-de-la-prueba-de-carga).
