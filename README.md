# Visto

Visto es una óptica online con probador virtual por cámara. Este monorepo (Yarn workspaces + Turborepo) contiene hoy el **backend**: API Gateway y cinco microservicios NestJS. La web (Next.js) y la app mobile (Expo) todavía no existen: en `app/` solo está `api-gateway`.

## Arquitectura en breve

- El **API Gateway** (`app/api-gateway`, puerto 3000) es la única entrada HTTP pública. Habla con los servicios por **RabbitMQ** (RPC por cola y eventos punto a punto).
- Cada servicio tiene su **propia base Postgres** (Prisma); ninguno lee la base de otro. Son sin estado (JWT), así que se pueden agregar réplicas.
- Cada servicio expone solo `GET /health` por HTTP (uso interno).

| Servicio | Cola | Puerto | Base |
| --- | --- | --- | --- |
| `api-gateway` | - | 3000 (público) | - |
| `auth-service` | `auth_queue` | 3101 | `auth_db` |
| `catalog-service` | `catalog_queue` | 3102 | `catalog_db` |
| `cart-service` | `cart_queue` | 3103 | `cart_db` |
| `order-service` | `order_queue` | 3104 | `order_db` |
| `payment-service` | `payment_queue` | 3105 | `payment_db` |

Detalle en [`docs/architecture.md`](docs/architecture.md).

## Requisitos

- Node.js >= 24 (ver `.nvmrc`).
- Corepack habilitado: el repo usa Yarn 4 (`packageManager` en `package.json`). Con el Yarn 1 global, usá `corepack yarn` o corré `corepack enable`.
- Docker (infraestructura local y tests de integración).

## Cómo levantarlo

```
yarn install
```

### Solo infraestructura (desarrollo)

Postgres (con las cinco bases creadas por `docker/postgres/init-databases.sql`) y RabbitMQ en Docker; los servicios corren en tu máquina.

```
docker compose up -d --wait postgres rabbitmq
```

Copiá el `.env` de cada paquete a partir de su `.env.example` (`app/api-gateway` y `services/*`), aplicá las migraciones de cada servicio y arrancá todo:

```
cp services/auth-service/.env.example services/auth-service/.env
yarn workspace auth-service prisma:migrate
yarn dev
```

Repetí `cp` y `prisma:migrate` para `catalog-service`, `cart-service`, `order-service` y `payment-service`, y `cp` para `app/api-gateway`. Para un solo paquete: `yarn turbo dev --filter=<nombre>`. En `payment-service/.env` reemplazá `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` por tus claves de prueba (ver su README).

### Todo el backend en Docker

```
cp .env.example .env
docker compose up --build
```

El `.env` de la raíz solo lo lee Docker Compose (credenciales de Postgres y RabbitMQ, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`). `JWT_ACCESS_SECRET` es opcional (tiene un valor de desarrollo por defecto). Cada contenedor aplica sus migraciones al arrancar. Solo se publican el gateway (3000), Postgres (5432) y RabbitMQ (5672, consola en 15672).

### Seeds

- Catálogo de ejemplo (20 armazones, 3 colecciones), idempotente: `yarn workspace catalog-service prisma:seed`.
- Usuario admin, idempotente (usa `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME` y `ADMIN_LAST_NAME` de `services/auth-service/.env`): `yarn workspace auth-service prisma:seed`.

Ambos requieren la base migrada. Con el stack en Docker, ver la sección Seed de cada README (`docker compose exec ... node dist/seed/run-seed.js`).

## Comandos

| Acción | Comando |
| --- | --- |
| Instalar | `yarn install` |
| Infraestructura local | `docker compose up -d postgres rabbitmq` |
| Todo el backend en Docker | `docker compose up --build` |
| Desarrollo | `yarn dev` · un paquete: `yarn turbo dev --filter=<nombre>` |
| Build | `yarn build` |
| Calidad | `yarn lint` · `yarn typecheck` · `yarn test` |
| Formato | `yarn format` · `yarn format:check` |
| Solo lo afectado | `yarn turbo test --affected` |
| Migraciones | `yarn workspace <servicio> prisma:migrate` (o `prisma migrate dev`) |

## Tests

- **Unitarios:** `yarn test` (Jest, con dependencias mockeadas).
- **Integración:** `yarn test:integration` (Jest + Testcontainers con Postgres y RabbitMQ reales; requiere Docker). También por paquete: `yarn workspace <servicio> test:integration`.
- **E2E (Jest + supertest contra el stack en Docker con Stripe falso):** levantar con `docker compose -f docker-compose.yml -f docker-compose.e2e.yml --profile e2e up -d --build --wait` y correr `yarn test:e2e`. Ver [`tests/e2e/README.md`](tests/e2e/README.md).
- **Carga (k6, 100 usuarios virtuales, 5 min):** `docker compose -f docker-compose.yml -f docker-compose.e2e.yml -f docker-compose.load.yml --profile e2e --profile load run --rm --no-deps k6`, con el stack levantado como indica [`tests/load/README.md`](tests/load/README.md). Resultados en [`docs/architecture.md`](docs/architecture.md#resultado-de-la-prueba-de-carga).

## Estructura

```
app/        api-gateway (NestJS, única entrada HTTP pública)
services/   auth-service · catalog-service · cart-service · order-service · payment-service
packages/   config (tsconfig/ESLint/Prettier) · contracts (patterns, eventos, payloads) · nest-common (piezas compartidas de los servicios NestJS)
tests/      e2e (Jest + supertest contra el stack en Docker) · load (k6)
docker/     inicialización de Postgres
docs/       documentación de referencia
```

Cada paquete tiene su propio README con variables de entorno, scripts y contratos.

## Documentación

- [`CLAUDE.md`](CLAUDE.md): convenciones y reglas de trabajo.
- [`docs/architecture.md`](docs/architecture.md): servicios, comunicación, base de datos, caché y resiliencia.
- [`docs/testing.md`](docs/testing.md): estrategia de tests, E2E y carga.
- [`docs/ci-cd.md`](docs/ci-cd.md): pipeline.
- [`docs/deployment.md`](docs/deployment.md): deploy y variables de producción.
