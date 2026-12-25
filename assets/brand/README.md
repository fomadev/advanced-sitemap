# Brand assets

The Advanced Sitemap mark is a sitemap tree: one index distributing to its
child sitemaps, the structure the engine writes. The highlighted child is
the file being produced.

| File | Use |
|---|---|
| `logo-mark.svg`, `logo-mark-512.png` | Icon alone (favicons, avatars, package registries) |
| `logo-wordmark.svg`, `logo-wordmark.png` | Icon and name, on light backgrounds |
| `logo-wordmark-dark.svg`, `logo-wordmark-dark.png` | Icon and name, on dark backgrounds |
| `social-preview.svg`, `social-preview.png` | Repository social preview (1280 x 640) |

## Colours

| Name | Value | Role |
|---|---|---|
| Ink | `#14213D` | Tile, text on light backgrounds |
| Cream | `#F4F1EA` | Tree, text on dark backgrounds |
| Signal | `#E4572E` | Highlighted child, accents |

## Rules

- Keep the mark on its tile; do not recolour the tree or change its proportions.
- Leave clear space around the mark of at least a quarter of its width.
- Below 24 px, use the mark without the name.
- The name is set in a bold sans-serif (Segoe UI, Inter or Helvetica). The
  PNG files are the reference rendering.

The integrations (Next.js, PHP and others) and Advanced Sitemap Cloud use
these files unchanged.
