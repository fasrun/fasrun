# Multi-stage container image for FASRUN-CONNECT-SVC (SF-1 T018, D-17, R-platform-013).
FROM node:24-bookworm-slim AS builder

WORKDIR /workspace
RUN npm install -g pnpm@12.16.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.json .npmrc ./
COPY tools ./tools
COPY packages ./packages
COPY plugins ./plugins
COPY apps ./apps

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @fasrun/fasrun-connect-svc... build
RUN pnpm --filter @fasrun/fasrun-connect-svc deploy --prod --legacy /out
RUN cp -r apps/fasrun-connect-svc/dist /out/dist

# Git smart HTTPS transport. Include only Git, its HTTPS helper and their shared libraries.
FROM debian:trixie-slim AS git-runtime
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && \
    mkdir -p /runtime/usr/bin /runtime/usr/lib/git-core && \
    cp /usr/bin/git /runtime/usr/bin/ && \
    cp -L /usr/lib/git-core/git-remote-https /runtime/usr/lib/git-core/ && \
    ldd /usr/bin/git /usr/lib/git-core/git-remote-https | awk '/=> \// {print $3}' | sort -u | xargs cp -L --parents -t /runtime

FROM gcr.io/distroless/nodejs24-debian13:nonroot
COPY --from=git-runtime /runtime/ /
ENV GIT_EXEC_PATH=/usr/lib/git-core

WORKDIR /app
ENV NODE_ENV=production
ENV FASRUN_CONNECT_HOST=0.0.0.0
ENV FASRUN_CONNECT_PORT=7011

COPY --from=builder --chown=65532:65532 /out /app

USER 65532:65532
EXPOSE 7011
CMD ["dist/index.mjs"]
