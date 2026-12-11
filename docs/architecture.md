# Arquitectura

## Vista general
- **Web** (Vercel) y **mobile** consumen solo el **API Gateway** por HTTPS.
- El gateway se comunica con los servicios por **RabbitMQ** (`@nestjs/microservices`, `Transport.RMQ`): request-response para consultas y comandos, eventos para lo asíncrono.
- **Cada servicio es dueño de sus datos:** una base Postgres por servicio, con Prisma. Ningún servicio lee la base de otro; si necesita datos ajenos, los pide por mensaje.
- **Dependencias entre servicios:** cart-service consulta a catalog-service por RPC (`catalog_queue`, patrones `CATALOG_PATTERNS.GET_VARIANTS` y `GET_PRODUCT_SUMMARIES`) para obtener precio y stock vigentes. No guarda precios: el carrito se calcula siempre contra el catálogo y, si catalog no responde, devuelve `503`.
- **Servicios sin estado** (auth con JWT): cualquier servicio puede tener más réplicas sin cambiar código.

```mermaid
flowchart LR
    Client["Web y Mobile (pendientes)"]
    Stripe["Stripe"]
    Gateway["API Gateway: HTTP, JWT, rate limit"]
    subgraph Broker["RabbitMQ"]
        AuthQ["auth_queue"]
        CatalogQ["catalog_queue"]
        CartQ["cart_queue"]
        OrderQ["order_queue"]
        PaymentQ["payment_queue"]
    end
    Auth["auth-service"]
    Catalog["catalog-service"]
    Cart["cart-service"]
    Order["order-service"]
    Payment["payment-service"]
    subgraph Pg["Un servidor Postgres"]
        AuthDb[("auth_db")]
        CatalogDb[("catalog_db")]
        CartDb[("cart_db")]
        OrderDb[("order_db")]
        PaymentDb[("payment_db")]
    end

    Client -->|HTTPS| Gateway
    Stripe -->|"POST /payments/webhook"| Gateway
    Payment <-->|"API de Stripe"| Stripe

    Gateway -->|RPC| AuthQ
    Gateway -->|RPC| CatalogQ
    Gateway -->|RPC| CartQ
    Gateway -->|RPC| OrderQ
    Gateway -->|RPC| PaymentQ

    AuthQ --> Auth --> AuthDb
    CatalogQ --> Catalog --> CatalogDb
    CartQ --> Cart --> CartDb
    OrderQ --> Order --> OrderDb
    PaymentQ --> Payment --> PaymentDb

    Cart -->|"RPC a catalog_queue"| CatalogQ
    Order -->|"RPC a cart_queue"| CartQ
    Order -->|"RPC a catalog_queue"| CatalogQ
    Order -->|"RPC a payment_queue"| PaymentQ
    Payment -.->|"evento payment.succeeded / payment.failed"| OrderQ
```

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
- **Rate limiting** en el gateway: 100 requests por minuto por IP en rutas públicas y 10 por minuto en `/auth/login`. Son configurables con `THROTTLE_LIMIT` y `LOGIN_THROTTLE_LIMIT` (por defecto 100 y 10).
- **Índices** en todos los campos que se filtran u ordenan (`slug`, `shape`, `material`, `basePrice`, `userId`, `status`).
- **Paginación obligatoria** en listados: `pageSize` por defecto 20, máximo 50.
- **Prohibido para esta escala:** Kubernetes, Kafka, service mesh, clusters de Redis y bases separadas por servidor. Si parece que hace falta alguno, frená y consultá.

## Resultado de la prueba de carga

Corrida con `tests/load` (ver [`tests/load/README.md`](../tests/load/README.md)): 100 usuarios virtuales (80 navegan, 20 compran) durante 5 minutos, todo en una sola máquina de desarrollo con Docker y Stripe falso.

| Métrica | Objetivo | Medido |
| --- | --- | --- |
| Lecturas p95 | < 300 ms | 46,95 ms (p99 50,9 ms) |
| Crear pedido p95 | < 800 ms | 252 ms (p99 325 ms) |
| Tasa de error (`http_req_failed`) | < 1 % | 0,00 % de 15 356 requests |
| `checks` | > 99 % | 100 % |
| Throughput | ~50 requests/s | 49 requests/s |

Se crearon 815 pedidos y 756 estaban `PAID` dentro de 1 s del webhook.

| Endpoint | p95 |
| --- | --- |
| `list_products` | 46,7 ms |
| `product_detail` | 41,6 ms |
| `add_cart_item` | 128,9 ms |
| `create_order` | 252,3 ms |
| `webhook` | 80,0 ms |
| `get_order` | 51,0 ms |

Pico por contenedor: CPU <= 7 % y memoria <= 200 MiB.

**Conclusión:** el objetivo se cumple con amplio margen, así que no se justifican Redis ni réplicas.

**Salvedades:** k6 y el stack comparten host, y los límites de rate limiting se subieron con `docker-compose.load.yml`. La latencia real de Stripe no está incluida.

## Resiliencia
- Handlers de eventos **idempotentes** (se guarda el id de cada evento procesado) y con **ack manual**.
- Timeout de 5 s en llamadas RPC desde el gateway y de 3 s desde cart-service hacia catalog-service (`RPC_TIMEOUT_MS`). Una llamada interna siempre vence antes que la del gateway, así el `503` lleva el mensaje del servicio que realmente falló.
- Los pedidos en `PENDING_PAYMENT` por más de 30 minutos se cancelan y liberan el stock.
- `correlationId` en cada request y mensaje, presente en todos los logs.
- Health checks (`/health`) en el gateway y en cada servicio (base de datos + RabbitMQ).

## Flujo de compra

1. **Crear pedido** (`POST /orders`): el gateway llama a order-service por RPC. Este toma el carrito de cart-service, reserva el stock en catalog-service (`CATALOG_PATTERNS`, idempotente por `orderId`), guarda el pedido `PENDING_PAYMENT` y pide a payment-service una sesión de Stripe Checkout (`payment.create-checkout-session`). Devuelve `checkoutUrl` y `expiresAt`. Si el cliente ya tiene un pedido pendiente, se cancela con motivo `REPLACED` y se libera su stock. Si algo falla después de reservar, se libera el stock.
2. **Pago**: el cliente paga en Stripe. Stripe llama a `POST /payments/webhook` (público, sin JWT, con la firma `Stripe-Signature`). El gateway reenvía el cuerpo crudo a payment-service (`payment.handle-webhook`), que verifica la firma, actualiza su `Payment` y publica `payment.succeeded` o `payment.failed`.
3. **Eventos punto a punto**: cada evento se entrega solo a las colas de `EVENT_SUBSCRIBERS` (en `@visto/contracts`), no se difunde por un exchange. Hoy `payment.succeeded` y `payment.failed` van a `order_queue`; order-service los consume y pasa el pedido a `PAID` (confirma el stock y vacía el carrito) o `CANCELLED` con `PAYMENT_FAILED` (libera el stock).
4. **Envío**: un admin pasa `PAID` a `SHIPPED`; `PENDING_PAYMENT` solo puede cancelarse. Las demás transiciones responden `409`.

```mermaid
sequenceDiagram
    actor C as Cliente
    participant G as API Gateway
    participant O as order-service
    participant K as cart-service
    participant CT as catalog-service
    participant P as payment-service
    participant S as Stripe

    C->>G: POST /orders
    G->>O: RPC crear pedido
    O->>O: Cancelar pendiente previo (REPLACED) y liberar su stock
    O->>K: Obtener carrito
    K-->>O: Items
    O->>CT: Reservar stock por orderId
    O->>O: Guardar pedido PENDING_PAYMENT
    O->>P: payment.create-checkout-session
    P->>S: Crear sesion de Checkout
    S-->>P: checkoutUrl
    P-->>O: checkoutUrl
    O-->>G: orderId, checkoutUrl, expiresAt
    G-->>C: checkoutUrl
    C->>S: Paga en Stripe Checkout
    S->>G: POST /payments/webhook
    G->>P: payment.handle-webhook con cuerpo crudo
    P->>P: Verificar firma y deduplicar por id de evento
    P-)O: evento payment.succeeded o payment.failed
    alt payment.succeeded
        O->>O: Pedido a PAID
        O->>CT: Confirmar stock
        O->>K: Vaciar carrito
    else payment.failed o sesion expirada
        O->>O: Pedido a CANCELLED con PAYMENT_FAILED
        O->>CT: Liberar stock
    end
    Note over O: Cada 60 s un job expira los PENDING_PAYMENT vencidos (EXPIRED) y reintenta las liquidaciones pendientes
```

### Estados del pedido

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT
    PENDING_PAYMENT --> PAID: payment.succeeded
    PENDING_PAYMENT --> CANCELLED: PAYMENT_FAILED, EXPIRED, ADMIN, REPLACED
    PAID --> SHIPPED: admin
    CANCELLED --> [*]
    SHIPPED --> [*]
```

### Idempotencia
- Stripe reintenta webhooks, así que payment-service guarda el `id` de cada evento de Stripe en `processed_stripe_events` y responde sin efectos si ya lo vio. El mismo id se usa como `eventId` del evento publicado.
- order-service guarda cada `eventId` en `processed_events` y lo registra **después** de aplicar la transición, así un fallo permite reprocesar.
- Crear la sesión de Checkout es idempotente por `orderId` (y Stripe recibe la idempotency key `checkout-session-<orderId>`); reservar, confirmar y liberar stock lo son por `orderId` en catalog.

### Liquidación y reconciliación
Cada transición a `PAID` o `CANCELLED` ejecuta un efecto obligatorio (confirmar o liberar stock). Si termina bien se marca `side_effects_settled_at`; si falla queda en `null`. El job de order-service (cada 60 s) hace dos cosas: expira los `PENDING_PAYMENT` vencidos (pregunta a payment-service; si Stripe ya cobró lo pasa a `PAID`, si no lo cancela con `EXPIRED` y expira la sesión) y reintenta la liquidación de los pedidos sin liquidar. Así un evento perdido o un catalog caído se corrige solo.

### Timeouts
Gateway: 5 s por llamada RPC. Servicios entre sí (order, cart): 3 s (`RPC_TIMEOUT_MS`). El timeout interno siempre vence primero, así el `503` lleva el mensaje del servicio que realmente falló.

### Probar el flujo sin Stripe real
`docker-compose.e2e.yml` y el perfil `e2e` agregan un Stripe falso (`tests/e2e/fake-stripe`) y `STRIPE_API_BASE_URL` en payment-service. Ver `docs/testing.md`.
