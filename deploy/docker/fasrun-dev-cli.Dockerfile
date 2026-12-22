# Multi-stage container image for FASRUN-DEV-CLI / `fasrun migrate` job (SF-1 T018, D-17, R-platform-013).
FROM node:24-bookworm-slim AS builder

WORKDIR /workspace
RUN npm install -g pnpm@12.16.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.json .npmrc ./
COPY tools ./tools
COPY packages ./packages
COPY plugins ./plugins
COPY apps ./apps
COPY deploy/keycloak ./deploy/keycloak
COPY deploy/keycloak-theme ./deploy/keycloak-theme

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @fasrun/fasrun-dev-cli... build
RUN pnpm --filter @fasrun/fasrun-dev-cli deploy --prod --legacy /out
RUN mkdir -p /out/plugins && \
    for dir in plugins/*/*-backend/migrations; do \
      if [ -d "$dir" ]; then \
        mkdir -p "/out/$(dirname "$dir")" && cp -r "$dir" "/out/$dir"; \
      fi; \
    done

FROM gcr.io/distroless/nodejs24-debian13:nonroot

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder --chown=65532:65532 /out /app

USER 65532:65532
CMD ["bin/run.js"]
