FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY packages/shared/package.json packages/shared/
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci
COPY tsconfig*.json ./
COPY packages/shared/ packages/shared/
COPY server/ server/
COPY client/ client/
COPY tests/fixtures/table.ts tests/fixtures/table.ts
RUN npm run build

FROM node:26-bookworm-slim AS release
WORKDIR /app
ENV NODE_ENV=production KABBO_BIND=0.0.0.0 PORT=3001 DRAIN_GRACE_MS=60000
STOPSIGNAL SIGTERM
COPY package*.json ./
COPY packages/shared/package.json packages/shared/
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci --omit=dev --workspace=@kabbo/server --workspace=@kabbo/shared --include-workspace-root=false
COPY --from=build /app/packages/shared/src/ packages/shared/src/
COPY --from=build /app/server/src/ server/src/
COPY --from=build /app/client/dist/ client/dist/
USER node
EXPOSE 3001
HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>{if(!r.ok)process.exitCode=1},()=>{process.exitCode=1})"]
CMD ["node", "--import", "tsx", "server/src/cli.ts"]
