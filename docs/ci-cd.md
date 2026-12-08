# Deployment

| Pieza | Dónde | Cómo |
| --- | --- | --- |
| Web (Next.js) | Vercel | Integración nativa con el repo |
| API Gateway + 5 servicios | Railway (un servicio de Railway por cada uno) | Desde GitLab CI con la CLI de Railway (`railway up --service <nombre>`) |
| Postgres | Railway (una instancia con las 5 bases) | Bases creadas una vez con un script |
| RabbitMQ | Railway, desde la imagen oficial `rabbitmq:management` | Volumen persistente para los datos |
| Mobile | EAS Build | APK generado a mano en cada release |

- **Entornos:** `local` (Docker Compose) y `production`. Las previews de Vercel apuntan al backend de producción con datos de prueba.
- **Red:** solo el gateway tiene dominio público. Los servicios, Postgres y RabbitMQ se comunican por la red privada de Railway.
- **Migraciones:** cada servicio corre `prisma migrate deploy` como comando previo al arranque. Si la migración falla, no se despliega.
- **Tamaño inicial:** el mínimo que ofrezca Railway por servicio. Se revisan uso de CPU, memoria y costo después de la primera prueba de carga.
- **Rollback:** redeploy del deploy anterior desde Railway. Las migraciones tienen que ser compatibles hacia atrás (agregar antes de borrar) para que el rollback no rompa la base.
- **Monitoreo:** logs y métricas de Railway, y `/health` de cada servicio. Si un health check falla, Railway reinicia el servicio.
