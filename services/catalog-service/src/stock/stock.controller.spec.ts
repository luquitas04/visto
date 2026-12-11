import { jest } from '@jest/globals';
import { ReservationStatus } from '@visto/contracts';
import type { ReservationsService } from './reservations.service.js';
import { StockController } from './stock.controller.js';
import type { VariantsAvailabilityService } from './variants-availability.service.js';

const META = { correlationId: 'corr-1' };

describe('StockController', () => {
  it('delegates each pattern to its service', async () => {
    const result = { orderId: 'o1', status: ReservationStatus.RESERVED };
    const getVariants = jest.fn<VariantsAvailabilityService['getVariants']>().mockResolvedValue([]);
    const reserve = jest.fn<ReservationsService['reserve']>().mockResolvedValue(result);
    const release = jest.fn<ReservationsService['release']>().mockResolvedValue(result);
    const confirm = jest.fn<ReservationsService['confirm']>().mockResolvedValue(result);
    const controller = new StockController(
      { getVariants } as unknown as VariantsAvailabilityService,
      { reserve, release, confirm } as unknown as ReservationsService,
    );

    await controller.getVariants({ meta: META, data: { variantIds: ['a'] } });
    await controller.reserve({ meta: META, data: { orderId: 'o1', items: [] } });
    await controller.release({ meta: META, data: { orderId: 'o1' } });
    await controller.confirm({ meta: META, data: { orderId: 'o1' } });

    expect(getVariants).toHaveBeenCalledWith({ variantIds: ['a'] });
    expect(reserve).toHaveBeenCalledWith(META, { orderId: 'o1', items: [] });
    expect(release).toHaveBeenCalledWith(META, { orderId: 'o1' });
    expect(confirm).toHaveBeenCalledWith(META, { orderId: 'o1' });
  });
});
