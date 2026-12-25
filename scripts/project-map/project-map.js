// Builds the user's private "Personal Copilot project map" page: the repo's folder tree, and every uncommitted
// change with its diff. Plain Node, Linux and Windows alike; the publishing is done by Claude — see CLAUDE.md's
// "Project map".
//   node scripts/project-map/project-map.js "<what changed>"   → prints the page's path (out/, gitignored: inside the
//   repo so a session may attach it)
// Shows only what git tracks or would track: never .env or other ignored files.
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const repo = path.resolve(__dirname, '..', '..');
const label = process.argv[2] ?? 'snapshot';
const git = (...args) => {
  try {
    return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    return e.stdout ?? ''; // `git diff --no-index` exits 1 when the files differ
  }
};
const MAX_DIFF = 400_000;

const files = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(Boolean);
const changes = [];
for (const line of git('status', '--porcelain', '-uall').split('\n').filter(Boolean)) {
  const code = line.slice(0, 2);
  let p = line.slice(3).trim().replace(/^"|"$/g, '');
  if (p.includes(' -> ')) p = p.split(' -> ')[1];
  let s, d;
  // A new file, against /dev/null: git understands it on Windows too, unlike Node's os.devNull (\\.\nul).
  if (code === '??') [s, d] = ['A', git('diff', '--no-index', '--', '/dev/null', p)];
  else [s, d] = [code.includes('D') ? 'D' : code.includes('A') ? 'A' : 'M', git('diff', 'HEAD', '--', p)];
  if (s === 'D') files.push(p);
  changes.push({ p, s, d: d.length > MAX_DIFF ? '@@ too large to show @@\n' : d });
}

const data = {
  files: [...new Set(files)].sort(),
  notes: JSON.parse(fs.readFileSync(path.join(__dirname, 'notes.json'), 'utf8')),
  changes,
  head: git('log', '-1', '--format=%h %s').trim(),
  label,
};
const blob = JSON.stringify(data).replace(/<\//g, '<\\/');
const out = path.join(__dirname, 'out', 'index.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8').replace('__DATA__', () => blob));
console.log(`${data.files.length} files, ${changes.length} changed`);
console.log(out);
