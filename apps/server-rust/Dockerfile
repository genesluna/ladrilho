# syntax=docker/dockerfile:1
# Só o servidor em Rust, para rodar ao lado do atual: docker compose -f apps/server-rust/compose.yaml up --build
# A versão é a do rust-toolchain.toml.
FROM rust:1.100.1-alpine AS tools
RUN apk add --no-cache musl-dev && rustup component add clippy rustfmt

FROM tools AS build
WORKDIR /app/apps/server-rust
COPY apps/server-rust .
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/target \
    cargo build --release --locked --target-dir /target && cp /target/release/ladrilho-server /

# O binário não depende de nada instalado: não há Node, node_modules nem tini aqui.
FROM alpine:3
ENV PORT=3001 WEB_DIST=/app/apps/web/dist WORDS_DIR=/app/apps/server/words
COPY --from=build /ladrilho-server /usr/local/bin/
COPY apps/server/words/*.txt /app/apps/server/words/
USER nobody
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --start-interval=2s --retries=3 \
  CMD wget -qO /dev/null "http://127.0.0.1:$PORT/health"
CMD ["ladrilho-server"]
