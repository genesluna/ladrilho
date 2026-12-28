# syntax=docker/dockerfile:1

# As etapas de construção rodam na arquitetura de quem constrói: o Rust compila para a outra sem emulação, e o cliente
# é só JavaScript.

# A versão é a do apps/server-rust/rust-toolchain.toml. É também a etapa dos testes (apps/server-rust/compose.yaml).
FROM --platform=$BUILDPLATFORM rust:1.100.1-alpine AS tools
RUN apk add --no-cache musl-dev && rustup component add clippy rustfmt

FROM tools AS server
ARG TARGETARCH
# Desligada no desenvolvimento, em que compilar depressa vale mais.
ARG LTO=fat
WORKDIR /app/apps/server-rust
COPY apps/server-rust .
# O cache é dividido por todas as cópias do repositório, e o cargo só olha a data dos arquivos. Sem o `touch`, uma cópia
# mais antiga levaria o binário da outra.
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/target \
    set -e; \
    case "$TARGETARCH" in arm64) cpu=aarch64 ;; *) cpu=x86_64 ;; esac; \
    target="$cpu-unknown-linux-musl"; \
    if [ "$cpu" != "$(uname -m)" ]; then \
      rustup target add "$target"; \
      export "CARGO_TARGET_$(echo "$target" | tr a-z- A-Z_)_LINKER=rust-lld"; \
    fi; \
    touch src/main.rs src/lib.rs; \
    CARGO_PROFILE_RELEASE_LTO="$LTO" cargo build --release --locked --target "$target" --target-dir /target; \
    cp "/target/$target/release/ladrilho-server" /

FROM --platform=$BUILDPLATFORM node:26-alpine AS web
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
# O Node não traz mais o corepack. A versão do pnpm continua vindo do packageManager.
RUN npm install -g corepack@0.37.0 && corepack enable
WORKDIR /app
# Só os manifestos: mudar código não refaz a instalação.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/nest-server/package.json apps/nest-server/
COPY apps/web/package.json apps/web/
COPY packages/engine/package.json packages/engine/
COPY packages/shared/package.json packages/shared/
COPY e2e/package.json e2e/
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir /pnpm-store --filter "@ladrilho/web..."
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN pnpm build

# O servidor sozinho, sem o cliente: é o do `pnpm dev`, em que o Vite entrega as telas.
# O binário não depende de nada instalado: não há Node nem node_modules aqui.
FROM alpine:3 AS api
ENV PORT=3001 WEB_DIST=/app/web WORDS_DIR=/app/words
COPY --from=server /ladrilho-server /usr/local/bin/
COPY apps/nest-server/words/*.txt /app/words/
USER nobody
EXPOSE 3001
# O servidor só atende depois das migrações e da carga de palavras.
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --start-interval=2s --retries=3 \
  CMD wget -qO /dev/null "http://127.0.0.1:$PORT/health"
CMD ["ladrilho-server"]

FROM api
COPY --from=web /app/apps/web/dist /app/web
