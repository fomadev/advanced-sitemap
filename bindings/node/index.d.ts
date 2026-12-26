/// <reference types="node" />
// Types of @advanced-sitemap/engine. The documents follow the engine's JSON
// Schemas (schemas/*.v1.schema.json in the engine repository); fields added
// in a minor version are optional here.

export type ChangeFreq = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
export type Severity = 'error' | 'warning' | 'recommendation' | 'info';
export type ExecutionMode = 'full' | 'skip-unchanged' | 'auto';

/** One URL, as accepted by the engine (url-record.v1). */
export interface UrlRecord {
  loc?: string;
  /** Alias of `loc`. */
  url?: string;
  /** W3C Datetime. */
  lastmod?: string;
  changefreq?: ChangeFreq;
  /** 0.0 to 1.0. */
  priority?: number;
  alternates?: { hreflang: string; href: string }[];
  images?: { loc: string }[];
  videos?: Record<string, unknown>[];
  news?: { publication: { name: string; language: string }; publicationDate: string; title: string };
}

export interface RobotsGroup {
  userAgents: string[];
  allow?: string[];
  disallow?: string[];
}

/** Configuration document (config.v1). Every section is optional. */
export interface EngineConfig {
  /** Default `"1.1"`. */
  schemaVersion?: '1.0' | '1.1';
  /** Expected site (scheme, host, port). Enables `HOST_MISMATCH`. */
  site?: string;
  /** Public URL of the directory where the files are served. Required for an index. */
  publicBaseUrl?: string;
  /** W3C Datetime used by time-dependent rules. Never read from the clock. */
  referenceTime?: string;
  validation?: {
    mode?: 'standard' | 'strict';
    onInvalid?: 'fail' | 'skip';
    dedupe?: boolean;
    maxDiagnostics?: number;
    hreflangReciprocity?: boolean;
  };
  partitioning?: {
    strategy?: 'sequential' | 'stable-hash' | 'consistent-hash';
    partitions?: number;
    maxUrls?: number;
    maxBytes?: number;
  };
  output?: {
    directory?: string;
    fileStem?: string;
    index?: 'auto' | 'always' | 'never';
    manifest?: boolean;
    extensions?: string[];
    publish?: 'all' | 'changed' | 'auto';
  };
  /** Input file, relative to `baseDir`. Exclusive with `urls`. */
  source?: { path: string; format?: 'json' | 'jsonl'; maxLineBytes?: number };
  /** Inline records. A bad record becomes a diagnostic. */
  urls?: UrlRecord[];
  robots?: { groups?: RobotsGroup[]; sitemaps?: string[] };
  /** URL-level snapshot, needed by `apply` and change reports. */
  state?: { directory: string; maxListed?: number; maxFeedOperations?: number };
}

export type ChangeRecord = { op: 'upsert'; url: UrlRecord } | { op: 'delete'; loc: string };

export interface Diagnostic {
  code: string;
  severity: Severity;
  message: string;
  location: { record?: number; line?: number; field?: string; artifact?: string };
  value?: string;
  suggestion?: string;
}

export interface SeverityCounts {
  error: number;
  warning: number;
  recommendation: number;
  info: number;
}

/** Report of `generate`, `validate` and `apply` (report.v1). */
export interface GenerationReport {
  schemaVersion: string;
  engineVersion: string;
  status: 'published' | 'failed' | 'valid' | 'invalid';
  stats: {
    records: number;
    validRecords: number;
    invalidRecords: number;
    duplicates: number;
    urlsWritten: number;
  };
  artifacts: {
    name: string;
    kind: string;
    entries?: number;
    bytes: number;
    unchanged?: boolean;
    digest?: string;
  }[];
  store: Record<string, unknown>;
  severityCounts: SeverityCounts;
  diagnosticCounts: Record<string, number>;
  diagnostics: Diagnostic[];
  changes?: {
    previousSnapshot: boolean;
    configChanged: boolean;
    added: number;
    removed: number;
    modified: number;
    moved: number;
    unchanged: number;
    partitionsTouched: number[];
    addedUrls: string[];
    removedUrls: string[];
    modifiedUrls: string[];
    truncated: boolean;
  };
  execution?: { requested: ExecutionMode; chosen: 'full' | 'skip-unchanged'; reason: string };
}

export interface FileInspection {
  path: string;
  kind: 'urlset' | 'sitemapindex' | null;
  compressed: boolean;
  xmlBytes: number;
  complete: boolean;
  entries: number;
  validEntries: number;
  duplicates: number;
  severityCounts: SeverityCounts;
  diagnostics: Diagnostic[];
  [key: string]: unknown;
}

export interface InspectReport {
  schemaVersion: string;
  engineVersion: string;
  command: 'inspect';
  status: 'valid' | 'invalid';
  files: FileInspection[];
}

export interface DiffReport {
  schemaVersion: string;
  engineVersion: string;
  command: 'diff';
  status: 'different' | 'identical';
  old: { files: FileInspection[]; urls: number; [key: string]: unknown };
  new: { files: FileInspection[]; urls: number; [key: string]: unknown };
  changes: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
    addedUrls: string[];
    removedUrls: string[];
    modifiedUrls: string[];
    truncated: boolean;
  };
}

export interface DoctorReport {
  schemaVersion: string;
  engineVersion: string;
  command: 'doctor';
  status: 'ok' | 'warning' | 'error';
  checks: { name: string; status: 'ok' | 'warning' | 'error' | 'skipped'; message: string; suggestion?: string }[];
  stateToken: string | null;
}

export interface RunOptions {
  /** Directory that relative paths are resolved against. Default: `process.cwd()`. */
  baseDir?: string;
  /** Output directory, overriding `output.directory`. */
  outDir?: string;
  executionMode?: ExecutionMode;
  /** Write the manifest. Default `true`. */
  manifest?: boolean;
  /** Refuse to publish unless the current state token is this one. */
  expectState?: string;
}

export interface InspectOptions {
  /** Expected site (scheme, host, port). */
  site?: string;
  referenceTime?: string;
  strict?: boolean;
  /** Report repeated URLs. Default `true`. */
  dedupe?: boolean;
  /** Maximum uncompressed size of one document. Default 50 MiB. */
  maxBytes?: number;
}

export interface GeneratedFile {
  /** Name relative to the output directory, such as `sitemap.xml`. */
  name: string;
  data: Buffer;
}

/** An error that stopped the engine. Diagnostics are reported, not thrown. */
export class AdvancedSitemapError extends Error {
  /** `config`, `io`, `input`, `limit`, `conflict`, `delta-refused`... */
  readonly kind: string;
}

/** Version of the engine compiled into the addon. */
export function engineVersion(): string;

/** Generates and publishes into the output directory (staged, under a lock). */
export function generate(config: EngineConfig | string, options?: RunOptions): Promise<GenerationReport>;

/** Validates the configuration and its input. Writes nothing. */
export function validate(config: EngineConfig | string, options?: RunOptions): Promise<GenerationReport>;

/**
 * Generates in memory and returns the files, for a server that answers
 * `/sitemap.xml` itself. Holds every file in memory; no state is kept.
 * `files` is empty when the run failed.
 */
export function generateInMemory(
  config: EngineConfig | string,
  options?: RunOptions,
): Promise<{ report: GenerationReport; files: GeneratedFile[] }>;

/** Applies a change feed to the published sitemaps (needs `state` and a hash strategy). */
export function apply(
  config: EngineConfig | string,
  changes: ChangeRecord[] | string,
  options?: RunOptions & { dryRun?: boolean },
): Promise<GenerationReport>;

/** Explains what a run, or the application of `changes`, would do. Writes nothing. */
export function explain(
  config: EngineConfig | string,
  options?: RunOptions & { changes?: ChangeRecord[] | string },
): Promise<Record<string, unknown>>;

/** Checks the output directory, locks, staging and snapshot. */
export function doctor(config: EngineConfig | string, options?: RunOptions): Promise<DoctorReport>;

/** Inspects a sitemap or sitemap index held in memory (XML text, or XML / gzip bytes). */
export function inspect(
  data: string | Uint8Array | ArrayBuffer,
  options?: InspectOptions & { label?: string },
): Promise<InspectReport>;

/** Inspects sitemap files on disk. */
export function inspectFiles(paths: string | string[], options?: InspectOptions): Promise<InspectReport>;

/** Compares two publications: each side is a sitemap file or a directory of them. */
export function diff(
  oldPath: string,
  newPath: string,
  options?: InspectOptions & { maxListed?: number },
): Promise<DiffReport>;
