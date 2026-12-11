import { Global, Module } from '@nestjs/common';
import { QUEUES, type QueueName } from '@visto/contracts';
import { registerRmqClient } from '@visto/nest-common';
import { RPC_CLIENT_TOKENS } from './rpc.constants.js';
import { RpcClient } from './rpc-client.service.js';

const queueNames = Object.values(QUEUES) as QueueName[];

@Global()
@Module({
  imports: [...queueNames.map((queue) => registerRmqClient(RPC_CLIENT_TOKENS[queue], queue))],
  providers: [RpcClient],
  exports: [RpcClient],
})
export class RpcModule {}
