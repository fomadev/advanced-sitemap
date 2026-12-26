# État de préparation à la release

État au 2026-11-22, après le lot F. Ce document applique les conditions de
sortie du [plan de release](release-plan.md) et dit ce qui reste à
décider. Aucune version n'est publiée.

## 1. Verdict

**Version 1.0.0 prête, non publiée.** Au 2026-12-26 : versions portées à
1.0.0, noms de crates et métadonnées crates.io fixés, binding Node.js
construit et testé sur sept plateformes, workflow de release sur tag
(section 5). Le code, les tests, la CI et les artefacts sont prêts ; la
licence est décidée (R19), les notices des dépendances sont jointes aux
archives (R27) et les ADR-0010 à 0013 sont acceptés (R18). Reste votre
autorisation de publier (section 3).

## 2. Conditions de sortie

| Condition | État | Preuve |
|---|---|---|
| Aucun P0 ni P1 technique ouvert | Oui | [Registre des risques](risk-register.md) : R1, R5, R10, R17, R25 corrigés ; R18 et R19 décidés |
| Tests et CI verts sur les plateformes annoncées | Oui | 5 plateformes (Linux et Windows x86_64 et ARM64, macOS ARM64), MSRV 1.89, lint, conformance, supply-chain, fuzzing stable, déterminisme |
| Même sortie sur toutes les plateformes | Oui | Job `determinism` : empreintes identiques après `generate` et `apply` |
| Conformité XML par des outils indépendants | Oui | XSD sitemaps.org et Google (xmllint), vérificateur Python |
| Reprise après interruption | Oui | Injection de pannes (lot A), arrêts brutaux du processus (lot F), staging nettoyé, snapshot périmé détecté |
| Fuzzing exécuté, corpus conservé | Oui | Lot D : fuzzing stable à chaque PR, `cargo fuzz` hebdomadaire, corpus dans `fuzz/corpus` |
| Performance mesurée sur les volumes annoncés | Oui jusqu'à 10 M d'URL | [performance-report.md](performance-report.md) ; 50 M non mesuré, non annoncé |
| Documentation cohérente avec le code | Oui | Rapports de ce dossier, `docs/cli`, `docs/protocol`, `cargo doc` sans avertissement |
| Formats versionnés, politique de compatibilité écrite | Oui | [semver-policy.md](semver-policy.md) |
| Aucun secret dans les artefacts | Oui | [security-report.md](security-report.md), section 7 |
| Aucun défaut connu de corruption | Oui | Aucun fichier publié tronqué dans aucun test ; l'ensemble mixte (R2) est documenté, détecté par `doctor` et réparé à l'exécution suivante |
| Licence finalisée | Oui | R19 décidé : FPL v1.0, titulaire Fordima Inc. |
| Notices des dépendances dans les binaires | Oui | R27 : `THIRD-PARTY-NOTICES.txt` dans chaque archive, vérifié à chaque PR |
| Formats approuvés | Oui | R18 : ADR-0010 à 0013 acceptés le 2026-11-22 |

## 3. Décisions qui bloquent une distribution

| Décision | Pourquoi elle bloque |
|---|---|
| Autorisation de publier, et où (GitHub Releases, crates.io) | Rien n'est publié sans votre accord explicite ; pour crates.io il faut aussi des métadonnées et des noms de crates disponibles |

Décisions utiles mais non bloquantes pour une 0.1 : publication atomique
d'ensemble (R2), politique de montée de MSRV, signature des artefacts,
licence des contributions externes (R26, avant la première Pull Request
externe).

## 4. Version candidate

Le workflow `Release candidate` (`.github/workflows/release-candidate.yml`)
se lance à la main (`workflow_dispatch`) et sur une PR qui le modifie. Il :

1. construit la CLI pour 7 cibles : Linux x86_64 (glibc, musl), Linux
   ARM64, Windows x86_64 et ARM64, macOS ARM64 et x86_64 ;
2. vérifie chaque binaire exécutable sur son runner (6 sur 7 ; macOS
   x86_64 est compilé de façon croisée) : `--version`, puis `generate` sur
   les 6 fixtures de conformité, comparées octet par octet ;
3. produit des archives `advanced-sitemap-<version>-<commit>-<cible>`
   (`.tar.gz`, `.zip` pour Windows) avec le binaire, `LICENSE`,
   `THIRD-PARTY-NOTICES.txt`, le README, le CHANGELOG et `BUILDINFO.txt`,
   et `SHA256SUMS` ;
4. les garde 14 jours comme artefacts du workflow. Il ne crée ni tag, ni
   release, ni paquet.

Le numéro est `1.0.0`. Le commit figure dans le nom de l'archive et dans
`BUILDINFO.txt`.

## 5. Publier, une fois autorisé (non fait)

Le workflow `release.yml` démarre quand un tag `vX.Y.Z` est poussé. Il
vérifie que le tag, la version des crates, celle du paquet npm et le
CHANGELOG concordent. Il reconstruit tout avec `Release candidate` et
`Node binding`. Puis trois jobs publient, chacun dans l'environnement
GitHub `release` :

1. release GitHub en brouillon : archives de la CLI, tarballs npm et un
   `SHA256SUMS` commun ;
2. npm : les sept paquets de plateforme, puis `@advanced-sitemap/engine`,
   avec provenance ;
3. crates.io : `cargo publish --workspace`, dans l'ordre des dépendances.
   Le job refuse de partir tant qu'un manifeste contient `publish = false`.

Avant le premier tag, le propriétaire du dépôt doit :

- créer l'environnement `release` avec des relecteurs obligatoires, pour
  qu'aucun de ces jobs ne parte sans approbation ;
- y ranger les secrets `NPM_TOKEN` et `CARGO_REGISTRY_TOKEN` ;
- posséder le scope npm `@advanced-sitemap` ;
- retirer `publish = false` des manifestes, s'il publie sur crates.io.

Le job `semver` de la CI compare l'API publique des crates de bibliothèque
au dernier tag de release (`cargo semver-checks`). Il ne compare rien tant
qu'aucun tag n'existe.

## 6. Retour arrière

Les formats persistants sont versionnés. Revenir à une version antérieure
coûte au pire une génération complète : un snapshot d'un format inconnu
est ignoré, puis remplacé.
