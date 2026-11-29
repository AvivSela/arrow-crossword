# Frontend only: builds the Vite app and serves dist/ with nginx. Supabase stays hosted.

FROM node:22-alpine AS build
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

FROM nginx:stable-alpine
ARG VITE_COMMIT_SHA
LABEL org.opencontainers.image.revision="$VITE_COMMIT_SHA"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
