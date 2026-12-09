# Ilustrações e Figuras — Diffusion (`img/`)

Esta pasta armazena ilustrações didáticas opcionais do curso (preferencialmente em `.webp` ou `.svg`), carregadas progressivamente pelo componente `<figure class="visual" data-src="...">` sem depender de servidor (`file://` compatível).

## Convenção de nomes

Organize as imagens em subpastas por assunto (`1A`, `1B`, `1C`, ...), usando nomes em *kebab-case*:

```text
img/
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

## Como usar no HTML

```html
<figure
  class="visual"
  data-src="img/1C/room-12-objects.webp"
  data-alt="Sala 12 com quadro branco, mesa da professora, computador, mesas, cadeiras, janela e porta"
  data-icon="🏫"
>
  <figcaption>Objetos da Sala 12: board, desk, computer, table, chair, picture, wall, door e window.</figcaption>
</figure>
```

- Quando o arquivo indicado em `data-src` existe, o `script.js` exibe a `<img>` com o texto alternativo de `data-alt` acima do `<figcaption>`.
- Quando o arquivo ainda não foi adicionado à pasta `img/`, o componente exibe automaticamente um placeholder limpo com o ícone de `data-icon` e a legenda.
