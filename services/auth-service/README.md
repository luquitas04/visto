# auth-service

Microservicio de autenticacion de Visto (NestJS, hibrido). Consume la cola `auth_queue` de RabbitMQ y expone solo `GET /health` por HTTP (uso interno, no es publico).

## Variables de entorno

Ver `.env.example`. La app falla al arrancar si falta una requerida.

| Variable       | Requerida | Default       | Descripcion                                                     |
| -------------- | --------- | ------------- | --------------------------------------------------------------- |
| `NODE_ENV`     | no        | `development` | `development`, `test` o `production`                            |
| `PORT`         | no        | `3101`        | Puerto HTTP (solo `/health`)                                    |
| `RABBITMQ_URL` | si        | -             | URL de RabbitMQ (ej. `amqp://visto:visto@localhost:5672`)       |
| `DATABASE_URL` | si        | -             | Postgres `auth_db` (ej. `postgresql://visto:visto@localhost:5432/auth_db`) |
| `JWT_ACCESS_SECRET` | si   | -             | Secreto HS256 del access token (minimo 32 caracteres)           |
| `LOG_LEVEL`    | no        | `info`        | Nivel de pino                                                   |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME` | no | - | Solo para el seed del admin (obligatorias al correr `prisma:seed`) |

## Scripts

- `yarn workspace auth-service dev`: genera el cliente Prisma y arranca con watch.
- `yarn workspace auth-service build` / `start`: compila y ejecuta `dist/main.js`.
- `yarn workspace auth-service lint` / `typecheck` / `test`.
- `yarn workspace auth-service prisma:generate`: genera el cliente en `src/generated/prisma` (ignorado por git).
- `yarn workspace auth-service prisma:migrate`: `prisma migrate dev` (crea y aplica migraciones en local).
- `yarn workspace auth-service prisma:deploy`: `prisma migrate deploy` (aplica las pendientes, para produccion).
- `yarn workspace auth-service prisma:seed`: compila y ejecuta el seed del admin (ver Seed). Idempotente.

Con Turborepo (`yarn turbo run build|lint|typecheck|test --filter=auth-service`) el cliente Prisma se genera antes automaticamente (tarea `prisma:generate` en `turbo.json`). Si corres un script suelto en un clon nuevo, ejecuta `prisma:generate` primero.

## Base de datos

Prisma 7 con `@prisma/adapter-pg`. El pool es de 5 conexiones (`max: 5` en el adaptador). Tablas: `users` y `refresh_tokens`. Para levantar la base local:

```
docker compose up -d --wait postgres rabbitmq
cp .env.example .env
yarn workspace auth-service prisma:migrate
```

## Mensajeria

- Cola `auth_queue` (durable), `prefetchCount` 10, ack manual: `RpcContextInterceptor` (de `@visto/nest-common`) confirma cada mensaje exactamente una vez, termine bien o con error.
- Cada log dentro de un handler lleva el `correlationId` del mensaje (`meta.correlationId`).
- `RpcExceptionFilter` garantiza que el cliente siempre reciba un `RpcErrorBody`. Para errores de negocio usa `createRpcError(statusCode, message)` de `@visto/nest-common`.

## Patterns RPC

Todos reciben `RpcMessage<T>` (`{ meta, data }`). Los marcados con `meta.userId` responden 401 `Sesión inválida o vencida.` si falta.

| Pattern | Data | `meta.userId` | Respuesta |
| --- | --- | --- | --- |
| `auth.register` | `RegisterPayload` | no | `AuthResult` (409 si el email existe) |
| `auth.login` | `LoginPayload` | no | `AuthResult` (401 con el mismo mensaje para email desconocido o password incorrecta) |
| `auth.refresh` | `RefreshPayload` | no | `AuthResult` con tokens rotados |
| `auth.logout` | `LogoutPayload` | si | `null` siempre (idempotente) |
| `auth.get-profile` | - | si | `UserProfile` (404 si no existe) |
| `auth.update-profile` | `UpdateProfilePayload` | si | `UserProfile` (solo `firstName` / `lastName`) |

## Tokens

- Email normalizado con `trim().toLowerCase()`. Passwords con argon2id (defaults de la libreria). Rol siempre `CUSTOMER` al registrarse.
- Access token: JWT HS256 firmado con `JWT_ACCESS_SECRET`, 900 s, claims `sub`, `email`, `role`.
- Refresh token: opaco (`randomBytes(32)` en base64url), 7 dias, guardado solo como SHA-256 hex. Cada login abre una familia nueva.
- Refresh con rotacion: en una transaccion se revoca el token actual (update condicional `revokedAt: null`), se crea el nuevo en la misma familia y se enlaza con `replacedById`.
- Deteccion de reuso: usar un token ya revocado (o perder la carrera de dos refresh concurrentes) revoca toda la familia activa, loguea un warning (`userId`, `familyId`) y responde 401.

## Seed

`yarn workspace auth-service prisma:seed` (requiere `ADMIN_*` y la base migrada). Crea el admin si no existe; si el email ya existe solo asegura el rol `ADMIN` y no toca la password. Correrlo varias veces es seguro.

Con el stack en Docker (el contenedor no recibe `ADMIN_*`, pasalas con `-e`): `docker compose exec -e ADMIN_EMAIL=... -e ADMIN_PASSWORD=... -e ADMIN_FIRST_NAME=... -e ADMIN_LAST_NAME=... auth-service node dist/seed/run-seed.js`.

## Endpoints

- `GET /health`: 200 si la base de datos y RabbitMQ responden (timeout 3 s), 503 si no.

## Notas

- NestJS 12 es ESM: el paquete usa `"type": "module"`, imports relativos con extension `.js` y Jest corre con `--experimental-vm-modules`.
- El arranque (`startHybridApp`), la validacion base de entorno, el logger, el filtro y el interceptor RPC viven en `packages/nest-common` (ver su README).

## Docker

- `services/auth-service/Dockerfile` (contexto: raiz del repo) es multi-stage: `turbo prune auth-service --docker`, `yarn install --immutable`, `turbo run build` (ejecuta `prisma:generate`, el cliente queda dentro de `dist/generated`) y un stage de dependencias de produccion. El stage `runtime` copia el `dist` de `contracts` y de `nest-common`.
- `prisma` es dependencia de produccion porque `migrate deploy` corre al arrancar. Como Yarn tiene deshabilitados los build scripts, el stage de dependencias ejecuta `prisma version` para descargar el schema engine (linux-musl) durante el build.
- Arranque: `prisma migrate deploy && exec node dist/main.js`. Si la migracion falla, el contenedor termina con codigo distinto de cero y no se levanta el servicio.
- El `HEALTHCHECK` consulta `/health` en el puerto interno 3101. En compose no se publica ningun puerto.
