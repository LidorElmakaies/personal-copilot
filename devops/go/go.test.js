// Tests of go.js, on the host, no Docker: node --test devops/go/go.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { CHECKS, POSTGRES, dockerRun, inModule } = require('./go.js');

const MODULE = path.resolve(__dirname, '../../backend');

test('go.mod and both Dockerfiles have the same Go version', () => {
  const mod = /^go (\S+)$/m.exec(fs.readFileSync(path.join(MODULE, 'go.mod'), 'utf8'))[1];
  for (const file of [path.join(__dirname, 'Dockerfile'), path.join(MODULE, 'Dockerfile')]) {
    const images = [...fs.readFileSync(file, 'utf8').matchAll(/^FROM golang:([\d.]+)-/gm)].map((m) => m[1]);
    assert.ok(images.length > 0 && images.every((version) => version === mod), `${file}: ${images}`);
  }
});

test('the tests run on the same Postgres as the stack', () => {
  const compose = fs.readFileSync(path.resolve(__dirname, '../postgres/docker-compose.yml'), 'utf8');
  assert.ok(compose.includes(`image: ${POSTGRES}\n`) || compose.includes(`image: ${POSTGRES}\r\n`));
});

test("a service's image build gets only Go code and migrations, never .env", () => {
  const rules = fs.readFileSync(path.join(MODULE, '.dockerignore'), 'utf8').split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
  assert.strictEqual(rules[0], '**');
  assert.deepStrictEqual(rules.filter((line) => line.startsWith('!')), ['!go.mod', '!go.sum', '!**/*.go', '!**/migrations/*.sql']);
});

test('check runs format, go.mod, vet, lint, tests with -race and the vulnerability check', () => {
  assert.deepStrictEqual(Object.keys(CHECKS), ['format', 'go.mod', 'vet', 'lint', 'test', 'vulnerabilities']);
  assert.match(CHECKS.test, /-race .*-tags integration/);
});

test('a check mounts the code read-only; fmt and run can write', () => {
  const mount = (args) => args[args.indexOf('-v') + 1];
  assert.strictEqual(mount(dockerRun(['x'])), `${MODULE}:/src:ro`);
  assert.strictEqual(mount(dockerRun(['x'], { write: true })), `${MODULE}:/src`);
});

test('file paths become paths in the module, from any folder', () => {
  const file = path.join(MODULE, 'users', 'main.go');
  assert.deepStrictEqual(inModule([file]), ['./users/main.go']);
  assert.deepStrictEqual(inModule(['main.go'], path.join(MODULE, 'users')), ['./users/main.go']);
});

test('a file outside the module is refused', () => {
  assert.throws(() => inModule([path.join(MODULE, '..', 'README.md')]), /isn't in backend\//);
});
