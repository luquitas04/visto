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
