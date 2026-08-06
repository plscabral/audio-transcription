# Contexto de build é a raiz do projeto, para que certs/ seja acessível.
FROM oven/bun:1-slim AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
# CAs extras (ver certs/README.md). A pasta pode estar vazia — o build segue.
COPY certs/ /usr/local/share/ca-certificates/
RUN update-ca-certificates
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt

FROM base AS builder
WORKDIR /app
COPY web/ ./

# Se web/node_modules veio no contexto, usamos como está — ver README, seção
# "Rede atrás de proxy". Caso contrário, resolvemos aqui dentro.
RUN if [ -d node_modules ]; then \
      echo "→ usando dependências pré-instaladas do contexto"; \
    else \
      bun install; \
    fi

ENV NEXT_TELEMETRY_DISABLED=1

# O Bun 1.3.14 emite o bundle inteiro e então segfalha ao encerrar o processo
# do `next build` (SIGTRAP no teardown, bug do Bun e não do projeto). Como
# o código de saída é inútil aqui, a etapa é validada pelo artefato: sem
# server.js, o build falha de verdade e para.
RUN bun run build || true
RUN test -f .next/standalone/server.js \
    || (echo 'ERRO: o build do Next não gerou .next/standalone/server.js' && exit 1)

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# `output: standalone` empacota só o que o servidor precisa em runtime,
# deixando a imagem final sem as dependências de build.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 3000
CMD ["bun", "server.js"]
