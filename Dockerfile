# Build stage: install, build web and server, and prune the server to production dependencies.
FROM node:26.15.0-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS build
WORKDIR /app
RUN npm install --global pnpm@12.29.0
# The whole repository (minus .dockerignore) is copied, so new workspace packages need no Dockerfile change.
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @searud/web run build \
 && pnpm --filter @searud/server run build \
 && pnpm --filter @searud/server --prod deploy /out

# Runtime stage: production dependencies, the server bundle (main.mjs and job.mjs), migrations and the SPA.
FROM node:26.15.0-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS runtime
ARG GIT_SHA=dev
ENV NODE_ENV=production \
    APP_VERSION=${GIT_SHA} \
    PUBLIC_DIR=/app/public \
    MIGRATIONS_DIR=/app/drizzle \
    PORT=8080
WORKDIR /app
COPY --from=build --chown=node:node /out/ ./
COPY --from=build --chown=node:node /app/apps/web/dist ./public
USER node
EXPOSE 8080
CMD ["node", "dist/main.mjs"]
