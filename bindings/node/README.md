<p align="center">
  <img src="https://raw.githubusercontent.com/fomadev/advanced-sitemap/main/assets/brand/logo-wordmark.svg" alt="Advanced Sitemap" width="320">
</p>

# @advanced-sitemap/engine

Node.js binding (N-API) of the [Advanced Sitemap](https://github.com/fomadev/advanced-sitemap)
engine. The engine itself, written in Rust, runs in your process. There is no
child process and no network call.

It is a low-level package. Framework SDKs build on it, for example
`next-advanced-sitemap` for Next.js.

## Install

```sh
npm install @advanced-sitemap/engine
```

npm installs the prebuilt addon that matches your platform, chosen by `os`,
`cpu` and `libc`:

| Platform | Package suffix |
|---|---|
| Linux x64 (glibc 2.35+) | `linux-x64-gnu` |
| Linux x64 (musl, Alpine) | `linux-x64-musl` |
| Linux ARM64 (glibc 2.35+) | `linux-arm64-gnu` |
| macOS ARM64 | `darwin-arm64` |
| macOS x64 | `darwin-x64` |
| Windows x64 | `win32-x64-msvc` |
| Windows ARM64 | `win32-arm64-msvc` |

You need Node.js 20 or later (tested on 20, 22 and 24). Native addons do not load in edge runtimes
or in browsers. In those, generate at build time or in a Node.js route.

## Use

```js
const { generateInMemory, generate, inspect } = require('@advanced-sitemap/engine');

// In memory: for a route that answers /sitemap.xml itself.
const { report, files } = await generateInMemory({
  urls: [
    { loc: 'https://example.com/', lastmod: '2026-12-01' },
    { loc: 'https://example.com/about' },
  ],
});
if (report.status !== 'published') console.error(report.diagnostics);
const sitemap = files.find((f) => f.name === 'sitemap.xml').data; // Buffer

// On disk: staged publication under a lock, index and partitions when needed.
await generate({
  site: 'https://example.com',
  publicBaseUrl: 'https://example.com/',
  source: { path: 'urls.jsonl' },
  output: { directory: 'public' },
});

// Check a sitemap from anywhere (XML text, or XML or gzip bytes).
const result = await inspect(await (await fetch('https://example.com/sitemap.xml')).arrayBuffer());
```

| Function | What it does |
|---|---|
| `generate(config, options?)` | Generates and publishes into the output directory |
| `validate(config, options?)` | Validates the configuration and the input, and writes nothing |
| `generateInMemory(config, options?)` | Returns the files instead of writing them |
| `apply(config, changes, options?)` | Applies a change feed (`upsert` and `delete`) to a publication |
| `explain(config, options?)` | Returns the plan, cost and state token of a run, and writes nothing |
| `doctor(config, options?)` | Checks the output directory, locks, staging and snapshot |
| `inspect(data, options?)` | Inspects a sitemap held in memory |
| `inspectFiles(paths, options?)` | Inspects sitemap files on disk |
| `diff(old, new, options?)` | Compares two publications (a file or a directory on each side) |
| `engineVersion()` | Version of the engine in the addon |

`config` is the engine's configuration document. You can pass it as an
object or as a JSON string. The results are the same versioned JSON
documents that the CLI prints with `--format json`. The JSON Schemas are in
[`schemas/`](https://github.com/fomadev/advanced-sitemap/tree/main/schemas),
and `index.d.ts` gives their TypeScript types.

Problems with the data come back as diagnostics in the report and are never
thrown. An error that stops the engine, such as an invalid configuration,
an I/O failure or a held lock, rejects the promise with an
`AdvancedSitemapError` whose `kind` names the cause.

## Build from source

Building from source needs the Rust toolchain pinned by the repository.

```sh
cd bindings/node
node scripts/build.mjs          # debug build, next to index.js
npm test
```

## License

[Fordima Public License v1.0](https://github.com/fomadev/advanced-sitemap/blob/main/LICENSE),
the license of the engine. The framework SDKs built on this package are
under the MIT license.
