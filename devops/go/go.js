// Go for backend/go, in Docker: nothing but Docker is needed on the host. Linux and Windows alike.
//
//   node devops/go/go.js check             every check, at the same time; exits 1 if any fails
//   node devops/go/go.js fmt [file ...]    gofmt the files, or the whole module (the commit hook runs it)
//   node devops/go/go.js run <command ...> any command in the module: run go mod tidy, run go test ./internal/…
//
// Tests: node --test devops/go/go.test.js
'use strict';
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const MODULE = path.resolve(__dirname, '../../backend/go');
const IMAGE = 'personal-copilot-go';
// The stack's version (go.test.js compares them).
const POSTGRES = 'postgres:16-alpine';

const CHECKS = {
  format: 'out=$(gofmt -d .) && [ -z "$out" ] || { echo "$out"; echo "fix: node devops/go/go.js fmt"; exit 1; }',
  'go.mod': 'go mod tidy -diff',
  vet: 'go vet -tags integration ./...',
  lint: 'golangci-lint run',
  test: 'go test -race -shuffle=on -tags integration ./...', // with a Postgres of its own
  vulnerabilities: 'govulncheck ./...',
};

/** `docker run` arguments for a command in the module; `write` lets it change the files. */
function dockerRun(command, { write = false, options = [] } = {}) {
  return [
    'run', '--rm',
    // Linux: write as you, not root. Docker Desktop (Windows) maps ownership itself.
    ...(process.getuid ? ['--user', `${process.getuid()}:${process.getgid()}`] : []),
    '-v', `${MODULE}:/src${write ? '' : ':ro'}`,
    '-v', 'pc-go-cache:/cache',
    ...options,
    IMAGE, ...command,
  ];
}

/** Host paths as paths inside the module, with `/`. Refuses one outside it. */
function inModule(files, from = process.cwd(), module = MODULE) {
  return files.map((f) => {
    const rel = path.relative(module, path.resolve(from, f));
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`${f} isn't in backend/go`);
    return `./${rel.split(path.sep).join('/')}`;
  });
}

function docker(args, options) {
  const r = spawnSync('docker', args, options);
  if (r.error) throw r.error;
  return r.status ?? 1;
}

const build = () => {
  if (docker(['build', '-q', '-t', IMAGE, __dirname], { stdio: ['ignore', 'ignore', 'inherit'] }) !== 0) {
    throw new Error("can't build the Go image: is Docker running?");
  }
};

/** Runs `use` with the `docker run` options that put a container beside an empty Postgres, then removes it. */
async function withPostgres(use) {
  const name = `pc-go-test-${process.pid}`;
  const quiet = { stdio: ['ignore', 'ignore', 'inherit'] };
  const remove = () => docker(['rm', '-f', '-v', name], { stdio: 'ignore' });
  const interrupted = () => { remove(); process.exit(130); };
  process.once('SIGINT', interrupted);
  try {
    if (docker(['run', '-d', '--rm', '--name', name, '--tmpfs', '/var/lib/postgresql/data', '-e', 'POSTGRES_PASSWORD=test', POSTGRES], quiet) !== 0) {
      throw new Error("can't start the tests' Postgres");
    }
    // Over TCP: while it sets itself up, Postgres answers on its socket only.
    const ready = 'for i in $(seq 100); do pg_isready -q -h 127.0.0.1 && exit 0; sleep 0.2; done; exit 1';
    if (docker(['exec', name, 'sh', '-c', ready], quiet) !== 0) throw new Error("the tests' Postgres didn't start");
    return await use(['--network', `container:${name}`, '-e', 'TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:5432/postgres']);
  } finally {
    process.off('SIGINT', interrupted);
    remove();
  }
}

/** One check's { name, ok, output, seconds }. */
function runCheck(name, options) {
  return new Promise((resolve) => {
    const started = Date.now();
    let output = '';
    const child = spawn('docker', dockerRun(['sh', '-c', CHECKS[name]], { options }));
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    const done = (ok) => resolve({ name, ok, output, seconds: Math.round((Date.now() - started) / 1000) });
    child.on('error', (e) => { output += e.message; done(false); });
    child.on('close', (code) => done(code === 0));
  });
}

async function check() {
  const results = await withPostgres((beside) =>
    Promise.all(Object.keys(CHECKS).map((name) => runCheck(name, name === 'test' ? beside : []))));
  for (const r of results.filter((x) => !x.ok)) console.log(`── ${r.name}\n${r.output.trim()}\n`);
  for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name} (${r.seconds}s)`);
  return results.every((r) => r.ok) ? 0 : 1;
}

async function main([command, ...args]) {
  if (!['check', 'fmt', 'run'].includes(command) || (command === 'run' && !args.length)) {
    console.error('usage: node devops/go/go.js check | fmt [file ...] | run <command ...>');
    return 2;
  }
  const files = command === 'fmt' ? inModule(args) : [];
  build();
  if (command === 'check') return check();
  const inside = command === 'fmt' ? ['gofmt', '-l', '-w', ...(files.length ? files : ['.'])] : args;
  return docker(dockerRun(inside, { write: true }), { stdio: 'inherit' });
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e) => { console.error(e.message); process.exitCode = 1; },
  );
}

module.exports = { CHECKS, POSTGRES, dockerRun, inModule };
