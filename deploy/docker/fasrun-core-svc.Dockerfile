# Multi-stage container image for FASRUN-CORE-SVC (SF-1 T018, D-17, R-platform-013).
FROM rust:1.94-bookworm AS parser
WORKDIR /parser
COPY tools/trunk-parser/Cargo.* ./
COPY tools/trunk-parser/src ./src
RUN cargo build --locked --release

FROM node:24-bookworm-slim AS builder

WORKDIR /workspace
RUN npm install -g pnpm@12.16.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.json .npmrc JOIN.md ./
COPY tools ./tools
COPY packages ./packages
COPY plugins ./plugins
COPY apps ./apps

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @fasrun/fasrun-core-svc... build
RUN pnpm --filter @fasrun/fasrun-core-svc deploy --prod --legacy /out
RUN cp -r apps/fasrun-core-svc/dist /out/dist

FROM gcr.io/distroless/nodejs24-debian13:nonroot

WORKDIR /app
ENV NODE_ENV=production
COPY --from=parser /parser/target/release/fasrun-trunk-parser /usr/local/bin/fasrun-trunk-parser
ENV FASRUN_TRUNK_PARSER=/usr/local/bin/fasrun-trunk-parser
ENV FASRUN_CORE_HOST=0.0.0.0
ENV FASRUN_CORE_PORT=7010

COPY --from=builder --chown=65532:65532 /out /app

USER 65532:65532
EXPOSE 7010
CMD ["dist/index.mjs"]
