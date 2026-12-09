import { createLoggerModule } from './logger.module.js';

describe('createLoggerModule', () => {
  it('returns a dynamic module', () => {
    const dynamicModule = createLoggerModule();
    expect(dynamicModule.module).toBeDefined();
  });
});
