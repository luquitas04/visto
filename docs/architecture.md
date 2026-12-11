# Arquitectura

## Vista general
- **Web** (Vercel) y **mobile** consumen solo el **API Gateway** por HTTPS.
- El gateway se comunica con los servicios por **RabbitMQ** (`@nestjs/microservices`, `Transport.RMQ`): request-response para consultas y comandos, eventos para lo asíncrono.
- **Cada servicio es dueño de sus datos:** una base Postgres por servicio, con Prisma. Ningún servicio lee la base de otro; si necesita datos ajenos, los pide por mensaje.
- **Dependencias entre servicios:** cart-service consulta a catalog-service por RPC (`catalog_queue`, patrones `CATALOG_PATTERNS.GET_VARIANTS` y `GET_PRODUCT_SUMMARIES`) para obtener precio y stock vigentes. No guarda precios: el carrito se calcula siempre contra el catálogo y, si catalog no responde, devuelve `503`.
- **Servicios sin estado** (auth con JWT): cualquier servicio puede tener más réplicas sin cambiar código.

## Capacidad objetivo: hasta 100 usuarios simultáneos

Es una carga baja. La regla es **no sobredimensionar**: diseñar para 100 usuarios con margen razonable, dejando el camino abierto para crecer.

| Supuesto | Valor |
| --- | --- |
| Usuarios simultáneos máximos | 100 |
| Pico estimado | ~50 requests/s al gateway |
| Latencia objetivo (p95) | < 300 ms en lecturas, < 800 ms en crear pedido (sin contar Stripe) |
| Tasa de error objetivo | < 1 % bajo carga |

Decisiones que se desprenden de esto:
- **Una instancia por servicio**, sin autoescalado. Si hiciera falta crecer, primero se agranda la instancia y después se agregan réplicas.
- **Un solo servidor Postgres con una base por servicio** (`auth_db`, `catalog_db`, …): mantiene la separación de datos sin pagar 5 servidores.
- **Pool de conexiones acotado:** 5 conexiones por servicio (`max: 5` en el pool de `@prisma/adapter-pg`, porque Prisma 7 usa driver adapters y no lee `connection_limit` de la URL), para no superar el máximo de conexiones de Postgres.
- **RabbitMQ en un solo nodo**, con `prefetchCount: 10` por consumidor y colas durables.
- **Caché:** el catálogo se cachea en Next (caché de datos + `revalidateTag`) y el gateway manda headers `Cache-Control` en lecturas públicas. **No se agrega Redis** hasta que una medición lo justifique.
- **Rate limiting** en el gateway: 100 requests por minuto por IP en rutas públicas y 10 por minuto en `/auth/login`.
- **Índices** en todos los campos que se filtran u ordenan (`slug`, `shape`, `material`, `basePrice`, `userId`, `status`).
- **Paginación obligatoria** en listados: `pageSize` por defecto 20, máximo 50.
- **Prohibido para esta escala:** Kubernetes, Kafka, service mesh, clusters de Redis y bases separadas por servidor. Si parece que hace falta alguno, frená y consultá.

## Resiliencia
- Handlers de eventos **idempotentes** (se guarda el id de cada evento procesado) y con **ack manual**.
- Timeout de 5 s en llamadas RPC desde el gateway y de 3 s desde cart-service hacia catalog-service (`RPC_TIMEOUT_MS`). Una llamada interna siempre vence antes que la del gateway, así el `503` lleva el mensaje del servicio que realmente falló.
- Los pedidos en `PENDING_PAYMENT` por más de 30 minutos se cancelan y liberan el stock.
- `correlationId` en cada request y mensaje, presente en todos los logs.
- Health checks (`/health`) en el gateway y en cada servicio (base de datos + RabbitMQ).
