# Prueba de carga (k6)

Simula 100 usuarios virtuales durante 5 minutos contra el stack en Docker: 80 navegan el catálogo (`browsers`) y 20 compran (`buyers`). Es el criterio de aceptación de `docs/testing.md`: con 100 usuarios se cumplen la latencia p95 y la tasa de error de la tabla de capacidad.

## Qué mide

- `browsers`: listado de productos con página, orden y filtros al azar, y detalle por slug. Sin autenticación.
- `buyers`: agregar 1 unidad al carrito, `POST /orders`, webhook firmado `checkout.session.completed` (el pedido pasa a `PAID`) y `GET /orders/:id`. Un 409 (sin stock o carrito inválido) se cuenta aparte y no es un fallo.
- Pausa de 1 a 3 s entre pasos.
- Stripe es el falso de `tests/e2e/fake-stripe`, así que la latencia real de Stripe queda excluida.

`setup()` crea 20 clientes con emails únicos por corrida y, con el admin, sube a 100000 el stock de hasta 6 variantes comprables. Así 5 minutos de compras no agotan el stock. El stock de esas variantes queda modificado en la base local.

## Umbrales

| Métrica | Umbral |
| --- | --- |
| `http_req_duration{type:read}` | p(95) < 300 ms |
| `http_req_duration{type:create_order}` | p(95) < 800 ms |
| `http_req_failed` | tasa < 1 % |
| `checks` | tasa > 99 % |

Cada request lleva el tag `type` (`read`, `create_order`, `write`) y `name` (endpoint), útil para ver dónde se va el tiempo.

## Cómo correrla

k6 corre con la imagen `grafana/k6`, sin dependencias en el repo. El archivo `docker-compose.load.yml` sube los límites de rate limiting del gateway (`THROTTLE_LIMIT` y `LOGIN_THROTTLE_LIMIT`, 100000), porque k6 envía todo desde una sola IP.

```
docker compose -f docker-compose.yml -f docker-compose.e2e.yml -f docker-compose.load.yml --profile e2e up -d --build --wait
docker compose -f docker-compose.yml -f docker-compose.e2e.yml -f docker-compose.load.yml --profile e2e --profile load run --rm --no-deps k6
```

Smoke de 30 s con 10 usuarios:

```
BROWSER_VUS=8 BUYER_VUS=2 DURATION=30s docker compose -f docker-compose.yml -f docker-compose.e2e.yml -f docker-compose.load.yml --profile e2e --profile load run --rm --no-deps k6
```

Para volver a los límites normales, levantar el stack sin `docker-compose.load.yml`.

## Variables de entorno

| Variable | Por defecto | Uso |
| --- | --- | --- |
| `BROWSER_VUS` | 80 | Usuarios que navegan |
| `BUYER_VUS` | 20 | Usuarios que compran (se registran en `setup()`) |
| `DURATION` | 5m | Duración de cada escenario |
| `BASE_URL` | `http://api-gateway:3000` en compose | URL del gateway |
| `STRIPE_WEBHOOK_SECRET` | `whsec_local_placeholder` | Debe coincidir con payment-service |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@visto.local` / `change-me-admin-123` | Admin sembrado para subir el stock |
| `LOAD_THROTTLE_LIMIT` | 100000 | Límite por minuto del gateway durante la prueba |

## Cómo leer el resultado

- Al terminar k6 imprime el resumen y marca cada umbral con check (cumplido) o cruz (no cumplido). El proceso sale con código distinto de 0 si algún umbral falla.
- `tests/load/results/summary.json` guarda el resumen completo (ignorado por git).
- Métricas propias: `orders_created`, `orders_paid`, `orders_conflict`, `cart_conflict`. `orders_paid` debería acercarse a `orders_created`; la diferencia son pedidos que el webhook aún no procesó al consultar.
- Para el detalle por endpoint, filtrar el JSON por el tag `name`.

## Advertencias

- k6 y todo el stack corren en el mismo host y compiten por CPU, así que los números son más pesimistas que con k6 en una máquina aparte.
- El resumen usa `jslib.k6.io`, por lo que k6 necesita salida a internet al iniciar.
- En Linux, la carpeta `tests/load/results` debe ser escribible por el usuario del contenedor (uid 12345).
- Los pedidos pagados consumen stock de forma permanente y cada corrida crea clientes y pedidos nuevos.
