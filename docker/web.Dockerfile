# Service web de Mon Prof (Next.js). Contexte = racine du dépôt :
#   docker build -f docker/web.Dockerfile -t mon-prof-web .
# Les migrations de la base s'appliquent au démarrage. L'espace de travail complet est
# gardé dans l'image pour que `pnpm admin:reset-password` fonctionne dans le conteneur.
FROM node:22.23.4-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@11.21.0 --activate
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/curriculum/package.json packages/curriculum/
COPY packages/tutor/package.json packages/tutor/
COPY packages/exercises/package.json packages/exercises/
COPY packages/visuals/package.json packages/visuals/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS runtime
ENV NODE_ENV=production \
    APP_DATA_DIR=/data \
    PORT=3000
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/sante').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
WORKDIR /app/apps/web
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
