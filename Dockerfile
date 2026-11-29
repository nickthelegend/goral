# Goral server: API, agent, x402, keeper (fork) and the built web app on one port.
FROM node:24-slim AS build
WORKDIR /app
RUN npm i -g pnpm@10.29.2
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/core/package.json packages/core/
COPY packages/server/package.json packages/server/
COPY packages/mcp/package.json packages/mcp/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY packages packages
COPY apps apps
COPY scripts scripts
RUN cd apps/web && pnpm build

FROM node:24-slim
WORKDIR /app
RUN npm i -g pnpm@10.29.2
COPY --from=build /app /app
COPY assets assets
ENV HOST=0.0.0.0 PORT=8780
EXPOSE 8780
CMD ["pnpm", "--filter", "@goral/server", "start"]
