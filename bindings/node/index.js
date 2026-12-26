'use strict';

// Node.js binding of the Advanced Sitemap engine. Every function returns a
// Promise of the engine's versioned JSON documents (the same as the CLI's
// `--format json`). See index.d.ts and README.md.

const { join } = require('node:path');
const { existsSync } = require('node:fs');
const { hostTriple } = require('./triple.js');

let native = null;

function load() {
  if (native) return native;
  const triple = hostTriple();
  const local = join(__dirname, `engine.${triple}.node`);
  try {
    native = existsSync(local) ? require(local) : require(`@advanced-sitemap/engine-${triple}`);
  } catch (cause) {
    throw new Error(
      `@advanced-sitemap/engine: no prebuilt engine for ${triple}. ` +
        'Supported: linux-x64-gnu, linux-x64-musl, linux-arm64-gnu, darwin-arm64, darwin-x64, ' +
        'win32-x64-msvc, win32-arm64-msvc. If your platform is listed, reinstall without ' +
        '--no-optional (or --omit=optional).',
      { cause },
    );
  }
  return native;
}

/** An error that stopped the engine (diagnostics are reported, not thrown). */
class AdvancedSitemapError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'AdvancedSitemapError';
    /** `config`, `io`, `input`, `limit`, `conflict`, `state`... */
    this.kind = kind;
  }
}

function rethrow(error) {
  let parsed = null;
  try {
    parsed = JSON.parse(error.message);
  } catch {
    // Not an engine error.
  }
  if (parsed && typeof parsed.kind === 'string') {
    throw new AdvancedSitemapError(parsed.kind, parsed.message);
  }
  throw error;
}

async function call(fn, ...args) {
  try {
    return await fn(...args);
  } catch (error) {
    return rethrow(error);
  }
}

function configJson(config) {
  if (typeof config === 'string') return config;
  if (!config || typeof config !== 'object') {
    throw new TypeError('config must be an object or a JSON string');
  }
  return JSON.stringify({ schemaVersion: '1.1', ...config });
}

function feedJsonl(changes) {
  if (typeof changes === 'string') return changes;
  if (!Array.isArray(changes)) throw new TypeError('changes must be an array or a JSON Lines string');
  return changes.map((change) => JSON.stringify(change)).join('\n');
}

function runOptions(options = {}) {
  const { baseDir, outDir, executionMode, manifest, expectState, dryRun } = options;
  return { baseDir, outDir, executionMode, manifest, expectState, dryRun };
}

function inspectSettings(options = {}) {
  const { site, referenceTime, strict, dedupe, maxBytes, maxListed } = options;
  return { site, referenceTime, strict, dedupe, maxBytes, maxListed };
}

const parse = (json) => JSON.parse(json);

function engineVersion() {
  return load().engineVersion();
}

async function generate(config, options) {
  return parse(await call(load().generate, configJson(config), runOptions(options)));
}

async function validate(config, options) {
  return parse(await call(load().validate, configJson(config), runOptions(options)));
}

async function generateInMemory(config, options) {
  const result = await call(load().generateInMemory, configJson(config), runOptions(options));
  return { report: parse(result.report), files: result.files };
}

async function apply(config, changes, options) {
  return parse(await call(load().apply, configJson(config), feedJsonl(changes), runOptions(options)));
}

async function explain(config, options = {}) {
  const feed = options.changes === undefined ? undefined : feedJsonl(options.changes);
  return parse(await call(load().explainRun, configJson(config), feed, runOptions(options)));
}

async function doctor(config, options) {
  return parse(await call(load().doctor, configJson(config), runOptions(options)));
}

async function inspect(data, options = {}) {
  const buffer = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
  return parse(await call(load().inspect, buffer, options.label, inspectSettings(options)));
}

async function inspectFiles(paths, options) {
  const list = Array.isArray(paths) ? paths : [paths];
  return parse(await call(load().inspectFiles, list, inspectSettings(options)));
}

async function diff(oldPath, newPath, options) {
  return parse(await call(load().diff, oldPath, newPath, inspectSettings(options)));
}

module.exports = {
  AdvancedSitemapError,
  engineVersion,
  generate,
  validate,
  generateInMemory,
  apply,
  explain,
  doctor,
  inspect,
  inspectFiles,
  diff,
};
