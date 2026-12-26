'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, rmSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const engine = require('..');

const urls = [
  { loc: 'https://example.com/', lastmod: '2026-12-01' },
  { loc: 'https://example.com/about' },
];

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'advanced-sitemap-node-'));
}

test('engineVersion matches the package', () => {
  assert.equal(engine.engineVersion(), require('../package.json').version);
});

test('generateInMemory returns the published files', async () => {
  const { report, files } = await engine.generateInMemory({ urls });
  assert.equal(report.status, 'published');
  assert.equal(report.stats.urlsWritten, 2);
  const sitemap = files.find((f) => f.name === 'sitemap.xml');
  assert.ok(sitemap, 'sitemap.xml');
  assert.match(sitemap.data.toString('utf8'), /<loc>https:\/\/example\.com\/about<\/loc>/);
});

test('an invalid record fails the run and is reported as a diagnostic', async () => {
  const { report, files } = await engine.generateInMemory({ urls: [...urls, { loc: 'not a url' }] });
  assert.equal(report.status, 'failed');
  assert.equal(report.stats.invalidRecords, 1);
  assert.ok(report.diagnostics.length > 0);
  assert.deepEqual(files, []);
});

test('generate writes into the output directory, apply updates it', async () => {
  const dir = tempDir();
  try {
    const settings = { output: { directory: 'public' }, partitioning: { strategy: 'stable-hash', partitions: 2 }, publicBaseUrl: 'https://example.com/', state: { directory: 'state' } };
    const config = { ...settings, urls };
    const report = await engine.generate(config, { baseDir: dir });
    assert.equal(report.status, 'published');
    const path = join(dir, 'public', 'sitemap.xml');
    assert.ok(existsSync(path));

    const applied = await engine.apply(
      settings,
      [
        { op: 'upsert', url: { loc: 'https://example.com/new' } },
        { op: 'delete', loc: 'https://example.com/about' },
      ],
      { baseDir: dir },
    );
    assert.equal(applied.status, 'published');
    assert.equal(applied.changes.added, 1);
    assert.equal(applied.changes.removed, 1);
    // Files no longer produced are kept and reported (STALE_ARTIFACT):
    // read only the ones this run published.
    const xml = applied.artifacts
      .filter((artifact) => artifact.name.endsWith('.xml'))
      .map((artifact) => readFileSync(join(dir, 'public', artifact.name), 'utf8'))
      .join('\n');
    assert.match(xml, /example\.com\/new/);
    assert.doesNotMatch(xml, /example\.com\/about/);

    const checked = await engine.doctor(settings, { baseDir: dir });
    assert.equal(checked.command, 'doctor');
    assert.notEqual(checked.status, 'error');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('validate writes nothing', async () => {
  const dir = tempDir();
  try {
    const report = await engine.validate({ urls, output: { directory: 'out' } }, { baseDir: dir });
    assert.equal(report.status, 'valid');
    assert.ok(!existsSync(join(dir, 'out', 'sitemap.xml')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('explain returns a plan', async () => {
  const plan = await engine.explain({ urls });
  assert.equal(typeof plan, 'object');
  assert.ok(plan !== null);
});

test('inspect reads a sitemap from memory', async () => {
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    '<url><loc>https://example.com/</loc></url></urlset>';
  const report = await engine.inspect(xml, { label: 'remote' });
  assert.equal(report.status, 'valid');
  assert.equal(report.files[0].path, 'remote');
  assert.equal(report.files[0].entries, 1);
});

test('diff compares two publications', async () => {
  const a = tempDir();
  const b = tempDir();
  try {
    await engine.generate({ urls }, { baseDir: a });
    await engine.generate({ urls: [urls[0]] }, { baseDir: b });
    const report = await engine.diff(join(a, 'sitemap.xml'), join(b, 'sitemap.xml'));
    assert.equal(report.status, 'different');
    assert.equal(report.changes.removed, 1);
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('engine errors reject with AdvancedSitemapError', async () => {
  await assert.rejects(engine.generate({ unknownField: true }), (error) => {
    assert.ok(error instanceof engine.AdvancedSitemapError);
    assert.equal(error.kind, 'config');
    return true;
  });
  await assert.rejects(engine.explain({ urls }, { executionMode: 'fast' }), engine.AdvancedSitemapError);
});
