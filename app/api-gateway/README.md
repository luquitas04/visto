# api-gateway

Unica entrada HTTP publica de Visto (NestJS). Expone la API REST y se comunica con los servicios por RabbitMQ. Incluye configuracion validada, logs con correlation id, seguridad, Swagger, health check, autenticacion JWT, roles y los endpoints de auth, usuarios, catalogo, carrito y favoritos.

## Variables de entorno

Ver `.env.example`. La app falla al arrancar si falta una requerida.

| Variable       | Requerida | Default       | Descripcion                                              |
| -------------- | --------- | ------------- | -------------------------------------------------------- |
| `NODE_ENV`     | no        | `development` | `development`, `test` o `production`                     |
| `PORT`         | no        | `3000`        | Puerto HTTP                                              |
| `CORS_ORIGINS` | si        | -             | Origenes permitidos separados por coma                   |
| `RABBITMQ_URL` | si        | -             | URL de RabbitMQ (ej. `amqp://visto:visto@localhost:5672`) |
| `LOG_LEVEL`    | no        | `info`        | Nivel de pino                                            |
| `RPC_TIMEOUT_MS` | no | `5000` | Timeout de las llamadas RPC a los servicios (minimo 100) |
| `THROTTLE_LIMIT` | no | `100` | Requests por minuto por IP en todas las rutas salvo login (entero >= 1) |
| `LOGIN_THROTTLE_LIMIT` | no | `10` | Intentos de `POST /auth/login` por minuto por IP (entero >= 1) |
| `JWT_ACCESS_SECRET` | si | - | Secreto HS256 del access token (minimo 32 caracteres); debe ser el mismo que usa auth-service |

## Scripts

- `yarn workspace api-gateway dev`: desarrollo con watch.
- `yarn workspace api-gateway build` / `start`: compila y ejecuta `dist/main.js`.
- `yarn workspace api-gateway lint` / `typecheck` / `test`.

## Endpoints

- `GET /docs`: Swagger UI.
- `GET /health`: 200 si RabbitMQ responde, 503 si no. Publico, sin rate limit.

| Ruta                     | Acceso        | Respuesta                                   |
| ------------------------ | ------------- | ------------------------------------------- |
| `POST /auth/register`    | publico       | 201 `AuthResult`                            |
| `POST /auth/login`       | publico       | 200 `AuthResult` (rate limit `LOGIN_THROTTLE_LIMIT`, 10/min por defecto) |
| `POST /auth/refresh`     | publico       | 200 `AuthResult`                            |
| `POST /auth/logout`      | autenticado   | 204 sin cuerpo (body `{ refreshToken }`)    |
| `GET /users/me`          | autenticado   | 200 `UserProfile`                           |
| `PATCH /users/me`        | autenticado   | 200 `UserProfile` (al menos un campo)       |

Cada ruta de auth y usuarios traduce el request a una llamada RPC a auth-service (`QUEUES.AUTH`) con DTOs validados.

### Catalogo

Las rutas de catalogo llaman a catalog-service (`QUEUES.CATALOG`). Las publicas responden con `Cache-Control: public, max-age=60` solo en 200 (los errores no lo llevan); las de admin no setean cache.

| Ruta | Acceso | Pattern | Respuesta | Cache-Control |
| --- | --- | --- | --- | --- |
| `GET /products` | publico | `LIST_PRODUCTS` | 200 `Paginated<ProductSummary>` | `public, max-age=60` |
| `GET /products/:slug` | publico | `GET_PRODUCT` | 200 `ProductDetail` | `public, max-age=60` |
| `GET /collections/:slug` | publico | `GET_COLLECTION` | 200 `CollectionDetail` | `public, max-age=60` |
| `GET /admin/products` | ADMIN | `ADMIN_LIST_PRODUCTS` | 200 `Paginated<AdminProduct>` | no |
| `GET /admin/products/:id` | ADMIN | `ADMIN_GET_PRODUCT` | 200 `AdminProduct` | no |
| `POST /admin/products` | ADMIN | `CREATE_PRODUCT` | 201 `AdminProduct` | no |
| `PATCH /admin/products/:id` | ADMIN | `UPDATE_PRODUCT` | 200 `AdminProduct` (al menos un campo) | no |
| `DELETE /admin/products/:id` | ADMIN | `DELETE_PRODUCT` | 200 `AdminProduct` (baja logica) | no |
| `POST /admin/products/:id/variants` | ADMIN | `CREATE_VARIANT` | 201 `AdminVariant` | no |
| `PATCH /admin/products/:id/variants/:variantId` | ADMIN | `UPDATE_VARIANT` | 200 `AdminVariant` (al menos un campo) | no |
| `DELETE /admin/products/:id/variants/:variantId` | ADMIN | `DELETE_VARIANT` | 200 `AdminVariant` (baja logica) | no |

Reglas de validacion:

- Listados: `page` (>= 1), `pageSize` (1 a `PAGINATION.MAX_PAGE_SIZE`, default 20), `sort` (default `newest`), `shape`, `material`, `frameSize` y `color` como valores separados por coma (se recortan, se descartan los vacios, hasta `MAX_FILTER_VALUES`), `minPrice`/`maxPrice` (enteros; el minimo no puede superar al maximo) y `search`. El listado admin suma `isActive` (`true`/`false`) y `stockStatus`.
- Slug en la ruta que no cumple `SLUG_PATTERN` o supera `SLUG_MAX_LENGTH`: 404 con el mismo mensaje del servicio, sin llamada RPC. Ids de admin que no son UUID: 400 `El identificador no es válido.`.
- Crear producto: 1 a `MAX_VARIANTS_PER_PRODUCT` variantes sin SKUs repetidos. `model3dUrl` y las imagenes aceptan una ruta relativa (`/...`, no `//`) o una URL `https://`; `model3dUrl: null` en el PATCH lo quita.
- Errores del servicio (404, 409, 403) se devuelven con su mismo status y cuerpo.

### Carrito y favoritos

Todas las rutas exigen `CUSTOMER` y llaman a cart-service (`QUEUES.CART`, `CART_PATTERNS`). Los ids de la ruta que no son UUID responden 400 sin llamada RPC.

| Ruta | Pattern | Respuesta |
| --- | --- | --- |
| `GET /cart` | `GET` | 200 `CartView` |
| `POST /cart/items` | `ADD_ITEM` | 201 `CartView` (body `{ variantId, quantity }`, suma si ya existe) |
| `PATCH /cart/items/:variantId` | `UPDATE_ITEM` | 200 `CartView` (body `{ quantity }`) |
| `DELETE /cart/items/:variantId` | `REMOVE_ITEM` | 200 `CartView` |
| `DELETE /cart/items` | `CLEAR` | 200 `CartView` |
| `GET /wishlist` | `GET_WISHLIST` | 200 `WishlistView` |
| `POST /wishlist` | `ADD_WISHLIST_ITEM` | 201 `WishlistView` (body `{ productId }`, idempotente) |
| `DELETE /wishlist/:productId` | `REMOVE_WISHLIST_ITEM` | 200 `WishlistView` |

`quantity` es un entero entre 1 y `CART_RULES.MAX_QUANTITY`. Los DELETE de una variante o un producto que no esta no dan error. Errores del servicio: 404 (variante o producto inexistente, o PATCH de una variante que no esta en el carrito), 409 (stock insuficiente, carrito o favoritos llenos), 503 (catalogo no disponible).

### Pedidos y pagos

Llaman a order-service (`QUEUES.ORDER`, `ORDER_PATTERNS`) y payment-service (`QUEUES.PAYMENT`, `PAYMENT_PATTERNS`).

| Ruta | Acceso | Pattern | Respuesta |
| --- | --- | --- | --- |
| `POST /orders` | `CUSTOMER` | `CREATE` | 201 `CreateOrderResult` (crea el pedido desde el carrito, reserva stock y devuelve la URL de Stripe Checkout) |
| `GET /orders` | `CUSTOMER` | `LIST_MINE` | 200 `Paginated<OrderSummary>` (`page`, `pageSize`) |
| `GET /orders/:id` | `CUSTOMER` | `GET_MINE` | 200 `OrderView` (404 si no existe o es de otro cliente) |
| `GET /admin/orders` | `ADMIN` | `LIST_ALL` | 200 `Paginated<AdminOrderSummary>` (filtros `status`, `userId` uuid) |
| `PATCH /admin/orders/:id` | `ADMIN` | `UPDATE_STATUS` | 200 `OrderView` (body `{ status }` solo `SHIPPED` o `CANCELLED`; 409 si la transicion no esta permitida) |
| `POST /payments/webhook` | publico (Stripe) | `HANDLE_WEBHOOK` | 200 `{ received: true }` |

- Crear un pedido responde 409 con carrito vacio, items no disponibles o stock insuficiente, y 503 si una dependencia no responde.
- El webhook no usa JWT, no tiene rate limit y no aparece en Swagger. Sin header `stripe-signature` o sin cuerpo crudo responde 400 `Firma del webhook ausente.` sin llamada RPC. Reenvia `{ rawBodyBase64, signature }`; la verificacion de la firma la hace payment-service, y sus errores (por ejemplo 400 firma invalida) se devuelven tal cual. No expone `isDuplicate`.
- Cuerpo crudo: `main.ts` crea la app con `rawBody: true`, asi Nest guarda los bytes exactos en `req.rawBody` y sigue parseando JSON en el resto de las rutas. Cualquier app de test que ejercite el webhook debe usar `createNestApplication({ rawBody: true })`.

## Autenticacion y roles

- `JwtAuthGuard` (global, deny por defecto) verifica el access token HS256 localmente con `JWT_ACCESS_SECRET`, sin RPC por request. Token ausente, invalido o vencido: 401 "Sesion invalida o vencida.". Si es valido setea `req.user = { userId, email, role }`.
- `RolesGuard` (global) aplica `@Roles(Role.ADMIN)`; rol insuficiente: 403. Sin `@Roles`, alcanza con estar autenticado.
- `@Public()` deja una ruta sin autenticacion (login, register, refresh, health). `@CurrentUser()` devuelve el `AuthenticatedUser`.
- Orden de guards: Throttler, JwtAuthGuard, RolesGuard.

## Notas

- Rate limit global: `THROTTLE_LIMIT` requests por minuto por IP (100 por defecto); login tiene su propio contador (`LOGIN_THROTTLE_LIMIT`).
- Cada request lleva `x-correlation-id` (se reutiliza el entrante o se genera uno) y aparece en los logs.
- NestJS 12 es ESM: el paquete usa `"type": "module"`, imports relativos con extension `.js` y Jest corre con `--experimental-vm-modules`.

## RPC y errores

- `RpcClient.send(queue, pattern, data, meta)` (modulo global `RpcModule`) envuelve cada llamada en `RpcMessage` con el correlation id, aplica `RPC_TIMEOUT_MS` y devuelve el resultado tipado.
- `@RequestMeta()` arma el `MessageMeta` desde el request (correlation id y, si hay usuario autenticado, `userId` y `role`).
- Timeout o servicio caido: 503 con mensaje en espanol. Un `RpcErrorBody` del servicio se devuelve con su mismo status y cuerpo.
- Todos los errores salen como `{ statusCode, message, error }` (filtro global); un error no controlado es 500 y se loguea con el correlation id.
- En Swagger, los errores de cada endpoint se documentan con `@ApiErrorResponses(...)` (`src/common/swagger/`): recibe el status (`HttpStatus.UNAUTHORIZED`) o `{ status, description, message }` para personalizarlo, y usa el esquema compartido `ErrorResponseDto` con un ejemplo real del cuerpo.

## Docker

- `app/api-gateway/Dockerfile` (contexto: raiz del repo) es multi-stage: `turbo prune api-gateway --docker`, `yarn install --immutable`, `turbo run build`, y un stage de dependencias de produccion (`yarn workspaces focus api-gateway --production`).
- La imagen final es `node:24-alpine`, corre como usuario `node` y arranca con `node dist/main.js`. El `HEALTHCHECK` consulta `/health`.
- `docker compose up -d --wait` levanta postgres, rabbitmq, los cinco servicios y el gateway (puerto 3000).
