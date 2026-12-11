# CLAUDE.md — Visto

Visto es una óptica online con probador virtual por cámara. Monorepo con **Yarn workspaces + Turborepo**: web en Next.js, app mobile en Expo y backend en NestJS con microservicios.

Si algo de este archivo contradice un pedido puntual, preguntá antes de actuar.

## Documentación de referencia

Leé el documento correspondiente **solo cuando la tarea lo necesite**:

| Si la tarea toca… | Leé |
| --- | --- |
| Diseño de servicios, comunicación, base de datos, caché, rendimiento o resiliencia | `docs/architecture.md` |
| Escribir o configurar tests, prueba de carga | `docs/testing.md` |
| El pipeline (`.gitlab-ci.yml`) | `docs/ci-cd.md` |
| Deploy, variables de entorno de producción, Railway o Vercel | `docs/deployment.md` |

## Estructura

```
app/        web (Next.js) · mobile (Expo) · api-gateway (NestJS, única entrada HTTP pública)
services/   auth-service · catalog-service · cart-service · order-service · payment-service
packages/   config (tsconfig/ESLint/Prettier) · domain (tipos y funciones puras) · contracts (patterns, eventos, payloads) · nest-common (piezas compartidas de los servicios NestJS: RPC, RabbitMQ, env, logger)
tests/load/ scripts de k6
docs/       documentación de referencia
```

## Comandos

| Acción | Comando |
| --- | --- |
| Instalar | `yarn install` |
| Infraestructura local | `docker compose up -d postgres rabbitmq` |
| Todo el backend en Docker | `docker compose up --build` |
| Desarrollo | `yarn dev` · un paquete: `yarn turbo dev --filter=<nombre>` |
| Calidad | `yarn lint` · `yarn typecheck` · `yarn test` |
| Solo lo afectado | `yarn turbo test --affected` |
| Migraciones | `yarn workspace <servicio> prisma migrate dev` |

## Convenciones de código

**Generales**
- **Todo en inglés:** carpetas, archivos, identificadores, endpoints, tablas, errores, comentarios y commits. El texto visible para el usuario final va en español.
- **camelCase:** variables, funciones, métodos, propiedades y campos de Prisma.
- **PascalCase:** clases, interfaces, tipos, enums, modelos de Prisma y componentes de React.
- **UPPER_SNAKE_CASE:** constantes y valores de enums.
- **kebab-case:** nombres de archivos (`product.service.ts`, `product-card.tsx`), salvo los archivos especiales de Next.
- TypeScript `strict`, sin `any` (usá `unknown` y validá). Booleanos con `is`/`has`/`can`/`should`. Funciones con verbo.
- Sin código comentado ni `console.log`: el backend usa su logger.
- Montos en **pesos enteros, sin centavos** (`125000` = $125.000). Solo payment-service convierte a centavos al hablar con Stripe.

**Backend (NestJS)**
- Lógica de negocio en el `service`, nunca en el controller. DTOs con `class-validator` en el gateway.
- Tablas y columnas en snake_case vía `@@map` / `@map`; en el código, camelCase.
- Endpoints en plural y kebab-case (`/cart/items`). Eventos en pasado con puntos (`order.created`). Patterns RPC `<service>.<action>`. Siempre como constantes de `@visto/contracts`.
- Listados: `{ data, meta: { page, pageSize, total } }`. Errores: `{ statusCode, message, error }`.

**Frontend (Next.js / Expo)**
- Server Components por defecto; `'use client'` solo si hace falta, lo más abajo posible en el árbol.
- Hooks con prefijo `use`. Un componente por archivo.
- Llamadas al backend solo por el cliente tipado de `app/web/lib/api/`.
- Tailwind con tokens del tema, sin valores sueltos.

**Git**
- `main` protegida. Ramas `feat/…`, `fix/…`, `chore/…`, `docs/…`, `refactor/…`, `test/…`.
- Conventional Commits en inglés con scope: `feat(catalog-service): add stock reservation`.
- Todo entra por Merge Request con el pipeline en verde.

## Arquitectura (resumen)

- Web y mobile consumen solo el **API Gateway**. El gateway habla con los servicios por **RabbitMQ**.
- **Una base Postgres por servicio** con Prisma. Ningún servicio lee la base de otro.
- Servicios sin estado (JWT), así se pueden agregar réplicas sin cambiar código.
- **Capacidad objetivo: hasta 100 usuarios simultáneos.** No sobredimensionar: una instancia por servicio, un solo servidor Postgres, RabbitMQ en un nodo y sin Redis hasta que una medición lo justifique.
- **Prohibido a esta escala:** Kubernetes, Kafka, service mesh y clusters de Redis. Si parece que hace falta alguno, frená y consultá.

Detalle completo en `docs/architecture.md`.

## Reglas de trabajo

1. **Preguntá antes de decidir** cuando un requisito no esté definido o haya más de una opción razonable. No inventes reglas de negocio.
2. **Trabajá en tareas chicas.** Al terminar cada una: resumí qué hiciste, qué decidiste y cómo probarlo, y esperá aprobación.
3. **Explicá el porqué** de cada decisión de arquitectura importante en una o dos líneas.
4. **No toques lo que no te pidieron.** Las mejoras fuera de alcance van como nota al final del resumen.
5. **Antes de dar algo por terminado**, corré lint, typecheck y tests del paquete afectado y reportá el resultado.
6. **Toda lógica nueva viene con tests**, y todo bug corregido con un test que lo reproduce.
7. **Dependencias nuevas:** justificalas y preferí las que ya están en el repo.
8. **Secretos** nunca en el código: van en `.env`, con `.env.example` actualizado.
9. **Migraciones:** nunca edites una ya aplicada; creá una nueva.
10. Mantené actualizados el README del paquete que tocás y los documentos de `docs/` si cambia lo que describen.

## CI/CD y deploy (resumen)

- **CI:** GitLab CI. Lint, typecheck y tests en cada Merge Request; build y deploy al mergear a `main`. Detalle en `docs/ci-cd.md`.
- **Deploy:** web en Vercel; gateway, servicios, Postgres y RabbitMQ en Railway. Detalle en `docs/deployment.md`.
