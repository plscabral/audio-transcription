#!/usr/bin/env bash
# Baixa o Parakeet TDT 0.6B v3 (quantizado int8, formato sherpa-onnx).
# ~640 MB descompactado. Idempotente: sai cedo se o modelo já existe.
set -euo pipefail

MODEL="sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8"
URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${MODEL}.tar.bz2"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/models"

if [ -f "${DIR}/${MODEL}/encoder.int8.onnx" ]; then
  echo "✓ Modelo já presente em ${DIR}/${MODEL}"
  exit 0
fi

mkdir -p "$DIR"
echo "→ Baixando ${MODEL} (~400 MB compactado)…"
curl -fL --retry 3 --progress-bar -o "${DIR}/${MODEL}.tar.bz2" "$URL"

echo "→ Extraindo…"
tar xjf "${DIR}/${MODEL}.tar.bz2" -C "$DIR"
rm -f "${DIR}/${MODEL}.tar.bz2"

echo "✓ Modelo pronto em ${DIR}/${MODEL}"
