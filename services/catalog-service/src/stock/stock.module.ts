import { Module } from '@nestjs/common';
import { ReservationsService } from './reservations.service.js';
import { StockAlertService } from './stock-alert.service.js';
import { StockEventsPublisher } from './stock-events.publisher.js';
import { StockController } from './stock.controller.js';
import { VariantsAvailabilityService } from './variants-availability.service.js';

@Module({
  controllers: [StockController],
  providers: [
    StockEventsPublisher,
    StockAlertService,
    VariantsAvailabilityService,
    ReservationsService,
  ],
  exports: [StockAlertService],
})
export class StockModule {}
