// Builds the addon with cargo and copies it next to index.js as
// `engine.<triple>.node`, the name the loader looks for first.
//
//   node scripts/build.mjs [--release] [--target <rust-target>]
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { copyFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const release = args.includes('--release');
const at = args.indexOf('--target');
const target = at >= 0 ? args[at + 1] : undefined;

const platforms = JSON.parse(readFileSync(join(root, 'platforms.json'), 'utf8'));
const host = createRequire(import.meta.url)('../triple.js').hostTriple();
const platform = target
  ? platforms.find((p) => p.rust === target)
  : platforms.find((p) => p.triple === host);
if (!platform) throw new Error(`unsupported target ${target ?? host}`);

const cargo = ['build', '--locked', ...(release ? ['--release'] : [])];
if (target) cargo.push('--target', target);
execFileSync('cargo', cargo, { cwd: root, stdio: 'inherit' });

const lib = {
  win32: 'advanced_sitemap_node.dll',
  darwin: 'libadvanced_sitemap_node.dylib',
  linux: 'libadvanced_sitemap_node.so',
}[platform.os];
const dir = join(root, 'target', ...(target ? [target] : []), release ? 'release' : 'debug');
const out = join(root, `engine.${platform.triple}.node`);
copyFileSync(join(dir, lib), out);
console.log(`built ${out}`);
