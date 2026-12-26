//! Node.js binding of the Advanced Sitemap engine.
//!
//! Every function takes and returns the engine's versioned JSON documents
//! (the same ones as the CLI's `--format json`), so the binding adds no
//! format of its own. Work runs on the libuv thread pool and each call
//! returns a `Promise`. Errors reject with a message that is a JSON object
//! `{ "kind": ..., "message": ... }`; the JavaScript wrapper turns it into
//! an `AdvancedSitemapError`.

use std::io::Cursor;
use std::path::{Path, PathBuf};

use advanced_sitemap::diff::{diff_files, sitemap_files};
use advanced_sitemap::inspect::{FileInspection, inspect_reader};
use advanced_sitemap::plan::{CostModel, explain, explain_apply};
use advanced_sitemap::protocol::{ChangeRecord, DEFAULT_MAX_LINE_BYTES, JsonlReader};
use advanced_sitemap::{
    ConfigDocument, ENGINE_VERSION, Engine, EngineError, FsStore, GenerationReport, InspectOptions,
    MemoryStore, NullStore, PublishPolicy, ResolvedConfig, RunMode, SitemapUrl, ValidationMode,
    W3cDateTime, limits, open_input, resolve_config,
};
use napi::bindgen_prelude::{AsyncTask, Buffer};
use napi::{Env, Error, Status, Task};
use napi_derive::napi;

/// An error crossing into JavaScript.
struct Failure {
    kind: &'static str,
    message: String,
}

impl Failure {
    fn config(message: impl Into<String>) -> Self {
        Failure {
            kind: "config",
            message: message.into(),
        }
    }

    fn io(error: std::io::Error) -> Self {
        Failure {
            kind: "io",
            message: error.to_string(),
        }
    }
}

impl From<EngineError> for Failure {
    fn from(error: EngineError) -> Self {
        Failure {
            kind: error.kind(),
            message: error.to_string(),
        }
    }
}

impl From<Failure> for Error {
    fn from(failure: Failure) -> Self {
        let body = serde_json::json!({ "kind": failure.kind, "message": failure.message });
        Error::new(Status::GenericFailure, body.to_string())
    }
}

type Work<T> = Box<dyn FnOnce() -> Result<T, Failure> + Send>;

/// Runs `work` on the thread pool.
pub struct Job<T: Send + 'static> {
    work: Option<Work<T>>,
}

fn job<T: Send + 'static>(work: impl FnOnce() -> Result<T, Failure> + Send + 'static) -> Job<T> {
    Job {
        work: Some(Box::new(work)),
    }
}

impl<T: Send + 'static> Job<T> {
    fn run(&mut self) -> napi::Result<T> {
        let work = self
            .work
            .take()
            .ok_or_else(|| Error::new(Status::GenericFailure, "task already run"))?;
        work().map_err(Error::from)
    }
}

impl Task for Job<String> {
    type Output = String;
    type JsValue = String;

    fn compute(&mut self) -> napi::Result<String> {
        self.run()
    }

    fn resolve(&mut self, _env: Env, output: String) -> napi::Result<String> {
        Ok(output)
    }
}

/// A file produced by [`generate_in_memory`].
#[napi(object)]
pub struct GeneratedFile {
    /// File name, relative to the output directory (`sitemap.xml`...).
    pub name: String,
    /// File content.
    pub data: Buffer,
}

/// Result of [`generate_in_memory`].
#[napi(object)]
pub struct InMemoryResult {
    /// The generation report (JSON).
    pub report: String,
    /// The published files, sorted by name. Empty when the run failed.
    pub files: Vec<GeneratedFile>,
}

type Files = Vec<(String, Vec<u8>)>;

impl Task for Job<(String, Files)> {
    type Output = (String, Files);
    type JsValue = InMemoryResult;

    fn compute(&mut self) -> napi::Result<(String, Files)> {
        self.run()
    }

    fn resolve(&mut self, _env: Env, output: (String, Files)) -> napi::Result<InMemoryResult> {
        let (report, files) = output;
        Ok(InMemoryResult {
            report,
            files: files
                .into_iter()
                .map(|(name, data)| GeneratedFile {
                    name,
                    data: data.into(),
                })
                .collect(),
        })
    }
}

/// Options of a run (`generate`, `validate`, `apply`, `explain`, `doctor`).
#[napi(object)]
#[derive(Default)]
pub struct RunOptions {
    /// Directory that relative paths of the configuration are resolved
    /// against. Default: the current directory.
    pub base_dir: Option<String>,
    /// Output directory, overriding `output.directory`.
    pub out_dir: Option<String>,
    /// `full`, `skip-unchanged` or `auto`.
    pub execution_mode: Option<String>,
    /// Write `manifest.json`. Default: `true`.
    pub manifest: Option<bool>,
    /// Refuse to publish unless the current state token is this one.
    pub expect_state: Option<String>,
    /// Do not write anything (`apply` only; `validate` never writes).
    pub dry_run: Option<bool>,
}

fn absolute(path: &str) -> Result<PathBuf, Failure> {
    std::path::absolute(path).map_err(Failure::io)
}

fn resolve(config: &str, options: &RunOptions) -> Result<ResolvedConfig, Failure> {
    let mut doc = ConfigDocument::from_json(config).map_err(|e| Failure::config(e.to_string()))?;
    let base_dir = absolute(options.base_dir.as_deref().unwrap_or("."))?;
    if let Some(out) = &options.out_dir {
        doc.output.directory = Some(base_dir.join(out).to_string_lossy().into_owned());
    }
    let mut resolved = resolve_config(doc, &base_dir)?;
    if let Some(mode) = &options.execution_mode {
        resolved.engine.publish = match mode.as_str() {
            "full" => PublishPolicy::All,
            "skip-unchanged" => PublishPolicy::Changed,
            "auto" => PublishPolicy::Auto,
            other => {
                return Err(Failure::config(format!(
                    "executionMode: expected full, skip-unchanged or auto, got {other:?}"
                )));
            }
        };
    }
    if let Some(manifest) = options.manifest {
        resolved.engine.manifest = manifest;
    }
    resolved.engine.expected_state = options.expect_state.clone();
    Ok(resolved)
}

fn run(resolved: &ResolvedConfig, mode: RunMode) -> Result<GenerationReport, Failure> {
    let input = resolved
        .input
        .as_ref()
        .ok_or_else(|| Failure::config("no input: the configuration needs `urls` or `source`"))?;
    let engine = Engine::new(resolved.engine.clone())?;
    let source = open_input(input)?;
    let report = match mode {
        RunMode::Publish => engine.run(source, &mut FsStore::new(&resolved.output_dir), mode)?,
        _ => engine.run(source, &mut NullStore::new(), mode)?,
    };
    Ok(report)
}

fn changes(feed: String) -> JsonlReader<Cursor<Vec<u8>>, ChangeRecord> {
    JsonlReader::typed(Cursor::new(feed.into_bytes()), DEFAULT_MAX_LINE_BYTES)
}

fn to_json(value: &impl serde::Serialize) -> String {
    // Serializing plain data structures cannot fail.
    serde_json::to_string(value).unwrap_or_else(|e| format!("{{\"error\":\"{e}\"}}"))
}

/// Version of the engine compiled into this addon.
#[napi]
pub fn engine_version() -> &'static str {
    ENGINE_VERSION
}

/// Generates and publishes the sitemaps described by `config` (a
/// configuration document, JSON) into its output directory.
#[napi]
pub fn generate(config: String, options: Option<RunOptions>) -> AsyncTask<Job<String>> {
    AsyncTask::new(job(move || {
        let resolved = resolve(&config, &options.unwrap_or_default())?;
        Ok(run(&resolved, RunMode::Publish)?.to_json())
    }))
}

/// Validates `config` and its input without writing anything.
#[napi]
pub fn validate(config: String, options: Option<RunOptions>) -> AsyncTask<Job<String>> {
    AsyncTask::new(job(move || {
        let resolved = resolve(&config, &options.unwrap_or_default())?;
        Ok(run(&resolved, RunMode::DryRun)?.to_json())
    }))
}

/// Generates in memory and returns the files instead of writing them: for
/// a server that answers `/sitemap.xml` itself. Holds every file in memory,
/// so it suits sites of up to a few hundred thousand URLs.
#[napi]
pub fn generate_in_memory(
    config: String,
    options: Option<RunOptions>,
) -> AsyncTask<Job<(String, Files)>> {
    AsyncTask::new(job(move || {
        let mut resolved = resolve(&config, &options.unwrap_or_default())?;
        // Nothing is kept between calls: no snapshot, no expected state.
        resolved.engine.snapshot = None;
        let input = resolved
            .input
            .as_ref()
            .ok_or_else(|| Failure::config("no input: the configuration needs `urls`"))?;
        let engine = Engine::new(resolved.engine.clone())?;
        let mut store = MemoryStore::new();
        let report = engine.run(open_input(input)?, &mut store, RunMode::Publish)?;
        let files = if report.succeeded() {
            store
                .published()
                .map_err(Failure::io)?
                .into_iter()
                .collect()
        } else {
            Vec::new()
        };
        Ok((report.to_json(), files))
    }))
}

/// Applies a change feed (JSON Lines, one change per line) to the
/// published sitemaps of `config`.
#[napi]
pub fn apply(config: String, feed: String, options: Option<RunOptions>) -> AsyncTask<Job<String>> {
    AsyncTask::new(job(move || {
        let options = options.unwrap_or_default();
        let resolved = resolve(&config, &options)?;
        let engine = Engine::new(resolved.engine.clone())?;
        let mode = if options.dry_run.unwrap_or(false) {
            RunMode::DryRun
        } else {
            RunMode::Publish
        };
        let mut store = FsStore::new(&resolved.output_dir);
        Ok(engine
            .apply_changes(changes(feed), &mut store, mode)?
            .to_json())
    }))
}

/// Explains what a run would do (plan, cost, state token), without writing.
/// With `feed`, explains the application of that change feed instead.
#[napi]
pub fn explain_run(
    config: String,
    feed: Option<String>,
    options: Option<RunOptions>,
) -> AsyncTask<Job<String>> {
    AsyncTask::new(job(move || {
        let resolved = resolve(&config, &options.unwrap_or_default())?;
        match feed {
            Some(feed) => Ok(to_json(&explain_apply(
                &resolved,
                changes(feed),
                &CostModel::REFERENCE,
            )?)),
            None => {
                if resolved.input.is_none() {
                    return Err(Failure::config(
                        "no input: the configuration needs `urls` or `source`",
                    ));
                }
                Ok(to_json(&explain(&resolved, 1000)?))
            }
        }
    }))
}

/// Checks the output directory, locks, staging and snapshot of `config`.
#[napi]
pub fn doctor(config: String, options: Option<RunOptions>) -> AsyncTask<Job<String>> {
    AsyncTask::new(job(move || {
        let resolved = resolve(&config, &options.unwrap_or_default())?;
        let engine = Engine::new(resolved.engine)?;
        let report = engine.doctor(&resolved.output_dir);
        let status = if report.has_errors() {
            "error"
        } else if report.has_warnings() {
            "warning"
        } else {
            "ok"
        };
        Ok(to_json(&serde_json::json!({
            "schemaVersion": "1.0",
            "engineVersion": ENGINE_VERSION,
            "command": "doctor",
            "status": status,
            "checks": report.checks,
            "stateToken": report.state_token,
        })))
    }))
}

/// Options of `inspect` and `diff`.
#[napi(object)]
#[derive(Default)]
pub struct InspectSettings {
    /// Expected site (scheme, host, port).
    pub site: Option<String>,
    /// W3C Datetime used by time-dependent rules.
    pub reference_time: Option<String>,
    /// Strict validation profile.
    pub strict: Option<bool>,
    /// Report repeated URLs. Default: `true`.
    pub dedupe: Option<bool>,
    /// Maximum uncompressed size of one document. Default: 50 MiB.
    pub max_bytes: Option<f64>,
    /// URLs listed per change kind (`diff`). Default: 1000.
    pub max_listed: Option<u32>,
}

fn inspect_options(settings: &InspectSettings) -> Result<InspectOptions, Failure> {
    let mut options = InspectOptions::default();
    if let Some(site) = &settings.site {
        let site = SitemapUrl::new(site).map_err(|e| Failure::config(format!("site: {e}")))?;
        options.validation.site = Some(site);
    }
    if let Some(time) = &settings.reference_time {
        let time =
            W3cDateTime::parse(time).map_err(|e| Failure::config(format!("referenceTime: {e}")))?;
        options.validation.reference_time = Some(time);
    }
    if settings.strict.unwrap_or(false) {
        options.validation.mode = ValidationMode::Strict;
    }
    options.dedupe = settings.dedupe.unwrap_or(true);
    options.limits.max_bytes = match settings.max_bytes {
        None => limits::MAX_SITEMAP_BYTES,
        Some(max) if max >= 1.0 && max.fract() == 0.0 => max as u64,
        Some(_) => return Err(Failure::config("maxBytes must be a positive integer")),
    };
    Ok(options)
}

fn inspection_json(files: &[FileInspection]) -> String {
    let valid = files.iter().all(FileInspection::is_valid);
    to_json(&serde_json::json!({
        "schemaVersion": "1.0",
        "engineVersion": ENGINE_VERSION,
        "command": "inspect",
        "status": if valid { "valid" } else { "invalid" },
        "files": files,
    }))
}

/// Inspects a sitemap or sitemap index held in memory (XML or gzip).
#[napi]
pub fn inspect(
    data: Buffer,
    label: Option<String>,
    settings: Option<InspectSettings>,
) -> AsyncTask<Job<String>> {
    let bytes: Vec<u8> = data.to_vec();
    AsyncTask::new(job(move || {
        let options = inspect_options(&settings.unwrap_or_default())?;
        let label = label.unwrap_or_else(|| "-".to_owned());
        let file =
            inspect_reader(label, Cursor::new(bytes), &options, |_| {}).map_err(Failure::io)?;
        Ok(inspection_json(&[file]))
    }))
}

/// Inspects sitemap files on disk.
#[napi]
pub fn inspect_files(
    paths: Vec<String>,
    settings: Option<InspectSettings>,
) -> AsyncTask<Job<String>> {
    AsyncTask::new(job(move || {
        let options = inspect_options(&settings.unwrap_or_default())?;
        let mut files = Vec::with_capacity(paths.len());
        for path in &paths {
            let file = std::fs::File::open(path)
                .map_err(|e| Failure::io(std::io::Error::new(e.kind(), format!("{path}: {e}"))))?;
            files.push(inspect_reader(path.clone(), file, &options, |_| {}).map_err(Failure::io)?);
        }
        Ok(inspection_json(&files))
    }))
}

/// Compares two published sets: each side is a sitemap file or a directory
/// of `.xml` / `.xml.gz` files.
#[napi]
pub fn diff(old: String, new: String, settings: Option<InspectSettings>) -> AsyncTask<Job<String>> {
    AsyncTask::new(job(move || {
        let settings = settings.unwrap_or_default();
        let options = inspect_options(&settings)?;
        let max_listed = settings.max_listed.unwrap_or(1000) as usize;
        let mut sides = Vec::with_capacity(2);
        for (side, path) in [("old", &old), ("new", &new)] {
            let files = sitemap_files(Path::new(path)).map_err(Failure::io)?;
            if files.is_empty() {
                return Err(Failure::config(format!(
                    "{side}: no .xml or .xml.gz file in {path}"
                )));
            }
            sides.push(files);
        }
        let report = diff_files(
            &sides[0],
            &sides[1],
            &options,
            &std::env::temp_dir(),
            64 << 20,
            max_listed,
        )
        .map_err(Failure::io)?;
        let c = &report.changes;
        let different = c.added + c.removed + c.modified > 0;
        Ok(to_json(&serde_json::json!({
            "schemaVersion": "1.0",
            "engineVersion": ENGINE_VERSION,
            "command": "diff",
            "status": if different { "different" } else { "identical" },
            "old": report.old,
            "new": report.new,
            "changes": report.changes,
        })))
    }))
}
