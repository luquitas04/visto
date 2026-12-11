# @visto/contracts

Contratos compartidos entre el API Gateway y los servicios: colas, patterns RPC, eventos, payloads, vistas y reglas de negocio constantes. Solo tipos, enums y constantes (más un par de funciones puras); no depende de Nest. Compila a `dist` con `tsc` (`yarn workspace @visto/contracts build`) y Turborepo lo construye antes que los consumidores (`^build`).

Regla del repo: los strings de patterns, eventos y colas nunca se escriben a mano; se importan de acá.

## Exports

Todo sale de `src/index.ts`.

| Archivo | Export | Contenido |
| --- | --- | --- |
| `queues.ts` | `QUEUES`, `QueueName` | `auth_queue`, `catalog_queue`, `cart_queue`, `order_queue`, `payment_queue` |
| `patterns.ts` | `AUTH_PATTERNS`, `CATALOG_PATTERNS`, `CART_PATTERNS`, `ORDER_PATTERNS`, `PAYMENT_PATTERNS`, `PATTERNS` | Patterns RPC `<servicio>.<accion>` (ej. `auth.login`, `catalog.reserve-stock`) |
| `events.ts` | `EVENTS`, `EventName`, `EVENT_SUBSCRIBERS` | Nombres de eventos (`order.created`, `payment.succeeded`, `payment.failed`, `stock.low-reached`, `stock.depleted`) y el mapa evento -> colas suscriptoras |
| `roles.ts` | `Role` | `CUSTOMER`, `ADMIN` |
| `messages.ts` | `MessageMeta`, `RpcMessage<T>`, `EventMessage<T>` | Sobres: RPC (`{ meta: { correlationId, userId?, role? }, data }`) y evento (`eventId`, `occurredAt`, `correlationId`, `data`) |
| `errors.ts` | `RpcErrorBody`, `isRpcErrorBody` | Forma `{ statusCode, message, error }` de los errores RPC y su type guard |
| `pagination.ts` | `PAGINATION`, `PaginationQuery`, `PaginationMeta`, `Paginated<T>` | Defaults (página 1, tamaño 20, máximo 50) y forma `{ data, meta: { page, pageSize, total } }` |

### Por dominio

| Archivo | Payloads y vistas | Reglas y enums |
| --- | --- | --- |
| `auth.ts` | `RegisterPayload`, `LoginPayload`, `RefreshPayload`, `LogoutPayload`, `UpdateProfilePayload`, `UserProfile`, `AuthTokens`, `AuthResult`, `AccessTokenClaims` | `PASSWORD_RULES` |
| `catalog.ts` | Listado y detalle (`ListProductsPayload`, `ProductSummary`, `ProductDetail`, `CollectionDetail`), admin (`CreateProductPayload`, `UpdateProductPayload`, `CreateVariantPayload`, `AdminProduct`, `AdminVariant`, ...), stock interno (`GetVariantsPayload`, `VariantAvailability`, `ReserveStockPayload`, `ReleaseStockPayload`, `ConfirmStockPayload`, `StockReservationResult`) y datos de eventos (`StockLowReachedData`, `StockDepletedData`) | `CATALOG_RULES`, `DEFAULT_LOW_STOCK_THRESHOLD`, `FrameShape`, `FrameMaterial`, `FrameSize`, `ProductSort`, `StockStatus`, `ReservationStatus` |
| `cart.ts` | `AddCartItemPayload`, `UpdateCartItemPayload`, `RemoveCartItemPayload`, `CartView`, `CartItemView`, `AddWishlistItemPayload`, `RemoveWishlistItemPayload`, `WishlistView`, `WishlistItemView` | `CART_RULES` |
| `order.ts` | `CreateOrderResult`, `OrderSummary`, `AdminOrderSummary`, `OrderView`, `OrderItemView`, `ListMyOrdersPayload`, `GetMyOrderPayload`, `ListAllOrdersPayload`, `UpdateOrderStatusPayload`, `OrderCreatedData` | `OrderStatus`, `OrderCancelReason`, `ORDER_RULES`, `ADMIN_ORDER_TRANSITIONS`, `canAdminTransition(from, to)` |
| `payment.ts` | `CreateCheckoutSessionPayload`, `CheckoutSessionResult`, `ExpireCheckoutSessionPayload`, `ExpireCheckoutSessionResult`, `HandleWebhookPayload`, `HandleWebhookResult`, `PaymentSucceededData`, `PaymentFailedData` | `PaymentStatus`, `PaymentFailureReason`, `ExpireCheckoutSessionOutcome`, `PAYMENT_CURRENCY`, `STRIPE_MINOR_UNITS_PER_PESO` |

Los montos son pesos enteros, sin centavos. Solo payment-service convierte a centavos con `STRIPE_MINOR_UNITS_PER_PESO`.

## Eventos y suscriptores

`EVENT_SUBSCRIBERS` define a qué colas se entrega cada evento. `EventPublisher` de `@visto/nest-common` hace `emit` solo a esas colas.

| Evento | Suscriptores |
| --- | --- |
| `payment.succeeded` | `order_queue` |
| `payment.failed` | `order_queue` |
| `order.created` | ninguno todavía |
| `stock.low-reached` | ninguno todavía |
| `stock.depleted` | ninguno todavía |

Al sumar un consumidor de un evento hay que agregar su cola en `EVENT_SUBSCRIBERS`.

## Scripts

- `yarn workspace @visto/contracts build` / `lint` / `typecheck` / `test`.
