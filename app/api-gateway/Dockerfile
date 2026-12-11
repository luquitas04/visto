FROM node:24-alpine AS pruner
RUN npm install -g turbo@2.11.14
WORKDIR /repo
COPY . .
RUN turbo prune api-gateway --docker

FROM node:24-alpine AS builder
RUN corepack enable
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
COPY --from=pruner /repo/out/yarn.lock ./yarn.lock
RUN yarn install --immutable
COPY --from=pruner /repo/out/full/ .
RUN yarn turbo run build --filter=api-gateway

FROM node:24-alpine AS deps
RUN corepack enable
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
COPY --from=pruner /repo/out/yarn.lock ./yarn.lock
RUN yarn workspaces focus api-gateway --production && yarn cache clean --all

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=builder /repo/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=builder /repo/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder /repo/packages/nest-common/package.json ./packages/nest-common/package.json
COPY --from=builder /repo/packages/nest-common/dist ./packages/nest-common/dist
COPY --from=builder /repo/app/api-gateway/package.json ./app/api-gateway/package.json
COPY --from=builder /repo/app/api-gateway/dist ./app/api-gateway/dist
WORKDIR /repo/app/api-gateway
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
