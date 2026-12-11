# Frontend only: builds the Vite app and serves dist/ with nginx. Supabase stays hosted.

FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Vite compiles these into the bundle, so they are needed at build time, not at run time.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
RUN test -n "$VITE_SUPABASE_URL" && test -n "$VITE_SUPABASE_ANON_KEY" \
  || { echo "Pass VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY as build args" >&2; exit 1; }
# Optional: shown at the bottom of every page.
ARG VITE_COMMIT_SHA
RUN npm run build

# Unprivileged: runs as uid 101 and listens on 8080.
FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
ARG VITE_COMMIT_SHA
LABEL org.opencontainers.image.revision="$VITE_COMMIT_SHA"
# The pinned image can lag behind fixed Alpine packages; take them at build time (ADR 0033).
USER root
RUN apk upgrade --no-cache
USER 101
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1:8080/healthz || exit 1
