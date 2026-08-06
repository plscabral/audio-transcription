# Contexto de build é a raiz do projeto, para que certs/ seja acessível.
FROM oven/bun:1-slim

# ffmpeg/ffprobe fazem toda a normalização de entrada: qualquer container ou
# codec vira PCM float32 mono 16 kHz, que é o único formato que o modelo aceita.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# CAs extras (ver certs/README.md). A pasta pode estar vazia — o build segue.
COPY certs/ /usr/local/share/ca-certificates/
RUN update-ca-certificates
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt

WORKDIR /app

COPY api/ ./

# Se api/node_modules veio no contexto, usamos como está — ver README, seção
# "Rede atrás de proxy". Caso contrário, resolvemos aqui dentro.
#
# O binário nativo (sherpa-onnx-linux-<arch>) é uma dependência opcional: se o
# download falhar, o bun install termina com sucesso e só quebra em runtime.
# Por isso verificamos explicitamente que ele chegou.
RUN if [ -d node_modules ]; then \
      echo "→ usando dependências pré-instaladas do contexto"; \
    else \
      bun install; \
    fi \
    && ls -d node_modules/sherpa-onnx-linux-* >/dev/null 2>&1 \
    || (echo 'ERRO: o binário nativo do sherpa-onnx não foi instalado' && exit 1)

# O addon nativo do sherpa-onnx carrega a lib compartilhada do pacote da
# arquitetura correspondente; listamos as duas para a mesma imagem servir
# arm64 e x64 (o loader ignora caminhos inexistentes).
ENV LD_LIBRARY_PATH=/app/node_modules/sherpa-onnx-linux-arm64:/app/node_modules/sherpa-onnx-linux-x64
ENV MODEL_DIR=/models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8
ENV PORT=3001
ENV NODE_ENV=production

EXPOSE 3001
CMD ["bun", "src/index.ts"]
