# Per-plugin isolated runner container for WebAssembly sandbox and independent container plugins (SF-9 T001, D-1, R-platform-023).
# Memory isolation is enforced strictly by container cgroup limits (NOT Extism maxPages); zero DB/secret mounts.
FROM node:24-slim AS runtime

RUN groupadd --gid 10001 fasrun && useradd --uid 10001 --gid 10001 --create-home fasrun

WORKDIR /app
COPY packages/plugin-runtime/dist ./dist
COPY packages/plugin-runtime/package.json ./package.json

ENV NODE_ENV=production
ENV FASRUN_PLUGIN_RUNNER_HOST=127.0.0.1
ENV FASRUN_PLUGIN_RUNNER_PORT=7021

USER 10001:10001
EXPOSE 7021

CMD ["node", "--experimental-permission", "--allow-fs-read=/app", "dist/index.mjs"]
