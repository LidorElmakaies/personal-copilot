// node --test scripts/docs-check.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CHECKS, context, docsFor } = require('./docs-check');

// A tiny repo every check passes on; each test breaks one thing in a copy of it.
const BASE = {
  'CLAUDE.md': '## Versions\n\nOne per component (`gateway`, `frontend`).\n\nRun `scripts/tool.js`, see [services](docs/specs/services.md) and `src/proxy/`.\n',
  'version/versions.json': '{ "gateway": "1.0.0", "frontend": "1.0.0" }\n',
  'scripts/tool.js': '',
  'src/proxy/route.js': '',
  'devops/docker-compose.yml': 'include:\n  - path: gateway/docker-compose.yml\n',
  'devops/gateway/docker-compose.yml': 'services:\n  gateway:\n    extends:\n      file: ../common.yml\n    environment:\n      - JWT_SECRET=${JWT_SECRET}\n',
  'devops/common.yml': 'x:\n  image: ${IMAGE_TAG:-1}\n',
  'devops/android/apk.js': "const url = setting('APK_URL');\n",
  'devops/.env.example': 'JWT_SECRET=x\nIMAGE_TAG=1\n# APK_URL=\n',
  'docs/devops/environment.md': '`JWT_SECRET`, `IMAGE_TAG` and `APK_URL`.\n',
  'docs/specs/services.md': '# Services\n\n## gateway\n\n## apk\n\n## frontend\n\n## Versions\n',
  'docs/specs/architecture.md':
    '# Architecture\n\n## System topology\n\n```mermaid\nflowchart LR\n    subgraph Home["Home PC"]\n        Gateway["gateway\\n:8000"]\n        Apk["apk"]\n        Frontend["frontend"]\n        Postgres[("postgres")]\n    end\n```\n',
};

function repo(changes = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-check-'));
  for (const [file, content] of Object.entries({ ...BASE, ...changes })) {
    if (content === null) continue;
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
  test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const run = (name, changes) => CHECKS[name](context(repo(changes))).map((p) => `${p.file}:${p.line} ${p.message}`);

test('the base fixture passes every check', () => {
  const ctx = context(repo());
  for (const [name, check] of Object.entries(CHECKS)) assert.deepStrictEqual(check(ctx), [], name);
});

test('doc paths: a missing path or link target fails; braces, suffixes and the allowlist pass', () => {
  assert.deepStrictEqual(run('doc paths exist', { 'README.md': 'See `scripts/{tool,gone}.js`, `devops/data/apk/latest.json` and [x](docs/nope.md).\n' }), [
    'README.md:1 link target docs/nope.md doesn\'t exist',
    'README.md:1 path `scripts/gone.js` doesn\'t exist',
  ]);
  assert.deepStrictEqual(run('doc paths exist', { 'README.md': '```\n`not/checked.js`\n```\nA zone `Asia/Jerusalem`, a MIME `text/html`, a route `/auth/login`.\n' }), []);
  // docs/plans/ isn't checked
  assert.deepStrictEqual(run('doc paths exist', { 'docs/plans/x/README.md': '`gone/file.js`\n' }), []);
});

test('devops/.env: what compose, devops and scripts/ scripts read must be in .env.example and documented, and nothing more', () => {
  const missing = run('devops/.env agrees', { 'devops/.env.example': 'JWT_SECRET=x\nIMAGE_TAG=1\n' });
  assert.deepStrictEqual(missing, ["devops/.env.example:1 APK_URL (read at devops/android/apk.js:1) isn't in it"]);
  const stale = run('devops/.env agrees', { 'devops/.env.example': `${BASE['devops/.env.example']}OLD=1\n` });
  assert.deepStrictEqual(stale, ['devops/.env.example:4 OLD is set but no compose file or devops script reads it']);
  const undocumented = run('devops/.env agrees', { 'docs/devops/environment.md': '`JWT_SECRET`\n' });
  assert.deepStrictEqual(undocumented, [
    "docs/devops/environment.md:1 IMAGE_TAG (read at devops/common.yml:2) isn't documented",
    "docs/devops/environment.md:1 APK_URL (read at devops/android/apk.js:1) isn't documented",
  ]);
  const fromScripts = run('devops/.env agrees', { 'scripts/tool.js': "const s = setting('TOOL_SECRET');\n" });
  assert.deepStrictEqual(fromScripts, [
    "devops/.env.example:1 TOOL_SECRET (read at scripts/tool.js:1) isn't in it",
    "docs/devops/environment.md:1 TOOL_SECRET (read at scripts/tool.js:1) isn't documented",
  ]);
});

test('services: each service needs a services.md section and a topology node, and nothing else may have one', () => {
  const missing = run('services documented', {
    'docs/specs/services.md': BASE['docs/specs/services.md'].replace('## apk\n', ''),
    'docs/specs/architecture.md': BASE['docs/specs/architecture.md'].replace('        Apk["apk"]\n', ''),
  });
  assert.deepStrictEqual(missing, ['docs/specs/services.md:1 no `## apk` section', 'docs/specs/architecture.md:3 topology diagram has no `apk` node']);
  const stale = run('services documented', {
    'docs/specs/services.md': `${BASE['docs/specs/services.md']}\n## calendar\n`,
    'docs/specs/architecture.md': BASE['docs/specs/architecture.md'].replace('    end', '        Cal["calendar"]\n    end'),
  });
  assert.deepStrictEqual(stale, ['docs/specs/services.md:11 `## calendar` names no service', 'docs/specs/architecture.md:12 topology node `calendar` names no service']);
});

// A Go service on top of BASE, documented everywhere.
const GO = {
  'backend/go/cmd/users/main.go': 'package main\n\nvar url = env.String("DATABASE_URL")\n',
  'backend/go/cmd/users/main_test.go': 'var x = os.Getenv("ONLY_IN_A_TEST")\n',
  'backend/go/internal/users/api/a.go': 'var p = env.Or("PORT", "8001")\n',
  'backend/go/internal/finance/api/a.go': 'var p = env.Or("OTHER_SERVICE", "1")\n',
  'backend/go/internal/platform/otel/otel.go': 'var e = os.Getenv("OTEL_ENDPOINT")\n',
  'docs/users/environment.md': '- **`DATABASE_URL`** — x\n- **`PORT`** — x\n- **`OTEL_ENDPOINT`** — x\n',
  'docs/specs/services.md': `${BASE['docs/specs/services.md']}\n## users\n`,
  'docs/specs/architecture.md': BASE['docs/specs/architecture.md'].replace('    end', '        Users["users"]\n    end'),
};

test('a Go service is found by its folder in cmd/, and passes when it is documented', () => {
  const ctx = context(repo(GO));
  for (const [name, check] of Object.entries(CHECKS)) assert.deepStrictEqual(check(ctx), [], name);
  assert.deepStrictEqual(run('services documented', { ...GO, 'docs/specs/services.md': BASE['docs/specs/services.md'], 'docs/specs/architecture.md': BASE['docs/specs/architecture.md'] }), [
    'docs/specs/services.md:1 no `## users` section',
    'docs/specs/architecture.md:3 topology diagram has no `users` node',
  ]);
});

test("a Go service's variables, platform's too, must be on its environment page, and nothing more", () => {
  const name = "Go services' variables agree";
  assert.deepStrictEqual(run(name, { ...GO, 'docs/users/environment.md': '- **`DATABASE_URL`** — x\n- **`OLD`** — x\n' }), [
    "docs/users/environment.md:1 OTEL_ENDPOINT (read at backend/go/internal/platform/otel/otel.go:1) isn't documented",
    "docs/users/environment.md:1 PORT (read at backend/go/internal/users/api/a.go:1) isn't documented",
    "docs/users/environment.md:2 OLD is documented but users doesn't read it",
  ]);
  assert.deepStrictEqual(run(name, { ...GO, 'docs/users/environment.md': null }), [
    'docs/users/environment.md:1 missing: backend/go/cmd/users has no environment page',
  ]);
});

test("versions: versions.json and CLAUDE.md's Versions list must agree", () => {
  const extra = run('version components agree', { 'version/versions.json': '{ "gateway": "1.0.0", "frontend": "1.0.0", "ntfy": "1.0.0" }' });
  assert.deepStrictEqual(extra, ['CLAUDE.md:3 Versions list lacks `ntfy` (version/versions.json)']);
});

test('plan references fail outside docs/plans/ only', () => {
  const ref = 'tas' + 'k 2.14'; // split, so this file holds no reference itself
  assert.deepStrictEqual(run('no plan references', { 'src/x.js': `// see ${ref}\n`, 'docs/plans/p/plan.md': `- ${ref}\n` }), [
    `src/x.js:1 plan reference "${ref}" — plan progress belongs in docs/plans/ only`,
  ]);
});

test('--changed maps each changed path to its docs, listing optional ones only if present', () => {
  const dir = repo({ 'docs/krakend/environment.md': '' });
  const { docs, unmapped } = docsFor(dir, [
    'backend/.env.example',
    'devops/krakend/krakend.json',
    'devops/ntfy/server.yml',
    'devops/apk/Caddyfile',
    'frontend/src/x.js',
    'frontend/src/lib/jewish-calendar/a.ts',
    'frontend/src/x.spec.js',
    'frontend/app.json',
    'scripts/tool.js',
    'docs/specs/services.md',
    'package.json',
    'backend/go/internal/users/api/a.go',
    'backend/go/internal/platform/httpx/server.go',
  ]);
  const get = (d) => docs.get(d) ?? [];
  assert.deepStrictEqual(get('CLAUDE.md — First run'), ['backend/.env.example']);
  assert.deepStrictEqual(get('docs/specs/services.md — ## gateway'), ['devops/krakend/krakend.json']);
  assert.deepStrictEqual(get('docs/krakend/environment.md'), ['devops/krakend/krakend.json']);
  assert.deepStrictEqual(get('.claude/agents/testing.md'), ['frontend/src/x.spec.js']);
  assert.deepStrictEqual(get('.claude/agents/devops.md'), ['devops/krakend/krakend.json', 'devops/ntfy/server.yml', 'devops/apk/Caddyfile']);
  assert.deepStrictEqual(get('docs/specs/services.md — ## apk'), ['devops/apk/Caddyfile']);
  assert.deepStrictEqual(get('frontend/README.md — APK registry'), ['devops/apk/Caddyfile']);
  assert.deepStrictEqual(get('docs/specs/services.md — ## Calendar maths'), ['frontend/src/lib/jewish-calendar/a.ts']);
  assert.deepStrictEqual(get('frontend/src/lib/jewish-calendar/README.md'), ['frontend/src/lib/jewish-calendar/a.ts']);
  assert.ok(!docs.has('docs/ntfy/environment.md'));
  assert.deepStrictEqual(get('frontend/README.md'), ['frontend/src/x.js', 'frontend/src/lib/jewish-calendar/a.ts', 'frontend/src/x.spec.js', 'frontend/app.json']);
  assert.deepStrictEqual(get('.claude/agents/frontend.md'), ['frontend/src/x.js', 'frontend/src/lib/jewish-calendar/a.ts', 'frontend/src/x.spec.js', 'frontend/app.json']);
  assert.deepStrictEqual(get('CLAUDE.md — Versions, Commands'), ['scripts/tool.js']);
  assert.deepStrictEqual(get('docs/users/environment.md'), ['backend/go/internal/users/api/a.go']);
  assert.deepStrictEqual(get('.claude/agents/backend/backend-go.md'), ['backend/go/internal/users/api/a.go', 'backend/go/internal/platform/httpx/server.go']);
  assert.deepStrictEqual(unmapped, ['package.json']);
});

// ── failing cases the checks above don't exercise yet ───────────────────────

test("versions: an extra component in CLAUDE.md, or no list at all, fails", () => {
  const extra = run('version components agree', { 'CLAUDE.md': BASE['CLAUDE.md'].replace('`frontend`)', '`frontend`, `ntfy`)') });
  assert.deepStrictEqual(extra, ["CLAUDE.md:3 Versions list has `ntfy`, which isn't in version/versions.json"]);
  const noList = run('version components agree', { 'CLAUDE.md': '## Versions\n\nOne per component.\n' });
  assert.deepStrictEqual(noList, ['CLAUDE.md:1 Versions section has no (`component`, …) list']);
});

test('services: a topology section without a mermaid diagram fails', () => {
  assert.deepStrictEqual(run('services documented', { 'docs/specs/architecture.md': '# A\n\n## System topology\n\nNo diagram.\n' }), [
    'docs/specs/architecture.md:3 no mermaid diagram under `## System topology`',
  ]);
});

test('plan references: the bare phrase with no task number fails too', () => {
  const ref = 'plan ' + 'task';
  assert.deepStrictEqual(run('no plan references', { 'README.md': `Done in the ${ref} before.\n` }), [
    `README.md:1 plan reference "${ref}" — plan progress belongs in docs/plans/ only`,
  ]);
});

// ── robustness ──

test('doc paths: the android/ and index.html allowlist entries hide a real missing path', () => {
  assert.deepStrictEqual(run('doc paths exist', { 'README.md': 'Run `devops/android/gone.js`; see `docs/gone/index.html`.\n' }), [
    'README.md:1 path `devops/android/gone.js` doesn\'t exist',
    'README.md:1 path `docs/gone/index.html` doesn\'t exist',
  ]);
});

test('services: a CRLF checkout (Git for Windows autocrlf) still finds the topology diagram', () => {
  assert.deepStrictEqual(run('services documented', { 'docs/specs/architecture.md': BASE['docs/specs/architecture.md'].replace(/\n/g, '\r\n') }), []);
});

test('doc paths: a link with a stray % is reported, not a crash', () => {
  assert.doesNotThrow(() => run('doc paths exist', { 'README.md': '[x](100%.md)\n' }));
});
