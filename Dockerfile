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
ENV CARGO_PROFILE_RELEASE_LTO=$LTO
WORKDIR /app
# O alvo fica na configuração do cargo, para as duas compilações usarem o mesmo.
RUN set -e; \
    case "$TARGETARCH" in arm64) cpu=aarch64 ;; *) cpu=x86_64 ;; esac; \
    target="$cpu-unknown-linux-musl"; \
    printf '[build]\ntarget = "%s"\n' "$target" > "$CARGO_HOME/config.toml"; \
    if [ "$cpu" != "$(uname -m)" ]; then \
      rustup target add "$target"; \
      printf '[target.%s]\nlinker = "rust-lld"\n' "$target" >> "$CARGO_HOME/config.toml"; \
    fi
# As dependências primeiro, com um programa vazio: mudar o nosso código não as recompila.
COPY apps/server-rust/Cargo.toml apps/server-rust/Cargo.lock ./
RUN mkdir src && touch src/lib.rs && echo 'fn main() {}' > src/main.rs && cargo build --release --locked
COPY apps/server-rust/src src
# O cargo só olha a data dos arquivos, e os nossos podem ser mais antigos que o programa vazio.
# A pasta de compilação não fica: só pesaria no cache.
RUN touch src/lib.rs src/main.rs && cargo build --release --locked && mv target/*/release/ladrilho-server / && rm -r target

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
# A imagem começa vazia: o binário é estático e não precisa de mais nada. Não há nem um shell para entrar nela.
FROM scratch AS api
ENV PORT=3001 WEB_DIST=/app/web WORDS_DIR=/app/words
COPY --from=server /ladrilho-server /usr/local/bin/
COPY apps/nest-server/words/*.txt /app/words/
# O usuário "nobody", pelo número: aqui não existe a lista de nomes.
USER 65534:65534
EXPOSE 3001
# O servidor só atende depois das migrações e da carga de palavras.
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --start-interval=2s --retries=3 \
  CMD ["ladrilho-server", "health"]
CMD ["ladrilho-server"]

FROM api
COPY --from=web /app/apps/web/dist /app/web
