# syntax=docker/dockerfile:1

# Stage 1: Shared base image
FROM node:24-bookworm-slim AS base

WORKDIR /app

COPY package.json package-lock.json ./

# Stage 2: Production dependencies
FROM base AS dependencies

RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev

# Stage 3: Application testing
FROM base AS test

RUN --mount=type=cache,target=/root/.npm \
    npm ci

COPY src/ ./src/
COPY public/ ./public/
COPY views/ ./views/
COPY tests/ ./tests/

RUN npm test

# Stage 4: Production runtime
FROM node:24-bookworm-slim AS production

ENV NODE_ENV=production
ENV PORT=3000

WORKDIR /app

COPY --from=dependencies /app/node_modules ./node_modules

COPY package.json ./

COPY src/ ./src/
COPY public/ ./public/
COPY views/ ./views/

USER node

EXPOSE 3000

HEALTHCHECK --interval=15s \
    --timeout=5s \
    --start-period=10s \
    --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "src/server.js"]