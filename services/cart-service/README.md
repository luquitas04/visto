# cart-service

Microservicio de carrito y wishlist de Visto (NestJS, hibrido). Consume la cola `cart_queue` de RabbitMQ y expone solo `GET /health` por HTTP (uso interno, no es publico). Incluye los handlers de carrito y wishlist, con precio y stock siempre leidos de catalog-service.

## Variables de entorno

Ver `.env.example`. La app falla al arrancar si falta una requerida.

| Variable         | Requerida | Default       | Descripcion                                                                |
| ---------------- | --------- | ------------- | -------------------------------------------------------------------------- |
| `NODE_ENV`       | no        | `development` | `development`, `test` o `production`                                       |
| `PORT`           | no        | `3103`        | Puerto HTTP (solo `/health`)                                               |
| `RABBITMQ_URL`   | si        | -             | URL de RabbitMQ (ej. `amqp://visto:visto@localhost:5672`)                  |
| `DATABASE_URL`   | si        | -             | Postgres `cart_db` (ej. `postgresql://visto:visto@localhost:5432/cart_db`) |
| `RPC_TIMEOUT_MS` | no        | `3000`        | Entero mayor o igual a 1. Timeout de las llamadas RPC a catalog-service; tiene que ser menor que el del gateway |
| `LOG_LEVEL`      | no        | `info`        | Nivel de pino                                                              |

## Como correrlo

```
docker compose up -d --wait postgres rabbitmq
cp .env.example .env
yarn workspace cart-service prisma:migrate
yarn turbo dev --filter=cart-service
```

## Scripts

- `yarn workspace cart-service dev`: genera el cliente Prisma y arranca con watch.
- `yarn workspace cart-service build` / `start`: compila y ejecuta `dist/main.js`.
- `yarn workspace cart-service lint` / `typecheck` / `test`.
- `yarn workspace cart-service test:integration`: Testcontainers con `postgres:17-alpine` (requiere Docker). Ver Tests de integracion.
- `yarn workspace cart-service prisma:generate`: genera el cliente en `src/generated/prisma` (ignorado por git).
- `yarn workspace cart-service prisma:migrate`: `prisma migrate dev`.
- `yarn workspace cart-service prisma:deploy`: `prisma migrate deploy`.

Con Turborepo el cliente Prisma se genera antes automaticamente (tarea `prisma:generate`).

## Modelo de datos

Prisma 7 con `@prisma/adapter-pg` (pool de 5 conexiones). Ids uuid, columnas en snake_case. No hay claves foraneas: `user_id`, `variant_id` y `product_id` referencian datos de otros servicios.

| Tabla | Descripcion | Claves y restricciones |
| --- | --- | --- |
| `cart_items` | Items del carrito: `user_id`, `variant_id`, `quantity`, `created_at`, `updated_at` | unico `(user_id, variant_id)` |
| `wishlist_items` | Productos favoritos: `user_id`, `product_id`, `created_at` | unico `(user_id, product_id)` |

## Dependencia de catalog-service

`CatalogModule` (`src/catalog/`) exporta `CatalogClient`, el cliente RPC tipado hacia `catalog_queue`: `getVariants(variantIds, meta)` y `getProductSummaries(productIds, meta)`. Reenvia el `meta` del llamador, usa `RPC_TIMEOUT_MS` y mapea los errores: un error remoto se relanza con el mismo status y mensaje; timeout o cola caida responden 503 `El catálogo no está disponible. Intentá de nuevo en unos minutos.` y se loguea la causa.

## Endpoints

- `GET /health`: 200 si la base de datos y RabbitMQ (`cart_queue`) responden, 503 si no.

## Patrones RPC (cola `cart_queue`)

Todos reciben `{ meta, data }` y exigen `meta.userId` (401 `Sesión inválida o vencida.` si falta); los payloads nunca llevan el usuario. Los de wishlist se documentan aparte.

## Carrito

| Patron | Payload | Respuesta |
| --- | --- | --- |
| `CART_PATTERNS.GET` | - | `CartView` |
| `CART_PATTERNS.ADD_ITEM` | `{ variantId, quantity }` (suma a la cantidad existente) | `CartView` |
| `CART_PATTERNS.UPDATE_ITEM` | `{ variantId, quantity }` (cantidad absoluta) | `CartView` |
| `CART_PATTERNS.REMOVE_ITEM` | `{ variantId }` (idempotente) | `CartView` |
| `CART_PATTERNS.CLEAR` | - | `CartView` vacio |

Vista (`buildCartView`): filas ordenadas por `createdAt`; una sola llamada a `getVariants` con todas las variantes (si el carrito esta vacio no se llama al catalogo). Precios en pesos enteros: `lineTotal = unitPrice * quantity`. `isPurchasable = variante comprable && quantity <= stock`. `subtotal` suma solo lineas comprables; `itemCount` suma las cantidades de todas las lineas; `hasUnavailableItems` es true si alguna linea no es comprable. Una fila cuya variante no devuelve el catalogo se omite.

Reglas y errores:

| Codigo | Caso |
| --- | --- |
| 400 | `La cantidad no es válida.` (no entera o menor que 1) |
| 401 | Falta `meta.userId` |
| 404 | `La variante no existe.` (ADD/UPDATE) · `La variante no está en el carrito.` (UPDATE) |
| 409 | `La variante no está disponible.` · `Solo hay N unidades disponibles.` (cantidad final mayor al stock) · maximo de unidades por variante (`CART_RULES.MAX_QUANTITY`) · `El carrito alcanzó el máximo de productos distintos.` (solo al crear una linea nueva, `CART_RULES.MAX_ITEMS`) |
| 503 | catalog-service no disponible (propagado de `CatalogClient`) |

order-service usara `GET` y `CLEAR` con el `meta` del cliente.

## Wishlist

`WishlistModule` (`src/wishlist/`) guarda productos (no variantes) por usuario. Todos los handlers exigen sesion (`meta.userId`, 401 si falta) y los payloads nunca llevan `userId`. Todos responden `WishlistView`: `{ items: [{ product: ProductSummary, addedAt }] }`, del mas reciente al mas antiguo.

| Patron | Payload | Comportamiento |
| --- | --- | --- |
| `cart.get-wishlist` | - | Lista los favoritos. Sin filas devuelve `{ items: [] }` sin llamar a catalog. Los productos inactivos se muestran (`isPurchasable: false`); los que catalog ya no devuelve se omiten. |
| `cart.add-wishlist-item` | `{ productId }` | Idempotente: si ya existe devuelve la vista sin errores. Si no, verifica el producto en catalog y agrega. Un duplicado concurrente se ignora (`skipDuplicates`). |
| `cart.remove-wishlist-item` | `{ productId }` | Idempotente: no falla si el producto no estaba. |

Errores: 401 sin sesion; 404 `El producto no existe.`; 409 `Tu lista de favoritos está llena.` (limite `CART_RULES.MAX_WISHLIST_ITEMS`); 503 si catalog no responde.

## Tests de integracion

`yarn workspace cart-service test:integration` (requiere Docker). Levanta `postgres:17-alpine` con Testcontainers, aplica las migraciones y arma un modulo de Nest de prueba con el `PrismaService` real y los controllers de carrito y wishlist. `CatalogClient` se reemplaza por un stub en memoria (`test/support/cart-test-app.ts`) que devuelve `VariantAvailability` y `ProductSummary` controlados, o falla con 503. No se levanta RabbitMQ: el transporte lo cubren los tests de nest-common y el smoke con Docker.

- `test/cart-schema.int-spec.ts`: unicos de ambas tablas.
- `test/cart.int-spec.ts`: suma de cantidades, limite de stock, `MAX_ITEMS` solo en lineas nuevas, update/remove/clear, lineas no disponibles fuera del subtotal, aislamiento entre usuarios y propagacion del 503.
- `test/wishlist.int-spec.ts`: add/remove idempotentes, orden mas reciente primero, producto inactivo visible, limite (409), aislamiento y 503.
