# api-gateway

Unica entrada HTTP publica de Visto (NestJS). Expone la API REST y se comunica con los servicios por RabbitMQ. Incluye configuracion validada, logs con correlation id, seguridad, Swagger, health check, autenticacion JWT, roles y los endpoints de auth, usuarios y catalogo.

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
| `POST /auth/login`       | publico       | 200 `AuthResult` (rate limit 10/min por IP) |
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

## Autenticacion y roles

- `JwtAuthGuard` (global, deny por defecto) verifica el access token HS256 localmente con `JWT_ACCESS_SECRET`, sin RPC por request. Token ausente, invalido o vencido: 401 "Sesion invalida o vencida.". Si es valido setea `req.user = { userId, email, role }`.
- `RolesGuard` (global) aplica `@Roles(Role.ADMIN)`; rol insuficiente: 403. Sin `@Roles`, alcanza con estar autenticado.
- `@Public()` deja una ruta sin autenticacion (login, register, refresh, health). `@CurrentUser()` devuelve el `AuthenticatedUser`.
- Orden de guards: Throttler, JwtAuthGuard, RolesGuard.

## Notas

- Rate limit global: 100 requests por minuto por IP.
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
- `docker compose up -d --wait` levanta postgres, rabbitmq, auth-service y el gateway (puerto 3000).
