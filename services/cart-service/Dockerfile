FROM node:24-alpine AS pruner
RUN npm install -g turbo@2.11.14
WORKDIR /repo
COPY . .
RUN turbo prune cart-service --docker

FROM node:24-alpine AS builder
RUN corepack enable
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
COPY --from=pruner /repo/out/yarn.lock ./yarn.lock
RUN yarn install --immutable
COPY --from=pruner /repo/out/full/ .
RUN yarn turbo run build --filter=cart-service

FROM node:24-alpine AS deps
RUN corepack enable
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
COPY --from=pruner /repo/out/yarn.lock ./yarn.lock
RUN apk add --no-cache openssl
RUN yarn workspaces focus cart-service --production && yarn cache clean --all
RUN /repo/node_modules/.bin/prisma version

FROM node:24-alpine AS runtime
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=builder /repo/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=builder /repo/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder /repo/packages/nest-common/package.json ./packages/nest-common/package.json
COPY --from=builder /repo/packages/nest-common/dist ./packages/nest-common/dist
COPY --from=builder /repo/services/cart-service/package.json ./services/cart-service/package.json
COPY --from=builder /repo/services/cart-service/dist ./services/cart-service/dist
COPY --from=builder /repo/services/cart-service/prisma ./services/cart-service/prisma
COPY --from=builder /repo/services/cart-service/prisma.config.ts ./services/cart-service/prisma.config.ts
WORKDIR /repo/services/cart-service
USER node
EXPOSE 3103
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3103)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "-c", "/repo/node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
