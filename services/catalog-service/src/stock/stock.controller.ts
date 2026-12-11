import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CATALOG_PATTERNS,
  type ConfirmStockPayload,
  type GetVariantsPayload,
  type ReleaseStockPayload,
  type ReserveStockPayload,
  type RpcMessage,
  type StockReservationResult,
  type VariantAvailability,
} from '@visto/contracts';
import { ReservationsService } from './reservations.service.js';
import { VariantsAvailabilityService } from './variants-availability.service.js';

@Controller()
export class StockController {
  constructor(
    private readonly variantsAvailabilityService: VariantsAvailabilityService,
    private readonly reservationsService: ReservationsService,
  ) {}

  @MessagePattern(CATALOG_PATTERNS.GET_VARIANTS)
  getVariants(@Payload() message: RpcMessage<GetVariantsPayload>): Promise<VariantAvailability[]> {
    return this.variantsAvailabilityService.getVariants(message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.RESERVE_STOCK)
  reserve(@Payload() message: RpcMessage<ReserveStockPayload>): Promise<StockReservationResult> {
    return this.reservationsService.reserve(message.meta, message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.RELEASE_STOCK)
  release(@Payload() message: RpcMessage<ReleaseStockPayload>): Promise<StockReservationResult> {
    return this.reservationsService.release(message.meta, message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.CONFIRM_STOCK)
  confirm(@Payload() message: RpcMessage<ConfirmStockPayload>): Promise<StockReservationResult> {
    return this.reservationsService.confirm(message.meta, message.data);
  }
}
