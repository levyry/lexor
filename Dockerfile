# Build Rust backend targeting WASM
FROM rust:1-slim AS backend-builder
WORKDIR /lexor

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && rustup target add wasm32-unknown-unknown \
    && curl -sSf https://drager.github.io/wasm-pack/installer/init.sh | sh

COPY Cargo.toml Cargo.lock ./
COPY backend ./backend
COPY frontend/lexor-api ./frontend/lexor-api

RUN wasm-pack build --release --target web \
      --out-dir /lexor/frontend/combinator-explorer/src/wasm \
      frontend/lexor-api

# Build frontend
FROM node:26-alpine AS frontend-builder
WORKDIR /web

COPY frontend/combinator-explorer/package*.json ./
RUN npm ci

COPY frontend/combinator-explorer ./
COPY --from=backend-builder /lexor/frontend/combinator-explorer/src/wasm \
     ./src/wasm

RUN npm run build

# Serve static bundle
FROM caddy:2-alpine AS runtime
COPY --from=frontend-builder /web/dist /serve

RUN printf '{\n    auto_https off\n    admin off\n}\n\n:5173 {\n    root * /serve\n    encode zstd gzip\n    try_files {path} /index.html\n    file_server\n}\n' > /etc/caddy/Caddyfile

USER 10001:10001
EXPOSE 5173

CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
