# syntax=docker/dockerfile:1

# As etapas de construção rodam na arquitetura de quem constrói: o resultado é só
# JavaScript, então serve para arm64 e amd64 sem compilar sob emulação.
FROM --platform=$BUILDPLATFORM node:26-alpine AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
# O Node não traz mais o corepack. A versão do pnpm continua vindo do packageManager.
RUN npm install -g corepack@0.37.0 && corepack enable
WORKDIR /app
# Só os manifestos: mudar código não refaz a instalação.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/engine/package.json packages/engine/
COPY packages/shared/package.json packages/shared/
COPY e2e/package.json e2e/

FROM base AS build
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir /pnpm-store \
      --filter "@ladrilho/web..." --filter "@ladrilho/server..."
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN pnpm build

# Dependências de produção do servidor, nas versões do lockfile. Todas são JavaScript puro;
# uma dependência nativa exigiria tirar daqui o $BUILDPLATFORM.
FROM base AS deps
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --prod --frozen-lockfile --ignore-scripts --store-dir /pnpm-store \
      --filter "@ladrilho/server"

FROM node:26-alpine
# O Nest se despede reenviando o sinal a si mesmo, e o kernel ignora isso no PID 1: o tini ocupa esse lugar.
RUN apk add --no-cache tini
ENV NODE_ENV=production PORT=3001 WEB_DIST=/app/apps/web/dist WORDS_DIR=/app/apps/server/words
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY --from=deps /app/apps/server/node_modules apps/server/node_modules
COPY --from=build /app/apps/server/package.json apps/server/
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist
COPY apps/server/words/*.txt apps/server/words/
USER node
EXPOSE 3001
# O servidor só atende depois das migrações e da carga de palavras.
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --start-interval=2s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "apps/server/dist/main.js"]
