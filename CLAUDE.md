# CI/CD (GitLab CI)

Pipeline en `.gitlab-ci.yml`, con caché de `node_modules` y de Turborepo. Para ahorrar minutos, cada job corre solo sobre los paquetes afectados (`turbo run <tarea> --affected`).

| Etapa | Jobs | Corre en |
| --- | --- | --- |
| `install` | `yarn install --immutable` | Merge Requests y `main` |
| `quality` | lint, typecheck, tests unitarios | Merge Requests y `main` |
| `integration` | tests de integración y E2E (con servicios Postgres y RabbitMQ del pipeline) | Merge Requests y `main` |
| `build` | build de cada app y servicio afectado, y de sus imágenes Docker | `main` |
| `deploy` | deploy a Railway de los servicios afectados | `main`, después de `build` |

- Un Merge Request no se puede mergear si falla `quality` o `integration`.
- La web la despliega Vercel automáticamente (preview por Merge Request, producción al mergear a `main`).
- Variables sensibles (`RAILWAY_TOKEN`, claves de Stripe de prueba) en **CI/CD Variables** de GitLab, marcadas como *masked* y *protected*.
