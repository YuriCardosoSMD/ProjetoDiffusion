# Áudios Opcionais — Diffusion (`audio/`)

Esta pasta reserva espaço para gravações em `.mp3` opcionais usadas pelos botões de escuta (`.listen-btn`) nas atividades de *Listening* e *Speaking*.

Quando um botão `.listen-btn` possui `data-audio="audio/..."`:
1. O portal tenta reproduzir primeiro o arquivo `.mp3` local indicado em `data-audio` (respeitando o modo **🐢 Lento** com `playbackRate = 0.6`).
2. Se o arquivo `.mp3` ainda não existir na pasta `audio/` (ou falhar ao carregar), o `script.js` aciona automaticamente o fallback de síntese de voz do navegador (*Web Speech API*) usando o texto de `data-say`.
3. Se o navegador também não suportar síntese de voz, é exibido o aviso `.tts-note` orientando o aluno a praticar o áudio com o professor em aula.

## Convenção de nomes

Organize as gravações em letras minúsculas e *kebab-case*:

```text
audio/
├── README.md
├── letters/                    # Letras isoladas do alfabeto (inglês americano, Z = zee)
│   ├── a.mp3
│   ├── b.mp3
│   ├── ...
│   ├── e.mp3
│   ├── g.mp3
│   ├── h.mp3
│   ├── i.mp3
│   ├── j.mp3
│   ├── k.mp3
│   ├── o.mp3
│   ├── q.mp3
│   ├── r.mp3
│   ├── s.mp3
│   ├── v.mp3
│   ├── w.mp3
│   ├── x.mp3
│   ├── y.mp3
│   └── z.mp3
├── 1A/                         # Clipes opcionais do assunto 1A
├── 1B/                         # Clipes opcionais do assunto 1B
└── 1C/                         # Clipes opcionais do assunto 1C (ex.: grupos do alfabeto)
    ├── alpha-group-ei.mp3
    ├── alpha-group-i.mp3
    ├── alpha-group-e.mp3
    ├── alpha-group-ai.mp3
    └── alpha-group-u.mp3
```

## Como usar no HTML

```html
<!-- Letra isolada (ex.: 1C.9 e 1C.10 Parte B) -->
<button type="button" class="listen-btn" data-audio="audio/letters/e.mp3" data-say="E.">▶ Ouvir</button>
```

> **Compatibilidade com CSP:** todos os arquivos devem ser servidos da própria origem (`audio/...`), pois a política `media-src 'self' blob:` bloqueia domínios externos.
