# audio-translate

Prova de conceito de transcrição de áudio com o **Parakeet TDT 0.6B v3** da NVIDIA
rodando localmente, dentro do Docker. Nenhum byte de áudio sai da máquina.

- **API** — Bun + Elysia, com o modelo servido via ONNX Runtime (`sherpa-onnx`)
- **Interface** — Next.js + shadcn/ui + Tailwind
- **Tudo** sobe com um `docker compose up`

---

## Subir

```bash
./scripts/fetch-model.sh   # baixa o modelo (~400 MB compactado, 642 MB extraído)
docker compose up -d
```

- Interface: <http://localhost:3100>
- API: <http://localhost:3101>

As portas são configuráveis por `WEB_PORT` e `API_PORT`.

Na primeira subida a API leva alguns segundos carregando o encoder int8 —
o healthcheck cobre isso e a interface mostra "carregando modelo" até ficar pronta.

---

## O que dá para esperar de desempenho

Medições reais nesta máquina (M-series, container CPU, 4 threads, modelo int8):

| Entrada | Duração | Processamento | Velocidade |
| --- | --- | --- | --- |
| `en.wav` | 3,9 s | 0,16 s | **23,6× tempo real** |
| `es.wav` | 5,3 s | 0,46 s | 11,6× tempo real |
| MP3 multilíngue (2 fatias) | 5 min 48 s | 26,5 s | **13,2× tempo real** |

Ou seja: **uma hora de áudio sai em torno de 3 a 5 minutos.**

### Por que não é tão rápido quanto o app nativo

Um app de transcrição nativo do macOS roda o mesmo Parakeet convertido para
**MLX** ou **CoreML**, falando direto com a **GPU Metal e o Neural Engine** —
daí ele fazer 1 h de áudio em ~1 min.

Isso **não é replicável dentro do Docker no Mac**. O Docker Desktop roda uma VM
Linux sobre o `Hypervisor.framework`, que não expõe a GPU Metal para o convidado;
não existe passthrough. Dentro do container só há CPU, e é por isso que a stack
usa ONNX Runtime quantizado em vez de MLX.

O lado bom: essa é a arquitetura que sai do PoC. O mesmo container, num servidor
com GPU NVIDIA, acelera de verdade — basta trocar `ASR_PROVIDER=cuda`.

---

## API

### `POST /transcribe`

Multipart com o campo `file`. Responde só quando o áudio inteiro terminou.

```bash
curl -F "file=@audio.mp3" http://localhost:3101/transcribe
```

Aceita `?format=json` (padrão), `text`, `srt` ou `vtt`.

```jsonc
{
  "text": "…",
  "segments": [{ "id": 0, "start": 0, "end": 2.4, "text": "…", "words": [] }],
  "words": [{ "word": "Ask", "start": 0, "end": 0.24 }],
  "audio":  { "durationSeconds": 348.4, "codec": "mp3", "channels": 1, "sampleRate": 22050 },
  "timing": { "elapsedSeconds": 26.5, "realTimeFactor": 13.15, "chunks": 2 },
  "model":  "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8"
}
```

### `POST /transcribe/stream`

Mesma entrada, resposta em SSE. Cada fatia concluída chega como um evento, então
a interface mostra o texto surgindo em vez de esperar em silêncio.

```
event: meta    → duração total e as fronteiras reais das fatias
event: chunk   → índice, intervalo e o texto daquela fatia
event: done    → resultado completo com segmentos, palavras e métricas
event: error   → mensagem de falha
```

### `GET /health`

`200` quando o modelo está carregado, `503` durante o carregamento ou em falha.

---

## Como funciona por dentro

**Entrada.** `ffmpeg` normaliza qualquer container ou codec para PCM float32
mono 16 kHz — o único formato que o modelo aceita. Por isso mp3, m4a, ogg, flac,
opus e faixas de vídeo funcionam sem tratamento especial.

**Fatiamento.** Áudios acima de `ASR_CHUNK_SECONDS` (240 s) são divididos. O corte
não é em intervalo fixo: `silencedetect` procura o silêncio mais próximo do alvo e
corta ali, para não partir palavras ao meio. Sem silêncio na janela, cai para o
corte fixo. Os timestamps de cada fatia são realinhados ao áudio completo.

**Execução.** O binding nativo do sherpa-onnx é síncrono e bloqueante —
decodificar no thread principal congelaria a API inteira durante a transcrição.
Cada fatia vai para um **worker thread** com sua própria instância do
recognizer, e o áudio é transferido (não copiado) via `ArrayBuffer`.

**Saída.** O modelo devolve sub-tokens BPE (`"Ask"` chega como `[" A", "sk"]`).
Um token iniciado por espaço marca palavra nova; o campo `durations` do decoder TDT
dá o fim real de cada token. As palavras são agrupadas em segmentos quebrando em
pontuação final, pausa longa ou comprimento de legenda.

---

## Configuração

| Variável | Padrão | O que faz |
| --- | --- | --- |
| `WEB_PORT` | `3100` | Porta da interface |
| `API_PORT` | `3101` | Porta da API |
| `ASR_NUM_THREADS` | `4` | Threads do ONNX Runtime — principal alavanca de velocidade em CPU |
| `ASR_WORKERS` | `1` | Workers paralelos. Cada um carrega uma cópia do modelo (~700 MB de RAM) |
| `ASR_PROVIDER` | `cpu` | `cuda` num host com GPU NVIDIA |
| `ASR_CHUNK_SECONDS` | `240` | Tamanho alvo das fatias |
| `MAX_UPLOAD_BYTES` | `536870912` | Limite de upload (512 MB) |

---

## Build atrás de um proxy corporativo

**Numa rede normal, `docker compose up --build` funciona sozinho.** O resto desta
seção só interessa se o seu Docker estiver atrás de um proxy que inspeciona TLS.

Dois sintomas aparecem nesse cenário:

**TLS reassinado.** O proxy emite os próprios certificados. O sistema operacional
costuma confiar neles, os containers não — e o `bun install` falha com
`UNABLE_TO_VERIFY_LEAF_SIGNATURE`. Coloque o certificado da autoridade em
`certs/`: todo `.crt` ali é instalado como raiz confiável no início do build.
Ver `certs/README.md`.

**Downloads grandes recusados.** Alguns proxies respondem `502` em arquivos acima
de poucos MB, o que derruba pacotes como `next` (41 MB) e o binário nativo
`sherpa-onnx-linux-arm64` (38 MB).

O caso do sherpa-onnx é traiçoeiro: ele é uma *optional dependency*, então o
download falha em silêncio, o `bun install` termina com sucesso e a coisa só
quebra em runtime. Por isso os Dockerfiles verificam explicitamente que o binário
nativo chegou, em vez de confiar no código de saída do instalador.

A saída é resolver as dependências no host, onde a rede é direta, forçando os
binários de Linux:

```bash
cd api && npm install --os=linux --cpu=arm64 --libc=glibc
cd ../web && npm install --os=linux --cpu=arm64 --libc=glibc
```

Os builds usam esse `node_modules` quando ele está no contexto e caem no
`bun install` normal quando não está.

---

## Limitações conhecidas

- **Só transcrição.** O Parakeet TDT v3 transcreve nos 25 idiomas europeus que
  suporta, mas não traduz. Tradução exigiria um segundo modelo.
- **CPU dentro do Docker no Mac**, pelo motivo explicado acima.
- **Fatias sem sobreposição.** Uma palavra exatamente em cima de um corte pode se
  perder. O corte no silêncio reduz muito o risco, mas não o elimina.
- **`bun run build` do Next segfalha no teardown** (bug do Bun 1.3.14, não do
  projeto): o bundle sai completo e o processo morre depois com SIGTRAP. O
  Dockerfile valida o artefato gerado em vez do código de saída.
