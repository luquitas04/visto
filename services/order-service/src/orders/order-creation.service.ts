import { HttpStatus, Injectable } from '@nestjs/common';
import {
  EVENTS,
  ORDER_RULES,
  OrderCancelReason,
  type CartItemView,
  type CartView,
  type CheckoutSessionResult,
  type CreateOrderResult,
  type MessageMeta,
  type OrderCreatedData,
  type StockItem,
} from '@visto/contracts';
import { EventPublisher, createRpcError, requireUserId } from '@visto/nest-common';
import { randomUUID } from 'node:crypto';
import { PinoLogger } from 'nestjs-pino';
import { CartClient } from '../clients/cart-client.service.js';
import { CatalogClient } from '../clients/catalog-client.service.js';
import { PaymentClient } from '../clients/payment-client.service.js';
import { OrderStatus as DbOrderStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderLifecycleService } from './order-lifecycle.service.js';
import {
  EMPTY_CART_MESSAGE,
  PREVIOUS_ORDER_PAID_MESSAGE,
  UNAVAILABLE_ITEMS_MESSAGE,
} from './orders.constants.js';
import { ALREADY_PAID, PendingOrderCanceller } from './pending-order-canceller.service.js';

const MS_PER_MINUTE = 60_000;

interface OrderDraft {
  orderId: string;
  userId: string;
  cart: CartView;
  expiresAt: Date;
}

function toStockItems(items: CartItemView[]): StockItem[] {
  return items.map(({ variantId, quantity }) => ({ variantId, quantity }));
}

@Injectable()
export class OrderCreationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogClient,
    private readonly cart: CartClient,
    private readonly payment: PaymentClient,
    private readonly lifecycle: OrderLifecycleService,
    private readonly canceller: PendingOrderCanceller,
    private readonly publisher: EventPublisher,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(OrderCreationService.name);
  }

  async create(meta: MessageMeta): Promise<CreateOrderResult> {
    const userId = requireUserId(meta);
    await this.replacePendingOrders(userId, meta);
    const cart = await this.loadPurchasableCart(meta);
    const orderId = randomUUID();
    const stockItems = toStockItems(cart.items);
    const expiresAt = new Date(Date.now() + ORDER_RULES.PAYMENT_WINDOW_MINUTES * MS_PER_MINUTE);

    await this.catalog.reserveStock({ orderId, items: stockItems }, meta);
    await this.persistOrder({ orderId, userId, cart, expiresAt }, meta);
    const session = await this.openCheckoutSession({ orderId, cart, expiresAt }, meta);

    await this.prisma.order.update({
      where: { id: orderId },
      data: { checkoutSessionId: session.sessionId, expiresAt: new Date(session.expiresAt) },
    });
    await this.publishCreated(meta, { orderId, userId, total: cart.subtotal, items: stockItems });

    return { orderId, checkoutUrl: session.checkoutUrl, expiresAt: session.expiresAt };
  }

  private async replacePendingOrders(userId: string, meta: MessageMeta): Promise<void> {
    const pending = await this.prisma.order.findMany({
      where: { userId, status: DbOrderStatus.PENDING_PAYMENT },
      select: { id: true },
    });
    for (const { id } of pending) {
      const result = await this.canceller.cancelPending(id, OrderCancelReason.REPLACED, meta);
      if (result === ALREADY_PAID) {
        throw createRpcError(HttpStatus.CONFLICT, PREVIOUS_ORDER_PAID_MESSAGE);
      }
    }
  }

  private async loadPurchasableCart(meta: MessageMeta): Promise<CartView> {
    const cart = await this.cart.getCart(meta);
    if (cart.items.length === 0) {
      throw createRpcError(HttpStatus.CONFLICT, EMPTY_CART_MESSAGE);
    }
    if (cart.hasUnavailableItems) {
      throw createRpcError(HttpStatus.CONFLICT, UNAVAILABLE_ITEMS_MESSAGE);
    }
    return cart;
  }

  private async persistOrder(draft: OrderDraft, meta: MessageMeta): Promise<void> {
    const { orderId, userId, cart, expiresAt } = draft;
    try {
      await this.prisma.order.create({
        data: {
          id: orderId,
          userId,
          status: DbOrderStatus.PENDING_PAYMENT,
          total: cart.subtotal,
          itemCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
          expiresAt,
          items: {
            create: cart.items.map((item) => ({
              variantId: item.variantId,
              productId: item.productId,
              productSlug: item.productSlug,
              productName: item.productName,
              colorName: item.colorName,
              sku: item.sku,
              imageUrl: item.imageUrl,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              lineTotal: item.lineTotal,
            })),
          },
        },
        select: { id: true },
      });
    } catch (error) {
      await this.releaseStockBestEffort(orderId, meta);
      throw error;
    }
  }

  private async releaseStockBestEffort(orderId: string, meta: MessageMeta): Promise<void> {
    try {
      await this.catalog.releaseStock({ orderId }, meta);
    } catch (releaseError) {
      this.logger.error(
        { err: releaseError, orderId, correlationId: meta.correlationId },
        'Failed to release stock after order persistence failure',
      );
    }
  }

  private async openCheckoutSession(
    draft: Omit<OrderDraft, 'userId'>,
    meta: MessageMeta,
  ): Promise<CheckoutSessionResult> {
    const { orderId, cart, expiresAt } = draft;
    try {
      return await this.payment.createCheckoutSession(
        {
          orderId,
          items: cart.items.map((item) => ({
            name: `${item.productName} - ${item.colorName}`,
            unitPrice: item.unitPrice,
            quantity: item.quantity,
            imageUrl: item.imageUrl,
          })),
          total: cart.subtotal,
          expiresAt: expiresAt.toISOString(),
        },
        meta,
      );
    } catch (error) {
      await this.cancelAfterPaymentFailure(orderId, meta);
      throw error;
    }
  }

  private async cancelAfterPaymentFailure(orderId: string, meta: MessageMeta): Promise<void> {
    try {
      await this.lifecycle.cancel(orderId, OrderCancelReason.PAYMENT_FAILED, meta.correlationId);
    } catch (cancelError) {
      this.logger.error(
        { err: cancelError, orderId, correlationId: meta.correlationId },
        'Failed to cancel order after checkout session failure',
      );
    }
  }

  private async publishCreated(meta: MessageMeta, data: OrderCreatedData): Promise<void> {
    try {
      await this.publisher.publish(EVENTS.ORDER_CREATED, data, {
        correlationId: meta.correlationId,
      });
    } catch (error) {
      this.logger.warn(
        { err: error, orderId: data.orderId, correlationId: meta.correlationId },
        'Failed to publish order.created',
      );
    }
  }
}
