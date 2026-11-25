# Áudios Gravados Opcionais — Diffusion (`audio/`)

Esta pasta reserva o espaço para gravações humanas opcionais em formato `.mp3` (ou `.ogg`), mantendo compatibilidade total com abertura local via `file://` e fallback automático para leitura de voz sintética (`speechSynthesis` em `en-US`).

## Convenção de nomes

Organize os arquivos em subpastas por assunto (`1A`, `1B`, `1C`, ...), usando o identificador da atividade seguido da parte ou clipe:

```text
audio/
├── 1A/
│   ├── 1A-1-brochure.mp3
│   ├── 1A-6-roleplay.mp3
│   └── 1A-8-msg1.mp3
├── 1B/
│   ├── 1B-1-profiles.mp3
│   ├── 1B-8-dlg1.mp3
│   └── 1B-9-clip3.mp3
└── 1C/
    ├── 1C-1-form.mp3
    ├── 1C-8-part1.mp3
    ├── 1C-8-part2.mp3
    └── 1C-8-part3.mp3
```

## Como associar a um botão `.listen-btn`

Adicione o atributo `data-audio` mantendo sempre `data-say` como reserva:

```html
<button
  type="button"
  class="listen-btn"
  data-audio="audio/1C/1C-8-part1.mp3"
  data-say="Hello! Welcome to the English Corner..."
>▶ Ouvir Parte 1</button>
```

Se o arquivo em `data-audio` não existir ou falhar ao carregar, o motor em `script.js` aciona automaticamente o TTS com o texto de `data-say`, respeitando o controle global **🐢 Lento** e **■ Parar**.
