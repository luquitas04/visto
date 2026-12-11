# catalog-service

Microservicio de catalogo de Visto (NestJS, hibrido). Consume la cola `catalog_queue` de RabbitMQ y expone solo `GET /health` por HTTP (uso interno, no es publico). Esta version contiene el esqueleto, el esquema de base de datos, la migracion inicial y los handlers publicos de lectura (productos y colecciones) y el CRUD admin de productos y variantes con alertas de stock bajo y los handlers internos de stock (consulta de variantes y reserva, liberacion y confirmacion de stock).

## Variables de entorno

Ver `.env.example`. La app falla al arrancar si falta una requerida.

| Variable              | Requerida | Default       | Descripcion                                                                      |
| --------------------- | --------- | ------------- | -------------------------------------------------------------------------------- |
| `NODE_ENV`            | no        | `development` | `development`, `test` o `production`                                             |
| `PORT`                | no        | `3102`        | Puerto HTTP (solo `/health`)                                                     |
| `RABBITMQ_URL`        | si        | -             | URL de RabbitMQ (ej. `amqp://visto:visto@localhost:5672`)                        |
| `DATABASE_URL`        | si        | -             | Postgres `catalog_db` (ej. `postgresql://visto:visto@localhost:5432/catalog_db`) |
| `LOW_STOCK_THRESHOLD` | no        | `10`          | Entero mayor o igual a 1. Umbral de stock bajo                                   |
| `LOG_LEVEL`           | no        | `info`        | Nivel de pino                                                                    |

## Como correrlo

```
docker compose up -d --wait postgres rabbitmq
cp .env.example .env
yarn workspace catalog-service prisma:migrate
yarn turbo dev --filter=catalog-service
```

## Scripts

- `yarn workspace catalog-service dev`: genera el cliente Prisma y arranca con watch.
- `yarn workspace catalog-service build` / `start`: compila y ejecuta `dist/main.js`.
- `yarn workspace catalog-service lint` / `typecheck` / `test`.
- `yarn workspace catalog-service test:integration`: Testcontainers con `postgres:17-alpine` y `rabbitmq:4-management-alpine` (requiere Docker). Aplica las migraciones, verifica los CHECK, el sku unico y el arranque de la app, y recorre por RabbitMQ los handlers de lectura y de admin.
- `yarn workspace catalog-service prisma:generate`: genera el cliente en `src/generated/prisma` (ignorado por git).
- `yarn workspace catalog-service prisma:migrate`: `prisma migrate dev`.
- `yarn workspace catalog-service prisma:deploy`: `prisma migrate deploy`.
- `yarn workspace catalog-service prisma:seed`: carga el catalogo de ejemplo (ver "Seed del catalogo").

Con Turborepo el cliente Prisma se genera antes automaticamente (tarea `prisma:generate`). Si corres un script suelto en un clon nuevo, ejecuta `prisma:generate` primero.

## Modelo de datos

Prisma 7 con `@prisma/adapter-pg` (pool de 5 conexiones). Ids uuid, columnas en snake_case. Los montos son pesos enteros, sin centavos.

| Tabla | Descripcion | Claves y restricciones |
| --- | --- | --- |
| `products` | Armazones: slug, nombre, descripcion, forma, material, talle, medidas en mm, `base_price`, `model_3d_url` | `slug` unico; CHECK `base_price > 0` y medidas `> 0`; indices por forma, material, talle, precio y `(is_active, created_at)` |
| `product_variants` | Variantes de color de un producto: color, `sku`, `stock`, `images`, `is_low_stock_alert_sent` | `sku` unico; FK a `products` (Restrict); CHECK `stock >= 0` |
| `collections` | Colecciones editoriales | `slug` unico |
| `collection_products` | Productos de una coleccion con `position` | PK `(collection_id, product_id)`; FKs en cascade; indice `(collection_id, position)` |
| `stock_reservations` | Reserva de stock por orden | `order_id` unico; estado `RESERVED`, `RELEASED` o `CONFIRMED` |
| `stock_reservation_items` | Items de una reserva | FK a la reserva (cascade) y a la variante (Restrict); CHECK `quantity > 0` |

Los CHECK se agregaron a mano en la migracion inicial (Prisma no los modela).

## Endpoints

- `GET /health`: 200 si la base de datos y RabbitMQ (`catalog_queue`) responden, 503 si no.

## Patrones RPC (cola `catalog_queue`)

| Pattern | Payload | Respuesta |
| --- | --- | --- |
| `CATALOG_PATTERNS.LIST_PRODUCTS` | `ListProductsPayload` | `{ data: ProductSummary[], meta: { page, pageSize, total } }` |
| `CATALOG_PATTERNS.GET_PRODUCT` | `{ slug }` | `ProductDetail`; 404 `Producto no encontrado.` |
| `CATALOG_PATTERNS.GET_COLLECTION` | `{ slug }` | `CollectionDetail`; 404 `Colección no encontrada.` |

Reglas de lectura publica:

- Visibilidad: solo productos con `isActive = true` y al menos una variante activa. Las variantes inactivas nunca se exponen. Los productos y variantes sin stock se muestran con `isPurchasable: false`; el stock numerico nunca sale del servicio.
- Filtros (AND): `shape`, `material` y `frameSize` con IN; `color` coincide exacto sin distinguir mayusculas con alguna variante activa; `minPrice` y `maxPrice` inclusivos sobre `basePrice`; `search` contiene, sin distinguir mayusculas, en nombre o descripcion.
- Orden: `newest` (createdAt desc), `price_asc` / `price_desc` (precio y luego createdAt desc), `name_asc`. Siempre `id` asc como desempate final.
- Paginacion: `findMany` y `count` con el mismo `where` en una transaccion.
- Mapeo (`product.mapper.ts`): variantes por createdAt e id; `thumbnailUrl` es la primera imagen de la primera variante activa o `null`; `colors` sin duplicados en orden de variante; `isPurchasable` del producto es tener una variante activa con stock.
- Coleccion: solo productos visibles, por `position` asc, hasta `CATALOG_RULES.MAX_COLLECTION_PRODUCTS`.

## Patrones RPC de admin (cola `catalog_queue`)

Cada handler recibe `RpcMessage<T>` y llama a `requireRole(meta, Role.ADMIN)` antes de hacer nada (defensa en profundidad: 403 `No tenés permisos para esta acción.`).

| Pattern | Payload | Respuesta |
| --- | --- | --- |
| `ADMIN_LIST_PRODUCTS` | `AdminListProductsPayload` | `Paginated<AdminProduct>` |
| `ADMIN_GET_PRODUCT` | `{ id }` | `AdminProduct`; 404 |
| `CREATE_PRODUCT` | `CreateProductPayload` | `AdminProduct`; 409 slug o SKU duplicado |
| `UPDATE_PRODUCT` | `{ id, data }` | `AdminProduct`; 404, 409 slug |
| `DELETE_PRODUCT` | `{ id }` | `AdminProduct` (baja logica `isActive = false`, idempotente); 404 |
| `CREATE_VARIANT` | `{ productId, data }` | `AdminVariant`; 404, 409 SKU o maximo de variantes |
| `UPDATE_VARIANT` | `{ productId, variantId, data }` | `AdminVariant`; 404 (tambien si la variante es de otro producto), 409 SKU |
| `DELETE_VARIANT` | `{ productId, variantId }` | `AdminVariant` (baja logica, idempotente); 404 |

Reglas de admin:

- Las respuestas incluyen todas las variantes (tambien inactivas) por createdAt e id. `isPurchasable` del producto: producto activo y alguna variante activa con stock; de la variante: producto activo, variante activa y stock mayor a 0.
- Estado de stock (`src/stock/stock-status.ts`, umbral `LOW_STOCK_THRESHOLD`): variante `OUT` si stock es 0, `LOW` si stock menor o igual al umbral, si no `IN_STOCK`. Producto (solo variantes activas): `OUT` si ninguna tiene stock, `LOW` si alguna tiene stock menor o igual al umbral, si no `IN_STOCK`. `totalStock` suma las variantes activas.
- Listado admin: mismos filtros y orden que el publico, sin restriccion de visibilidad (se listan productos sin variantes o inactivos), mas `isActive` (omitido = todos) y `stockStatus`, resueltos en el `where` de Prisma para que `total` y la paginacion sean correctos.
- Slug: si se omite se genera con `slugify` (sin tildes, minusculas, guiones, maximo `SLUG_MAX_LENGTH`; `product` si el nombre no tiene alfanumericos) y ante colision se agrega `-2`, `-3`. Un slug explicito repetido responde 409 `Ya existe un producto con ese slug.`. SKU repetido (P2002): 409 `Ya existe una variante con ese SKU.`.
- Crear variante: maximo `MAX_VARIANTS_PER_PRODUCT` variantes activas (409 `El producto alcanzó el máximo de variantes.`). Variante inexistente o de otro producto: 404 `Variante no encontrada.`. `stock` es un valor absoluto. Reactivar es `isActive: true` por update y respeta el mismo máximo de variantes activas.

## Patrones RPC de stock (uso interno)

Los consumen cart-service y order-service. No tienen endpoint en el gateway ni chequeo de rol. Codigo en `src/stock/` (`stock.controller.ts`, `variants-availability.service.ts`, `reservations.service.ts`); mensajes en `stock.constants.ts`.

| Pattern | Payload | Respuesta |
| --- | --- | --- |
| `GET_VARIANTS` | `{ variantIds }` | `VariantAvailability[]`; 400 `Se enviaron demasiados productos.` |
| `GET_PRODUCT_SUMMARIES` | `{ productIds }` | `ProductSummary[]`; 400 `Se enviaron demasiados productos.` |
| `RESERVE_STOCK` | `{ orderId, items: [{ variantId, quantity }] }` | `{ orderId, status }`; 400, 404, 409 |
| `RELEASE_STOCK` | `{ orderId }` | `{ orderId, status }`; 404, 409 |
| `CONFIRM_STOCK` | `{ orderId }` | `{ orderId, status }`; 404, 409 |

`GET_VARIANTS`: sin ids devuelve `[]`; mas de `MAX_ITEMS_PER_RESERVATION` ids responde 400. Deduplica y hace una sola consulta con el producto. Devuelve cada variante existente (activa o no) en el orden pedido y omite las inexistentes. `imageUrl` es la primera imagen de la variante o `null`; `unitPrice` es el `basePrice` del producto; `isPurchasable` es producto activo, variante activa y `stock > 0`.

`GET_PRODUCT_SUMMARIES` (codigo en `src/products/`, lo usa cart-service para la wishlist): sin ids devuelve `[]`; mas de `MAX_PRODUCT_SUMMARIES` ids responde 400. Deduplica, ignora ids que no son UUID, conserva el orden pedido y omite los inexistentes. A diferencia de los listados publicos incluye productos inactivos, con `isPurchasable: false` (producto activo y alguna variante activa con `stock > 0`).

`RESERVE_STOCK`:

- Validacion (400): items vacios o mas de `MAX_ITEMS_PER_RESERVATION` (`Se enviaron demasiados productos.`), `orderId` o `variantId` que no sean UUID, o cantidad que no sea un entero entre 1 y `MAX_STOCK` (`La reserva no es válida.`). En release y confirm, un `orderId` que no es UUID responde 404; `GET_VARIANTS` ignora los ids que no son UUID. Los `variantId` repetidos se fusionan sumando cantidades.
- Idempotencia: si ya existe una reserva para `orderId`, en cualquier estado, devuelve su estado sin tocar nada.
- Una sola transaccion interactiva: procesa los items ordenados por `variantId` (evita deadlocks) y descuenta cada uno con un `UPDATE ... FROM products ... WHERE v.stock >= cantidad AND v.is_active AND p.is_active RETURNING v.stock` (`$queryRaw`, condicional y atomico). Si algun item no devuelve fila se revierte todo; si no, crea la reserva `RESERVED` con sus items y sincroniza las alertas con `previousStock = stock + cantidad` y `currentStock = stock`. Las alertas se publican despues del commit.
- Errores, decididos tras el rollback con una lectura: variante inexistente 404 `Variante no encontrada.`; variante o producto inactivo, o stock insuficiente, 409 `No hay stock suficiente para uno o más productos.`.
- `orderId` concurrente (P2002) o reserva creada por otra llamada mientras esta fallaba por stock: el stock queda intacto en la transaccion perdedora y se devuelve el estado de la reserva existente.

Transiciones de estado de una reserva:

| Estado actual | `RELEASE_STOCK` | `CONFIRM_STOCK` |
| --- | --- | --- |
| `RESERVED` | pasa a `RELEASED` y devuelve el stock a cada variante (aunque este inactiva) | pasa a `CONFIRMED` (el stock ya se descontó al reservar) |
| `RELEASED` | devuelve `RELEASED` (idempotente) | 409 `La reserva ya fue liberada.` |
| `CONFIRMED` | 409 `La reserva ya fue confirmada.` | devuelve `CONFIRMED` (idempotente) |
| inexistente | 404 `Reserva no encontrada.` | 404 `Reserva no encontrada.` |

El paso a `RELEASED` o `CONFIRMED` es un `updateMany` condicional (`status = RESERVED`) dentro de una transaccion: si otra llamada gano (cuenta 0) se relee el estado y se aplican las reglas anteriores, asi que una liberacion y una confirmacion en paralelo tienen un unico ganador. Al liberar se sincronizan las alertas, de modo que un reabastecimiento por encima del umbral re-arma el flag.

## Alertas de stock

`StockAlertService.syncAlerts(changes, tx?, correlationId?)` (`src/stock/stock-alert.service.ts`; lo usan el admin y las reservas) actualiza `isLowStockAlertSent` y publica eventos. Por cambio `{ variantId, previousStock, currentStock }`:

- `currentStock` mayor al umbral y flag activo: se limpia el flag (re-arme).
- `currentStock` menor o igual al umbral y flag inactivo: se activa (con un UPDATE condicional, asi dos escrituras concurrentes no duplican la alerta) y, si `currentStock` es mayor a 0, se publica `STOCK_LOW_REACHED`.
- `previousStock` mayor a 0 y `currentStock` igual a 0: se publica `STOCK_DEPLETED` (el flag queda activo).

Las variantes nuevas inician el flag en `stock <= umbral` sin emitir evento. Los eventos se publican despues de escribir en la base. Con `tx` el servicio no publica: devuelve los eventos pendientes y el llamador invoca `publishAlerts(events, correlationId)` despues del commit.

`StockEventsPublisher` (`src/stock/stock-events.publisher.ts`) arma el `EventMessage` (`eventId`, `occurredAt`, `correlationId`, datos con producto y sku) y por ahora solo lo registra con nivel warn (`Stock low reached` / `Stock depleted`). Nadie consume estos eventos todavia, por eso no se emiten a RabbitMQ.

## Seed del catalogo

Carga 20 armazones y 3 colecciones de ejemplo (`src/seed/`: datos en `catalog-seed.data.ts`, logica en `seed-catalog.ts`, entrada en `run-seed.ts`).

- Local (con postgres de docker compose levantado y migraciones aplicadas): `yarn workspace catalog-service prisma:seed` (compila con nest y corre `node dist/seed/run-seed.js`; lee `.env`).
- Docker (con el stack levantado): `docker compose exec catalog-service node dist/seed/run-seed.js`.
- Idempotente y no destructivo: crea solo los productos cuyo slug no existe (con sus variantes) y nunca modifica productos, variantes ni stock existentes, porque un admin pudo editarlos. Las colecciones se upsertean por slug (nombre y descripcion) y sus membresias se reemplazan con las posiciones del seed, referenciando solo productos existentes. Una segunda corrida informa 0 productos creados.
- Datos: 20 productos en espanol, sin marcas reales, con las 6 formas, los 3 materiales y los 3 talles (al menos 2 de cada uno); precios en pesos enteros (acetato 94.900 a 154.900, metal 114.900 a 169.900, titanio 239.900 a 349.900); 2 a 4 variantes por producto (54 en total) con 2 imagenes relativas `/images/products/<slug>/<color>-N.jpg` (los archivos los servira la web mas adelante) y `model3dUrl` nulo. Stock variado: la mayoria entre 15 y 60, 5 variantes con stock bajo (3 a 10), 3 en 0 y el producto `costa` con todas sus variantes en 0 (se ve como `isPurchasable: false`). `isLowStockAlertSent` inicia en `stock <= LOW_STOCK_THRESHOLD`.
- Colecciones: `destacados` (8 productos en orden deliberado), `novedades` (6) y `titanio` (todos los armazones de titanio).

## Docker

`services/catalog-service/Dockerfile` (contexto: raiz del repo) es identico en estructura al de auth-service. Arranque: `prisma migrate deploy && exec node dist/main.js`. En compose escucha en el puerto interno 3102 y no se publica.
