# Ilustrações e Figuras — Diffusion (`public/img/`)

Esta pasta armazena ilustrações didáticas opcionais do curso (preferencialmente em `.webp` ou `.svg`), servidas estaticamente pelo Vite a partir de `/img/...` e renderizadas pelo componente `VisualFigure` (`src/components/lesson/ContentRenderer.tsx`).

## Convenção de nomes

Organize as imagens em subpastas por assunto (`1A` a `6C`), usando nomes em *kebab-case*:

```text
public/img/
├── 1A/
│   └── sunrise-club-team.webp
├── 1B/
│   └── sunrise-club-map.webp
├── 1C/
│   └── room-12-objects.webp
├── 2A/
│   └── lost-and-found-desk.webp
├── 2B/
│   └── club-art-gallery.webp
├── 2C/
│   └── road-trip-signs.webp
├── 3A/
│   └── sunrise-habits.webp
├── 3B/
│   └── career-night.webp
├── 3C/
│   └── sunrise-cafe.webp
├── 4A/
│   └── family-photo-day.webp
├── 4B/
│   └── sunrise-bistro.webp
├── 4C/
│   └── healthy-club.webp
├── 5A/
│   └── talent-night.webp
├── 5B/
│   └── sunrise-apartments.webp
├── 5C/
│   └── harbor-bay-store.webp
├── 6A/
│   └── sunrise-book-club.webp
├── 6B/
│   └── sunrise-calendar.webp
└── 6C/
    └── sunrise-youth-orchestra.webp
```

## Exemplo no JSON da lição (`VisualNode`)

```json
{
  "type": "visual",
  "src": "/img/1C/room-12-objects.webp",
  "alt": "Sala 12 com quadro branco, mesa da professora, computador, mesas, cadeiras, janela e porta",
  "icon": "🏫",
  "caption": [
    { "type": "text", "text": "Objetos da Sala 12: board, desk, computer, table, chair, picture, wall, door e window." }
  ]
}
```

- Quando o arquivo indicado em `src` existe em `public/img/`, o componente `VisualFigure` exibe a `<img>` com o texto alternativo de `alt` acima da legenda (`figcaption`).
- Quando o arquivo ainda não foi adicionado à pasta `public/img/`, o `onError` do componente exibe automaticamente um placeholder limpo com ícone Lucide, texto descritivo e legenda.
