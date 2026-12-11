# @visto/nest-common

Codigo compartido por los servicios NestJS de Visto (hibridos: RabbitMQ + `GET /health`). ESM, compila a `dist` con declaraciones (`yarn workspace @visto/nest-common build`). Turborepo lo construye antes que los servicios (`^build`).

## Contenido

| Export | Que hace |
| --- | --- |
| `createRpcError(statusCode, message)`, `buildRpcErrorBody`, `getReasonPhrase` | Errores de negocio con forma `RpcErrorBody` |
| `RpcExceptionFilter` | Garantiza que el cliente siempre reciba un `RpcErrorBody` (500 generico para errores inesperados) |
| `RpcContextInterceptor` | Ack manual exactamente una vez, `correlationId` en los logs y log `RPC message handled` |
| `requireUserId(meta)`, `INVALID_SESSION_MESSAGE` | Devuelve `meta.userId` o responde 401 `Sesión inválida o vencida.` |
| `requireRole(meta, role)`, `FORBIDDEN_MESSAGE` | Responde 403 `No tenés permisos para esta acción.` si `meta.role` no es el rol requerido (defensa en profundidad tras el guard del gateway) |
| `RMQ_PREFETCH_COUNT`, `buildRmqServerOptions(url, queue)` | Opciones del microservicio RMQ (durable, `noAck: false`, prefetch 10) |
| `buildRmqClientOptions(url, queue)` | Opciones de un cliente RMQ (cola durable) |
| `registerRmqClient(token, queue)` | `ClientsModule.registerAsync` con `RABBITMQ_URL` de `ConfigService`; el cliente se inyecta con `@Inject(token)` |
| `sendRpc(client, pattern, data, meta, timeoutMs)` | Envia el sobre `{ meta, data }` con timeout; ante fallo lanza `RpcCallError` |
| `RpcCallError` | `kind`: `timeout`, `remote` (con `body: RpcErrorBody` validado) o `unavailable`; `cause` conserva el error original |
| `EventsModule.forRoot()`, `getEventClientToken(queue)`, `getEventSubscriberQueues()` | Modulo global: registra un cliente RMQ por cada cola de `EVENT_SUBSCRIBERS` y provee `EventPublisher` |
| `EventPublisher.publish(event, data, { correlationId, eventId? })` | Arma el `EventMessage`, hace `emit` a cada cola suscriptora y espera cada emit; si falla rechaza con un error que nombra evento y cola. Sin suscriptores no emite. Devuelve el mensaje |
| `buildEventMessage(data, options, now?)`, `isEventMessage(value)` | Helper puro del sobre de evento y type guard |
| `buildRmqHealthCheckOptions(url, queue)` | Argumento de `MicroserviceHealthIndicator.pingCheck` (timeout 3 s) |
| `startHybridApp(appModule, queue)` | Crea la app Express con logger pino, conecta RMQ, activa shutdown hooks y escucha en `PORT` |
| `NodeEnv`, `LOG_LEVELS`, `BaseEnvironmentVariables`, `createEnvValidator(cls)` | Validacion de entorno (`NODE_ENV` default `development`, `PORT` default 3000, `RABBITMQ_URL` requerida, `LOG_LEVEL` default `info`) |
| `createLoggerModule()` | `LoggerModule` de nestjs-pino con `LOG_LEVEL` y pino-pretty en `development` |

## Como lo usa un servicio nuevo

1. Agregar `"@visto/nest-common": "workspace:*"` a `dependencies` (junto con las peer dependencies: Nest, rxjs, pino, amqplib, class-validator, class-transformer y `@visto/contracts`).
2. En `Dockerfile`, copiar `packages/nest-common/package.json` y `packages/nest-common/dist` al stage `runtime`, igual que contracts.
3. Entorno propio que extiende la base (el default de `PORT` se puede sobrescribir):

```ts
export class EnvironmentVariables extends BaseEnvironmentVariables {
  override PORT: number = 3102;

  @IsString()
  DATABASE_URL!: string;
}

export const validate = createEnvValidator(EnvironmentVariables);
```

4. `app.module.ts`:

```ts
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, validate }), createLoggerModule()],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RpcContextInterceptor },
    { provide: APP_FILTER, useClass: RpcExceptionFilter },
  ],
})
export class AppModule {}
```

5. `main.ts`: `void startHybridApp(AppModule, QUEUES.CATALOG);`
6. Health: `microservice.pingCheck('rabbitmq', buildRmqHealthCheckOptions(url, QUEUES.CATALOG))`.

## Eventos de dominio

Entrega punto a punto: el publisher envia el evento a cada cola de `EVENT_SUBSCRIBERS[event]`, sin exchanges.

Publicar (el servicio importa `EventsModule.forRoot()` en su `AppModule`, requiere `ConfigModule` y `createLoggerModule()`):

```ts
@Module({ imports: [EventsModule.forRoot()] })
export class AppModule {}

await this.eventPublisher.publish(EVENTS.PAYMENT_SUCCEEDED, payload, { correlationId });
```

Si el broker falla, `publish` rechaza y el llamador decide que hacer (por ejemplo, reintentar con el mismo `eventId`).

Suscribirse: el servicio declara un handler en su propia cola con `@EventPattern(EVENTS.X)` y recibe un `EventMessage<T>`. `RpcContextInterceptor` toma el `correlationId` del evento y hace ack una sola vez. No hay redelivery del broker, asi que los handlers deben ser idempotentes por `eventId`.

## Scripts

- `yarn workspace @visto/nest-common build` / `lint` / `typecheck` / `test`.
- El test exige 80% de lineas sobre `src` (sin `index.ts`).
