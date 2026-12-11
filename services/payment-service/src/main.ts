import { QUEUES } from '@visto/contracts';
import { startHybridApp } from '@visto/nest-common';
import { AppModule } from './app.module.js';

void startHybridApp(AppModule, QUEUES.PAYMENT);
