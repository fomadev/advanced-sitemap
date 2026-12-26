// Writes the npm package of one prebuilt addon into npm/<triple>/:
// package.json (with os / cpu / libc so npm installs only the matching
// one), the addon and the license. Run after `build.mjs --release`.
//
//   node scripts/platform-package.mjs <triple>
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const triple = process.argv[2];
const platform = JSON.parse(readFileSync(join(root, 'platforms.json'), 'utf8')).find(
  (p) => p.triple === triple,
);
if (!platform) throw new Error(`unknown triple ${triple}`);
const main = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const dir = join(root, 'npm', triple);
mkdirSync(dir, { recursive: true });
const file = `engine.${triple}.node`;
copyFileSync(join(root, file), join(dir, file));
copyFileSync(join(root, '..', '..', 'LICENSE'), join(dir, 'LICENSE'));
const manifest = {
  name: `${main.name}-${triple}`,
  version: main.version,
  description: `Prebuilt ${main.name} addon for ${triple}.`,
  license: main.license,
  author: main.author,
  repository: main.repository,
  main: file,
  files: [file, 'LICENSE'],
  os: [platform.os],
  cpu: [platform.cpu],
  ...(platform.libc ? { libc: [platform.libc] } : {}),
  engines: main.engines,
};
writeFileSync(join(dir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${join(dir, 'package.json')}`);
