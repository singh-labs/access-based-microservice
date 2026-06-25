# syntax=docker/dockerfile:1.4
# =============================================================================
# GCP Portal — Production Multi-Stage Dockerfile
#
# Architecture:
#   base        → Node 22 Alpine + pnpm 9
#   deps        → Full pnpm workspace install (layer-cached)
#   builder     → Runs nx build target for a specific app
#   frontend    → nginx:alpine serving SPA + optional /api/* proxy
#   backend     → node:alpine with a self-contained esbuild bundle
#
# Backend bundling strategy:
#   nx target "bundle" uses esbuild with bundle:true + thirdParty:true.
#   All @gcp-portal/* workspace libs are INLINED at build time — no runtime
#   module resolution required. Only native binary deps (bcrypt) remain as
#   external requires and are npm-installed in the runtime stage.
#   This is the recommended NX approach for containerised Node.js.
#   Reference: https://nx.dev/nx-api/esbuild/executors/esbuild
#
# nginx strategy:
#   - Apps with backends: use default.conf.template + nginx-entrypoint.sh
#     which runs envsubst with an EXPLICIT allowlist ('${API_UPSTREAM}'),
#     preserving nginx built-in variables ($uri, $host, etc.)
#   - Static-only apps (reports): use static.conf with no proxy block
# =============================================================================

# ──────────────────────────────────────────────────────────────────────────────
# Stage 1: Base
# ──────────────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@9 --activate
WORKDIR /app

# ──────────────────────────────────────────────────────────────────────────────
# Stage 2: Dependencies
# Cached separately — only re-runs on lockfile/package.json changes
# ──────────────────────────────────────────────────────────────────────────────
FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/ ./apps/
COPY libs/ ./libs/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --config.ignore-scripts=false --no-frozen-lockfile

# ──────────────────────────────────────────────────────────────────────────────
# Stage 3: Builder
# ──────────────────────────────────────────────────────────────────────────────
FROM deps AS builder
ARG APP_NAME
ARG BUILD_TARGET=build
RUN test -n "$APP_NAME" || (echo "ERROR: APP_NAME build-arg is required" && exit 1)

COPY . .

# Generate TypeScript types from OpenAPI specs
RUN pnpm openapi:generate

# Sync TypeScript project references
RUN npx nx sync 2>/dev/null || true

# Build:
#   Frontends → BUILD_TARGET=build   → Vite production build  → dist/
#   Backends  → BUILD_TARGET=bundle  → esbuild bundle:true    → dist/bundle.js
RUN npx nx run ${APP_NAME}:${BUILD_TARGET}

# ──────────────────────────────────────────────────────────────────────────────
# Stage 4: Frontend — nginx SPA with optional API proxy
# ──────────────────────────────────────────────────────────────────────────────
FROM nginx:alpine AS frontend
ARG APP_DIR
# NGINX_TYPE: "proxy" (default) for apps with a backend API,
#             "static" for pure frontend-only apps (e.g. reports)
ARG NGINX_TYPE=proxy
RUN test -n "$APP_DIR" || (echo "ERROR: APP_DIR build-arg is required" && exit 1)

RUN rm -rf /usr/share/nginx/html/*

# Copy nginx configuration based on NGINX_TYPE
COPY infra/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY infra/nginx/static.conf           /etc/nginx/static.conf

# Custom entrypoint for proxy-type: selective envsubst preserves $uri, $host etc.
COPY infra/nginx/nginx-entrypoint.sh   /docker-entrypoint.d/40-envsubst-limited.sh
RUN chmod +x /docker-entrypoint.d/40-envsubst-limited.sh

# Remove the default nginx envsubst entrypoint — ours handles it correctly
RUN rm -f /docker-entrypoint.d/20-envsubst-on-templates.sh

# For static apps: overwrite the default.conf.template with static.conf content
# so the proxy block is never rendered regardless of API_UPSTREAM
RUN if [ "$NGINX_TYPE" = "static" ]; then \
      cp /etc/nginx/static.conf /etc/nginx/conf.d/default.conf && \
      rm /etc/nginx/templates/default.conf.template; \
    fi

COPY --from=builder /app/${APP_DIR}/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

# ──────────────────────────────────────────────────────────────────────────────
# Stage 5: Backend — Node runtime with bundled app
# ──────────────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS backend
ARG APP_DIR
RUN test -n "$APP_DIR" || (echo "ERROR: APP_DIR build-arg is required" && exit 1)

# Build tools needed to compile native addons (bcrypt uses node-gyp)
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Copy the self-contained bundle (all workspace libs inlined by esbuild)
COPY --from=builder /app/${APP_DIR}/dist/bundle.js ./
# Copy package.json for the native dep install step
COPY --from=builder /app/${APP_DIR}/package.json ./

# Copy runtime data assets (seed-users.json, etc.)
# In bundled mode __dirname = /app, so data files must be at /app/data/
# All backend apps have a src/data/ directory (may be empty for apps without seeds)
COPY --from=builder /app/${APP_DIR}/src/data ./data/

# Install only native/external production deps (bcrypt, etc.)
# All @gcp-portal/* workspace libs are already inlined in bundle.js
RUN npm install --production --ignore-scripts=false \
    && npm cache clean --force

EXPOSE 3000
CMD ["node", "bundle.js"]
