// Docs drift check: finds docs that disagree with the code, and which docs a change should touch.
// Plain Node, Linux and Windows alike.
//
//   node scripts/docs-check.js             run every check; exits 1 if any fails
//   node scripts/docs-check.js --changed   first list the docs to review for the uncommitted
//                                          changes (git diff HEAD + untracked), then run every check
//
// Tests: node --test scripts/docs-check.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

// Changed path → docs to review. `docs` gets the regex match; a doc ending in `?` is listed only
// if that file exists. A label after ` — ` names the section to look at.
const DOCS_MAP = [
  { match: /^backend\/\.env\.example$/, docs: () => ['docs/devops/environment.md', 'CLAUDE.md — First run'] },
  { match: /^backend\/(?!common\/)([^/]+)\/.*\.(?:go|sql)$/, docs: ([, name]) => [`docs/specs/services.md — ## ${name}`, `docs/${name}/environment.md`, `CLAUDE.md — What's implemented: ${name}`] },
  { match: /^(?:backend\/(?:.*\.(?:go|sql)|go\.(?:mod|sum)|Dockerfile|\.dockerignore|\.golangci\.yml)$|devops\/go\/)/, docs: () => ['.claude/agents/backend/backend-go.md', 'backend/README.md', 'CLAUDE.md — Commands'] },
  { match: /^devops\/apk\//, docs: () => ['docs/specs/services.md — ## apk', 'frontend/README.md — APK registry'] },
  { match: /^(?:devops\/krakend\/|scripts\/krakend\.test\.js$)/, docs: () => ['docs/specs/services.md — ## gateway', 'docs/gateway/environment.md', 'devops/krakend/README.md', 'CLAUDE.md — What\'s implemented: gateway'] },
  { match: /^(?:devops\/keycloak\/|scripts\/keycloak\.test\.js$)/, docs: () => ['docs/specs/services.md — ## keycloak', 'devops/keycloak/README.md', "CLAUDE.md — What's implemented: keycloak"] },
  { match: /^devops\/(?:([^/]+)\/)?/, docs: ([, dir]) => ['docs/specs/architecture.md — System topology, Compose & build layout', 'docs/devops/environment.md', ...(dir ? [`docs/${dir}/environment.md?`] : []), '.claude/agents/devops.md'] },
  { match: /^frontend\/((src|app)\/|index\.js$)/, docs: () => ['docs/specs/services.md — ## frontend', 'frontend/README.md', '.claude/agents/frontend.md', "CLAUDE.md — What's implemented: frontend"] },
  { match: /^frontend\/src\/lib\/jewish-calendar\//, docs: () => ['docs/specs/services.md — ## Calendar maths', 'frontend/src/lib/jewish-calendar/README.md'] },
  { match: /^frontend\/(app\.json|app\.config\.js|package(-lock)?\.json|jest\.config\.js|plugins\/|assets\/)/, docs: () => ['frontend/README.md', '.claude/agents/frontend.md', 'CLAUDE.md — Repo layout, Commands'] },
  { match: /^frontend\/maestro\//, docs: () => ['.claude/agents/testing.md — On the phone', 'frontend/README.md', 'CLAUDE.md — Commands'] },
  { match: /^frontend\/\.env\.example$/, docs: () => ['docs/frontend/environment.md', 'frontend/README.md'] },
  { match: /\.spec\.(ts|js)$/, docs: () => ['.claude/agents/testing.md'] },
  { match: /^(scripts|version)\//, docs: () => ['CLAUDE.md — Versions, Commands', 'README.md'] },
];

// Paths docs may name that never exist in a checkout: gitignored or created at runtime. An entry
// matches that exact path; one ending in `/` also matches everything under it.
const PATH_ALLOWLIST = [
  'latest.json', // APK registry index, written by apk.js publish
  'releases.json', // APK registry history, written by apk.js publish
  'index.html', // APK registry download page, written by apk.js publish
  'devops/data/', // every service's runtime data (volumes, APK registry, signing key)
  '.env', // the real env files, copied from their .env.example
  'backend/.env',
  'devops/.env',
  'frontend/.env',
  'secrets/', // scripts/secrets.js's secrets.enc + key (gitignored, kept in Google Drive)
  'secrets-key.json',
  'android/', // Expo prebuild's generated native project, named from frontend/
  'process.env', // Node's, named in prose
  ...['net/http', 'net/http/httptest', 'log/slog', 'testing/synctest', 'time/tzdata', 'pgx/v5'], // Go import paths
];

// What runs on the PC with a contract of its own, beside the Go services (goServices): each needs a `## <name>` section
// in services.md and a node in the topology diagram. gateway is KrakenD (devops/krakend).
const SERVICES = ['apk', 'gateway', 'keycloak'];
// Also allowed there: the app, and Tailscale in the diagram.
const OTHER_SECTIONS = ['frontend'];
const OTHER_NODES = ['frontend', 'tailscale'];

const PLAN_REF = [/\b(?:plan\s+)?tasks?\s+\d+\.\d+[a-z]?\b/i, /\bplan\s+tasks?\b/i];

// ── repo access ──────────────────────────────────────────────────────────────

// quotepath off: non-ASCII file names come out as-is.
const git = (root, ...args) =>
  execFileSync('git', ['-c', 'core.quotepath=off', '-C', root, ...args], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });

/** Every file in the repo (git's view: tracked + untracked, not ignored), as posix paths. */
function listFiles(root) {
  try {
    const top = git(root, 'rev-parse', '--show-toplevel').trim();
    const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
    if (same(fs.realpathSync(top), fs.realpathSync(root))) {
      const out = git(root, 'ls-files', '-co', '--exclude-standard');
      return out.split('\n').filter((f) => f && fs.existsSync(path.join(root, f)));
    }
  } catch {
    // not a git checkout (test fixtures): walk the tree instead
  }
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) walk(rel);
      else files.push(rel);
    }
  };
  walk('');
  return files;
}

function context(root) {
  const files = listFiles(root);
  const fileSet = new Set(files);
  const dirSet = new Set();
  for (const f of files) {
    for (let d = path.posix.dirname(f); d !== '.'; d = path.posix.dirname(d)) dirSet.add(d);
  }
  const cache = new Map();
  const read = (rel) => {
    if (!cache.has(rel)) {
      const p = path.join(root, rel);
      cache.set(rel, fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') : null);
    }
    return cache.get(rel);
  };
  return { root, files, fileSet, dirSet, read };
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;
const problem = (file, line, message) => ({ file, line, message });

/** The docs whose file paths are checked: CLAUDE.md, READMEs, specs, environment and conventions pages, agent guides. */
const docFiles = (ctx) =>
  ctx.files.filter(
    (f) =>
      !f.startsWith('docs/plans/') &&
      (f === 'CLAUDE.md' ||
        /(^|\/)README\.md$/.test(f) ||
        /^docs\/specs\/[^/]+\.md$/.test(f) ||
        /^docs\/[^/]+\/(environment|conventions)\.md$/.test(f) ||
        /^\.claude\/agents\/.+\.md$/.test(f)),
  );

/** `## heading` sections of a markdown file: { title, line, body }. */
function sections(text, level = 2) {
  const re = new RegExp(`^${'#'.repeat(level)} (.+)$`, 'gm');
  const heads = [...text.matchAll(re)];
  return heads.map((m, i) => ({
    title: m[1].trim(),
    line: lineAt(text, m.index),
    body: text.slice(m.index, i + 1 < heads.length ? heads[i + 1].index : text.length),
  }));
}

/** The Go services: every folder in backend/ with a main.go. */
const goServices = (ctx) => [...new Set(ctx.files.map((f) => /^backend\/([^/]+)\/main\.go$/.exec(f)?.[1]).filter(Boolean))].sort();

// ── a. file paths in docs exist ─────────────────────────────────────────────

const PATH_EXT = /\.(md|js|cjs|mjs|ts|tsx|jsx|json|ya?ml|html|css|sh|env|example|conf|toml|txt|png|svg|ico|apk)$/;

/** A backticked token that names a repo path, normalized; null if it doesn't look like one. */
function asPath(token) {
  const t = token.replace(/#.*$/, '').replace(/:\d+(-\d+)?$/, '').replace(/^\.\//, '');
  if (!/^[\w.~-][\w.@/-]*$/.test(t) || /^[a-z]+:/.test(t)) return null;
  if (/^(application|text|image|audio|video|font)\/[\w.+-]+$/.test(t)) return null; // MIME type
  if (/^\w[\w-]*(\.[\w-]+)+\//.test(t)) return null; // host/path, e.g. a registry image
  if (/^(Africa|America|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)\//.test(t)) return null; // time zone
  if (/^\.\w+$/.test(t) && t !== '.env') return null; // an extension
  if (!t.includes('/') && !PATH_EXT.test(t) && !/^(Caddyfile|Dockerfile)$/.test(t)) return null;
  return t.replace(/\/$/, '');
}

const safeDecode = (s) => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};

const expandBraces = (t) => {
  const m = /^([^{}]*)\{([^{}]+)\}([^{}]*)$/.exec(t);
  return m ? m[2].split(',').map((part) => m[1] + part + m[3]) : [t];
};

function checkPaths(ctx) {
  const out = [];
  const exists = (p) => ctx.fileSet.has(p) || ctx.dirSet.has(p);
  const allowed = (p) => PATH_ALLOWLIST.some((a) => p === a.replace(/\/$/, '') || (a.endsWith('/') && p.startsWith(a)));
  // A doc often names a file relative to the app or folder it's about (`src/proxy/`), so a suffix
  // of a real path counts.
  const suffixes = new Set();
  for (const p of [...ctx.fileSet, ...ctx.dirSet]) {
    const parts = p.split('/');
    for (let i = 1; i < parts.length; i++) suffixes.add(parts.slice(i).join('/'));
  }
  for (const doc of docFiles(ctx)) {
    const dir = path.posix.dirname(doc);
    let fenced = false;
    ctx.read(doc).split('\n').forEach((line, i) => {
      if (/^\s*```/.test(line)) fenced = !fenced;
      if (fenced) return;
      for (const [, target] of line.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^([a-z]+:|#)/.test(target)) continue;
        const p = path.posix.normalize(path.posix.join(dir, safeDecode(target.replace(/[#?].*$/, '')))).replace(/\/$/, '');
        if (!exists(p) && !allowed(p)) out.push(problem(doc, i + 1, `link target ${target} doesn't exist`));
      }
      for (const [, token] of line.matchAll(/`([^`\n]+)`/g)) {
        for (const p of expandBraces(token).map(asPath).filter(Boolean)) {
          const local = path.posix.normalize(path.posix.join(dir, p));
          if (exists(p) || exists(local) || suffixes.has(p) || allowed(p)) continue;
          out.push(problem(doc, i + 1, `path \`${p}\` doesn't exist`));
        }
      }
    });
  }
  return out;
}

// ── b. devops/.env: what reads it ↔ its .env.example ↔ docs/devops/environment.md ──

/** Vars `devops/.env` feeds: `${VAR}` in the app stack's compose files, and each setting("…") call (single quotes) in devops/ and scripts/ scripts. */
function devopsEnvReads(ctx) {
  const stack = ctx.read('devops/docker-compose.yml') ?? '';
  const compose = [...stack.matchAll(/^\s*-\s*path:\s*(\S+)/gm)].map((m) => `devops/${m[1]}`);
  for (const f of [...compose]) {
    for (const [, ext] of (ctx.read(f) ?? '').matchAll(/^\s*file:\s*(\S+)/gm)) compose.push(path.posix.join(path.posix.dirname(f), ext));
  }
  const scripts = ctx.files.filter((f) => /^(?:devops\/[^/]+|scripts)\/[^/]+\.js$/.test(f) && !f.endsWith('.test.js'));
  const reads = new Map();
  for (const f of [...new Set(compose), 'devops/docker-compose.yml', ...scripts]) {
    const text = ctx.read(f) ?? '';
    const re = f.endsWith('.js') ? /\bsetting\(\s*'([A-Z][A-Z0-9_]*)'/g : /\$\{([A-Z][A-Z0-9_]*)/g;
    for (const m of text.matchAll(re)) reads.has(m[1]) || reads.set(m[1], `${f}:${lineAt(text, m.index)}`);
  }
  return reads;
}

function checkDevopsEnv(ctx) {
  const out = [];
  const exampleFile = 'devops/.env.example';
  const example = ctx.read(exampleFile);
  if (example === null) return [problem(exampleFile, 1, 'missing')];
  const docFile = 'docs/devops/environment.md';
  const doc = ctx.read(docFile) ?? '';
  const reads = devopsEnvReads(ctx);
  for (const [v, where] of reads) {
    if (!new RegExp(`\\b${v}\\b`).test(example)) out.push(problem(exampleFile, 1, `${v} (read at ${where}) isn't in it`));
    if (!doc.includes(`\`${v}\``)) out.push(problem(docFile, 1, `${v} (read at ${where}) isn't documented`));
  }
  example.split('\n').forEach((line, i) => {
    const m = /^\s*#?\s*([A-Z][A-Z0-9_]*)=/.exec(line);
    if (m && !reads.has(m[1])) out.push(problem(exampleFile, i + 1, `${m[1]} is set but no compose file or devops script reads it`));
  });
  return out;
}

// ── c. each Go service's variables ↔ docs/<service>/environment.md ─────────

/** Variables a Go service reads, in its own code and in common/go's: `env.String("X")`, `env.Or("X", …)`, `os.Getenv("X")`. */
function goEnvReads(ctx, service) {
  const reads = new Map();
  const mine = new RegExp(`^backend/(?:${service}|common/go)/.*\\.go$`);
  for (const f of ctx.files.filter((x) => mine.test(x) && !x.endsWith('_test.go'))) {
    const text = ctx.read(f);
    for (const m of text.matchAll(/\.(?:String|Or|Getenv|LookupEnv)\(\s*"([A-Z][A-Z0-9_]*)"/g)) reads.has(m[1]) || reads.set(m[1], `${f}:${lineAt(text, m.index)}`);
  }
  return reads;
}

function checkGoEnv(ctx) {
  const out = [];
  for (const service of goServices(ctx)) {
    const file = `docs/${service}/environment.md`;
    const doc = ctx.read(file);
    if (doc === null) {
      out.push(problem(file, 1, `missing: backend/${service} has no environment page`));
      continue;
    }
    const reads = goEnvReads(ctx, service);
    for (const [v, where] of reads) if (!doc.includes(`\`${v}\``)) out.push(problem(file, 1, `${v} (read at ${where}) isn't documented`));
    // A variable's own entry: - **`NAME`**
    doc.split('\n').forEach((line, i) => {
      const m = /^\s*- \*\*`([A-Z][A-Z0-9_]*)`/.exec(line);
      if (m && !reads.has(m[1])) out.push(problem(file, i + 1, `${m[1]} is documented but ${service} doesn't read it`));
    });
  }
  return out;
}

// ── d. every service has a services.md section and a topology node ──────────

function checkServices(ctx) {
  const out = [];
  const services = [...SERVICES, ...goServices(ctx)];
  const servicesFile = 'docs/specs/services.md';
  const heads = sections(ctx.read(servicesFile) ?? '').filter((s) => /^[a-z][\w-]*$/.test(s.title));
  for (const name of services) {
    if (!heads.some((s) => s.title === name)) out.push(problem(servicesFile, 1, `no \`## ${name}\` section`));
  }
  for (const s of heads) {
    if (![...services, ...OTHER_SECTIONS].includes(s.title)) out.push(problem(servicesFile, s.line, `\`## ${s.title}\` names no service`));
  }
  const archFile = 'docs/specs/architecture.md';
  const arch = ctx.read(archFile) ?? '';
  const topo = sections(arch).find((s) => s.title === 'System topology');
  const block = topo && /```mermaid\n([\s\S]*?)```/.exec(topo.body);
  if (!block) return [...out, problem(archFile, topo ? topo.line : 1, 'no mermaid diagram under `## System topology`')];
  const blockStart = topo.line + lineAt(topo.body, block.index) - 1;
  const nodes = [...block[1].matchAll(/^(?!\s*subgraph)[^\n]*?\b\w+(\[\(|\(\[|\(\(|\[)"([^"]*)"/gm)].map((n) => ({
    shape: n[1],
    name: n[2].split(/\\n|\s/)[0],
    line: blockStart + lineAt(block[1], n.index),
  }));
  for (const name of services) {
    if (!nodes.some((n) => n.name === name)) out.push(problem(archFile, topo.line, `topology diagram has no \`${name}\` node`));
  }
  for (const n of nodes) {
    // Plain boxes are services; stores, people and external services have other shapes.
    if (n.shape === '[' && ![...services, ...OTHER_NODES].includes(n.name)) {
      out.push(problem(archFile, n.line, `topology node \`${n.name}\` names no service`));
    }
  }
  return out;
}

// ── e. versions.json ↔ CLAUDE.md's Versions section ─────────────────────────

function checkVersions(ctx) {
  const versions = Object.keys(JSON.parse(ctx.read('version/versions.json') ?? '{}'));
  const text = ctx.read('CLAUDE.md') ?? '';
  const section = sections(text).find((s) => /^Versions\b/.test(s.title));
  const list = section && /\(([^()]*`[^()]*)\)/.exec(section.body);
  if (!list) return [problem('CLAUDE.md', section ? section.line : 1, "Versions section has no (`component`, …) list")];
  const line = section.line + lineAt(section.body, list.index) - 1;
  const named = [...list[1].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  return [
    ...versions.filter((v) => !named.includes(v)).map((v) => problem('CLAUDE.md', line, `Versions list lacks \`${v}\` (version/versions.json)`)),
    ...named.filter((v) => !versions.includes(v)).map((v) => problem('CLAUDE.md', line, `Versions list has \`${v}\`, which isn't in version/versions.json`)),
  ];
}

// ── f. no plan references outside docs/plans/ ──────────────────────────

function checkPlanRefs(ctx) {
  const out = [];
  for (const f of ctx.files) {
    if (f.startsWith('docs/plans/')) continue;
    const buf = fs.readFileSync(path.join(ctx.root, f));
    if (buf.length > 2 << 20 || buf.subarray(0, 8000).includes(0)) continue; // big or binary
    buf.toString('utf8').split('\n').forEach((line, i) => {
      const m = PLAN_REF.map((re) => re.exec(line)).find(Boolean);
      if (m) out.push(problem(f, i + 1, `plan reference "${m[0]}" — plan progress belongs in docs/plans/ only`));
    });
  }
  return out;
}

const CHECKS = {
  'doc paths exist': checkPaths,
  'devops/.env agrees': checkDevopsEnv,
  "Go services' variables agree": checkGoEnv,
  'services documented': checkServices,
  'version components agree': checkVersions,
  'no plan references': checkPlanRefs,
};

function runChecks(root = ROOT) {
  const ctx = context(root);
  return Object.entries(CHECKS).map(([name, check]) => ({ name, problems: check(ctx) }));
}

// ── --changed ───────────────────────────────────────────────────────────────

function changedFiles(root) {
  const lines = (...args) => git(root, ...args).split('\n').filter(Boolean);
  return [...new Set([...lines('diff', '--name-only', 'HEAD'), ...lines('ls-files', '--others', '--exclude-standard')])].sort();
}

/** Docs to review for a set of changed paths: { docs: Map(doc → [changed paths]), unmapped }. */
function docsFor(root, changed) {
  const docs = new Map();
  const unmapped = [];
  for (const file of changed) {
    const hits = DOCS_MAP.flatMap(({ match, docs: toDocs }) => {
      const m = match.exec(file);
      return m ? toDocs(m) : [];
    })
      .filter((d) => !d.endsWith('?') || fs.existsSync(path.join(root, d.slice(0, -1))))
      .map((d) => d.replace(/\?$/, ''));
    if (hits.length === 0 && !file.endsWith('.md')) unmapped.push(file);
    for (const d of hits) {
      if (!docs.has(d)) docs.set(d, []);
      if (!docs.get(d).includes(file)) docs.get(d).push(file);
    }
  }
  return { docs, unmapped };
}

function main(args) {
  const lines = [];
  const log = (s = '') => lines.push(s);
  if (args.includes('--changed')) {
    const { docs, unmapped } = docsFor(ROOT, changedFiles(ROOT));
    if (docs.size === 0) log('No changed file maps to a doc.');
    else log('Docs to review for your changes:');
    for (const doc of [...docs.keys()].sort()) {
      log(`\n  ${doc}`);
      for (const f of docs.get(doc)) log(`      ${f}`);
    }
    if (unmapped.length) log(`\nChanged, mapped to no doc (add a DOCS_MAP row if one should be):\n${unmapped.map((f) => `      ${f}`).join('\n')}`);
    log();
  }
  const results = runChecks(ROOT);
  let failed = 0;
  for (const { name, problems } of results) {
    log(`${problems.length ? '✗' : '✓'} ${name}`);
    for (const p of problems) log(`    ${p.file}:${p.line}  ${p.message}`);
    failed += problems.length;
  }
  log(failed ? `\ndocs-check: ${failed} problem(s)` : `\ndocs-check: all ${results.length} checks pass`);
  process.stdout.write(`${lines.join('\n')}\n`);
  return failed ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { CHECKS, DOCS_MAP, runChecks, docsFor, context };
