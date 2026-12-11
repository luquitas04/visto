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

`tests/e2e/purchase-flow.mjs` recorre el flujo completo contra el stack en Docker (registro, carrito, pedido con reserva de stock, webhook firmado de pago, expiración, reemplazo, transiciones de admin y control de acceso) e imprime una tabla con cada código de estado. No necesita cuenta de Stripe: `tests/e2e/fake-stripe/` es un servidor HTTP mínimo que implementa solo crear, obtener y expirar sesiones de Checkout, y el script firma los webhooks con `stripe.webhooks.generateTestHeaderString`.

```
docker compose -f docker-compose.yml -f docker-compose.e2e.yml --profile e2e up -d --build --wait
node tests/e2e/purchase-flow.mjs
```

- El perfil `e2e` levanta `fake-stripe` (puerto 12111) y `docker-compose.e2e.yml` apunta payment-service a él con `STRIPE_API_BASE_URL=http://fake-stripe:12111`. Un `docker compose up` normal no lo arranca.
- Requiere el catálogo y el admin sembrados (`admin@visto.local`, ver `services/auth-service/.env.example`) y que el secreto del webhook coincida con el de compose (`STRIPE_WEBHOOK_SECRET`, por defecto `whsec_local_placeholder`).
- Variables opcionales del script: `API_URL`, `FAKE_STRIPE_URL`, `STRIPE_WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `E2E_PRODUCT_SLUG`.
- El caso del job de expiración fuerza `expires_at` con `docker compose exec postgres psql` y espera hasta 90 s (el job corre cada 60 s), así que el script tarda alrededor de un minuto y medio.
- Sale con código 1 si algún chequeo falla. Cada corrida crea clientes y pedidos nuevos; el stock queda igual al inicial salvo el pedido pagado (2 unidades).
