# Distribution par écosystème (recommandation)

Le binding Node.js est implémenté dans [`bindings/node`](../../bindings/node/README.md)
(paquet `@advanced-sitemap/engine`, N-API via napi-rs). Les autres voies
passent par la CLI. Le contrat commun à toutes les voies est le protocole
JSON v1 et les fixtures `fixtures/conformance`.

## Binding Node.js

- Surface : `generate`, `validate`, `generateInMemory`, `apply`, `explain`,
  `doctor`, `inspect`, `inspectFiles`, `diff`, `engineVersion`. Toutes les
  fonctions (sauf `engineVersion`) sont asynchrones et s'exécutent hors du
  thread principal de Node.
- Les rapports sont les mêmes documents JSON versionnés que la CLI en
  `--format json`. Les erreurs qui arrêtent le moteur rejettent la promesse
  avec un `AdvancedSitemapError` (`kind` : `config`, `io`, `input`,
  `limit`, `conflict`...). Les problèmes de données restent des diagnostics.
- Le crate `bindings/node` est hors du workspace : napi-rs génère du code
  `unsafe`, interdit dans le workspace (`unsafe_code = "forbid"`). Le code
  écrit à la main n'en contient pas.
- Distribution : un paquet principal et un paquet précompilé par plateforme
  (`@advanced-sitemap/engine-<triple>`, champs `os`, `cpu`, `libc`) en
  dépendances optionnelles. Sept cibles : Linux x64 glibc et musl, Linux
  ARM64, macOS ARM64 et x64, Windows x64 et ARM64. Le workflow
  `node-binding.yml` les construit, les teste (Node 18, 20 et 22) et les
  empaquette ; rien n'est publié.
- Le runtime Edge et les navigateurs ne chargent pas d'addon natif.

| Écosystème | Voie recommandée en premier | Alternative | Raisons |
|---|---|---|---|
| Next.js, Nuxt, Express, NestJS | Binding N-API (napi-rs), binaires précompilés par plateforme en paquets npm optionnels | CLI | Pas de processus externe, flux en mémoire. **Le runtime Edge ne charge pas d'addon natif** : étudier une cible WASM ou garder la CLI au build |
| Vue / Vite (sites statiques) | CLI appelée par un plugin de build | Binding Node | La génération a lieu au build, le coût d'un processus est négligeable |
| Django, Flask | Binding PyO3 (maturin, wheels abi3) | CLI | Installation `pip` sans compilateur grâce aux wheels |
| Laravel, PHP | CLI (binaire fourni par un package Composer) | Extension FFI PHP ou service HTTP | FFI exige `ffi.enable`, souvent désactivé en hébergement mutualisé ; la CLI marche partout |
| Spring, Java | CLI | JNI, service HTTP | JNI coûte cher en maintenance ; à justifier par la demande |
| Go | CLI | cgo vers une ABI C (`sitemap-ffi`) | cgo complique la compilation croisée |
| ASP.NET, .NET | CLI | P/Invoke vers une ABI C | P/Invoke est simple une fois l'ABI C stable |
| Rust | Crate `advanced-sitemap` | — | Natif |

## Comparaison des modes

| Critère | Crate Rust | Binding natif | CLI | Service HTTP |
|---|---|---|---|---|
| Performance | Maximale | Élevée (sérialisation aux frontières) | Élevée, avec un coût de démarrage et d'E/S | Réseau + sérialisation |
| Installation | `cargo` | Binaires précompilés par OS et architecture | Un binaire | Déploiement d'un service |
| Portabilité | Toutes cibles Rust | Limitée aux binaires publiés | Limitée aux binaires publiés | Indépendante du client |
| Maintenance | Faible | Élevée (une chaîne de build par écosystème) | Faible | Moyenne (exploitation) |
| Erreurs | Types Rust | Exceptions natives mappées depuis les diagnostics | Codes de sortie + rapport JSON | Codes HTTP + rapport JSON |
| Sécurité | Celle de l'application | Celle de l'application | Le processus hérite des droits de l'utilisateur | Auth, limites, SSRF, isolation à prévoir |

## Ordre proposé

1. **Node.js** : fait (voir plus haut).
2. **Python (phase 7)** : même surface, mêmes fixtures.
3. **ABI C (`sitemap-ffi`)** seulement si Go, .NET ou PHP-FFI le justifient,
   avec une interface minimale (`generate_json(const char*) -> char*`).
