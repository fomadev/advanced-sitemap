# Brand assets

The Advanced Sitemap mark is an "A" drawn as a sitemap tree: the ringed
node at the top is the index, and the three nodes at the base are the child
sitemaps it distributes to, the structure the engine writes.

| File | Use |
|---|---|
| `logo-mark.svg`, `logo-mark-512.png` | Icon alone (favicons, avatars, package registries) |
| `logo-wordmark.svg`, `logo-wordmark.png` | Icon and name, on light backgrounds |
| `logo-wordmark-dark.svg`, `logo-wordmark-dark.png` | Icon and name, on dark backgrounds |
| `social-preview.svg`, `social-preview.png` | Repository social preview (1280 x 640) |

## Colours

| Name | Value | Role |
|---|---|---|
| Night | `#1E293B` to `#0B1120` | Tile (diagonal gradient) |
| Ember | `#FDBA74` to `#EA580C` | Tree (vertical gradient); `#EA580C` for "sitemap" in the name |
| Ink | `#0F172A` | Name on light backgrounds |
| Slate | `#64748B` (light), `#94A3B8` (dark) | Tagline |

## Rules

- Keep the mark on its tile; do not recolour the tree or change its proportions.
- Integrations put their framework's badge after the mark, joined by a "+",
  and prefix the name (for example `next-advanced-sitemap`).
- Leave clear space around the mark of at least a quarter of its width.
- Below 24 px, use the mark without the name.
- The name is set in an extra-bold sans-serif (Inter, Segoe UI or Helvetica). The
  PNG files are the reference rendering.

Advanced Sitemap Cloud uses these files unchanged. Each integration (Next.js,
PHP and others) keeps its co-branded variant in its own repository.
