# Built by Coolify on the droplet (push to staging -> build -> deploy). docs/deployment.md
# Everything is packed into a few files, so the final image has no node_modules.

FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
# Downloads depend on the lockfile alone, so a source edit reuses this layer.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter '@mullu/api...' --filter '@mullu/app...'
# Keeps the build inside the memory of a small droplet.
ENV NODE_OPTIONS=--max-old-space-size=1024 CI=1 EXPO_NO_TELEMETRY=1
# One after the other, to need less memory at once.
RUN pnpm --filter @mullu/api build && pnpm --filter @mullu/app build --max-workers 2

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 WEB_DIR=/app/web MIGRATIONS_DIR=/app/migrations
COPY --from=build /app/apps/api/dist ./
COPY --from=build /app/packages/db/migrations ./migrations
COPY --from=build /app/apps/app/dist ./web
USER node
EXPOSE 3000
# Runs with node, so the image needs no curl. The start period covers the migrations.
HEALTHCHECK --interval=15s --timeout=5s --start-period=90s --start-interval=2s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--enable-source-maps", "--max-old-space-size=192", "server.mjs"]
