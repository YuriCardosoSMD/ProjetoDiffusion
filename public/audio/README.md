# Áudios Opcionais — Diffusion (`public/audio/`)

Esta pasta reserva espaço para gravações em `.mp3` opcionais usadas pelo componente `AudioButton` (`src/components/lesson/ContentRenderer.tsx`) e pelo gerenciador `src/services/audio.ts` nas atividades de *Listening* e *Speaking*.

Quando um `AudioNode` possui `audioSrc` (ex.: `/audio/...`):
1. O `audioManager` (`src/services/audio.ts`) tenta reproduzir primeiro o arquivo `.mp3` local servido a partir de `public/audio/` (respeitando o modo **🐢 Lento** com `playbackRate = 0.6`).
2. Se o arquivo `.mp3` ainda não existir em `public/audio/` (ou falhar ao carregar), o fallback de síntese de voz do navegador (*Web Speech API*) é acionado automaticamente usando o texto de `say`.
3. Se o navegador também não suportar síntese de voz e não houver `audioSrc`, o botão permanece desabilitado.

## Convenção de nomes

Organize as gravações em letras minúsculas e *kebab-case*:

```text
public/audio/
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
├── 1C/                         # Clipes opcionais do assunto 1C (ex.: grupos do alfabeto)
│   ├── alpha-group-ei.mp3
│   ├── alpha-group-i.mp3
│   ├── alpha-group-e.mp3
│   ├── alpha-group-ai.mp3
│   └── alpha-group-u.mp3
└── ...                         # Pastas opcionais 2A..6C
```

## Exemplo no JSON da lição (`AudioNode`)

```json
{
  "type": "audio",
  "label": "▶ Ouvir",
  "say": "E.",
  "audioSrc": "/audio/letters/e.mp3"
}
```

> **Compatibilidade com CSP:** todos os arquivos devem ser servidos da própria origem (`/audio/...`), pois a política `media-src 'self' blob:` em `vercel.json` bloqueia domínios externos.
