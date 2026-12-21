# syntax=docker/dockerfile:1
# Production image. Every page renders on demand (the locale layout says so), so the build needs no database; migrations run when the container starts.
# The image keeps the source and devDependencies: the Wörter import and the seed run in it with tsx.
FROM node:24-slim AS base
ENV COREPACK_HOME=/usr/local/share/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1
# Dependencies are installed once, in their own layer, so pnpm must not check them again before a script (#201): over a
# cached layer and a fresh checkout it tries to reinstall, and fails without a TTY. Development keeps the check.
ENV pnpm_config_verify_deps_before_run=false
WORKDIR /app
COPY package.json ./
# Installs the pnpm version package.json pins, so the container needs no download to start.
RUN corepack enable && corepack install

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN --mount=type=cache,id=pnpm,target=/var/cache/pnpm \
    pnpm install --frozen-lockfile --store-dir /var/cache/pnpm
COPY . .
# Payload refuses to start without a secret. This one exists only during the build; the real one comes at run time.
RUN PAYLOAD_SECRET=build-time-only pnpm build && rm -rf .next/cache

FROM base
ENV NODE_ENV=production \
    DATABASE_PUSH=false \
    HOSTNAME=0.0.0.0 \
    MEDIA_DIR=/data/media \
    PORT=3000
COPY --from=build --chown=node:node /app ./
# WORKDIR created /app as root; the import writes its bundle below it. Mount a volume at /data/media to keep uploads.
RUN chown node:node /app && install -d -o node -g node /data/media
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/en`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["pnpm", "start:production"]
