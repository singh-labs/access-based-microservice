# syntax=docker/dockerfile:1.4
# ──────────────────────────────────────────────
# Stage 1: Base Alpine & pnpm Setup
# ──────────────────────────────────────────────
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@9 --activate
WORKDIR /app

# ──────────────────────────────────────────────
# Stage 2: Dependencies
# ──────────────────────────────────────────────
FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/ ./apps/
COPY libs/ ./libs/
# Run install using cache mount for speed
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --config.minimum-release-age=0 --config.ignore-scripts=false --no-frozen-lockfile

# ──────────────────────────────────────────────
# Stage 3: Build
# ──────────────────────────────────────────────
FROM deps AS builder
ARG APP_NAME
ARG BUILD_TARGET=build
# Require APP_NAME to be set
RUN test -n "$APP_NAME" || (echo "APP_NAME argument is required" && exit 1)

# Copy all source files
COPY . .

# First, generate the API types (since libs/api-types relies on openapi-typescript)
RUN pnpm openapi:generate

# Sync workspace (e.g. TypeScript project references)
RUN npx nx sync || true

# Build the specific app using Nx (either 'build' or 'prune' for backends)
RUN npx nx run ${APP_NAME}:${BUILD_TARGET}

# ──────────────────────────────────────────────
# Stage 4: Frontend Runtime (NGINX)
# ──────────────────────────────────────────────
FROM nginx:alpine AS frontend
ARG APP_NAME
ARG APP_DIR
RUN test -n "$APP_DIR" || (echo "APP_DIR argument is required" && exit 1)

# Remove default nginx static assets
RUN rm -rf /usr/share/nginx/html/*

# Copy the custom SPA template for env substitution
COPY infra/nginx/default.conf.template /etc/nginx/templates/default.conf.template

# Copy the built assets from the builder stage
COPY --from=builder /app/${APP_DIR}/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

# ──────────────────────────────────────────────
# Stage 5: Backend Runtime (Node)
# ──────────────────────────────────────────────
FROM node:22-alpine AS backend
ARG APP_NAME
ARG APP_DIR
RUN test -n "$APP_DIR" || (echo "APP_DIR argument is required" && exit 1)
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@9 --activate
WORKDIR /app

# Copy the pruned backend dist folder which contains main.js, package.json, pnpm-lock.yaml, and workspace_modules
COPY --from=builder /app/${APP_DIR}/dist ./

# Install production dependencies
RUN pnpm install --prod --frozen-lockfile

EXPOSE 3000
CMD ["node", "main.js"]
