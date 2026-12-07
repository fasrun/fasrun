# Multi-stage container image for FASRUN-PORTAL-WEB (SF-1 T018, D-17, R-platform-013).
FROM node:24-bookworm-slim AS builder

WORKDIR /workspace
RUN npm install -g pnpm@12.16.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.json .npmrc ./
COPY tools ./tools
COPY packages ./packages
COPY plugins ./plugins
COPY apps ./apps

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @fasrun/fasrun-portal-web... build
RUN pnpm --filter @fasrun/fasrun-portal-web deploy --prod --legacy /out
RUN cp -r apps/fasrun-portal-web/dist /out/dist

FROM gcr.io/distroless/nodejs24-debian12:nonroot

WORKDIR /app
ENV NODE_ENV=production
ENV FASRUN_PORTAL_HOST=0.0.0.0
ENV FASRUN_PORTAL_PORT=7013

COPY --from=builder --chown=65532:65532 /out /app

USER 65532:65532
EXPOSE 7013
CMD ["dist/server/index.mjs"]
