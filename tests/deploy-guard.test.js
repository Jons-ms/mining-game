'use strict';

// Runs the real "Validate the request" script of the guard job in bash, inside a throwaway git repository.
// Only MIN_CODE_SHA is replaced by a commit of that repository. Nothing talks to GitHub, Google or Firebase.
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8').replace(/\r\n/g, '\n');
const workflow = read('.github', 'workflows', 'deploy-firebase.yml');
const MIN = workflow.match(/^ +MIN_CODE_SHA: ([0-9a-f]{40})$/m)[1];

function guardScript() {
  const lines = workflow.split('\n');
  const name = lines.findIndex((line) => line.trim() === '- name: Validate the request');
  const start = lines.findIndex((line, index) => index > name && line.trim() === 'run: |') + 1;
  const indent = lines[start].match(/^ */)[0].length;
  const body = [];
  for (const line of lines.slice(start)) {
    if (line.trim() && line.match(/^ */)[0].length < indent) break;
    body.push(line.slice(indent));
  }
  return body.join('\n');
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-guard-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const git = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim();
const commit = (message) => {
  git('commit', '-q', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
};

// History: bare -> old main (old rules) -> old server-migration -> minimum -> newer. main moves on separately.
git('init', '-q');
const bare = commit('no rules yet');
fs.writeFileSync(path.join(dir, 'firestore.rules'), 'old');
fs.writeFileSync(path.join(dir, 'firebase.json'), '{}');
git('add', '.');
const oldMain = commit('old rules');
const oldServer = commit('server code before the minimum');
const minimum = commit('minimum');
const newer = commit('newer');
git('update-ref', 'refs/remotes/origin/server-migration', newer);
git('checkout', '-q', oldMain);
const mainTip = commit('docs on main');
git('update-ref', 'refs/remotes/origin/main', mainTip);
fs.writeFileSync(path.join(dir, 'guard.sh'), guardScript());

function guard(step, sha, rollback = '', nickname = step.startsWith('admin-') ? 'Ann' : '') {
  const result = spawnSync('bash', ['-e', 'guard.sh'], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH, STEP: step, CONFIRM: step, CODE_SHA: sha, RUN_REF: 'refs/heads/main', ACTOR: 'o', OWNER: 'o',
      REPO: 'o/r', ROLLBACK: rollback, NICKNAME: nickname, MIN_CODE_SHA: minimum, GITHUB_STEP_SUMMARY: path.join(dir, 'summary.md')
    }
  });
  return { status: result.status, output: result.stdout };
}
const accepted = (...args) => {
  const result = guard(...args);
  assert.equal(result.status, 0, `${args.join(' ')}: ${result.output}`);
  return result.output;
};
const refused = (message, ...args) => {
  const result = guard(...args);
  assert.equal(result.status, 1, `${args.join(' ')} was accepted`);
  assert.match(result.output, message);
};

const GUARDED = ['deploy-functions', 'deploy-rules', 'migrate-dry-run', 'migrate-apply', 'admin-dry-run', 'admin-apply', 'lab-open', 'lab-close'];

test('the minimum commit is the one the guide requires', () => {
  assert.equal(MIN, '69a4ff98e4418ed4947538d44573c119bda3965f');
  assert.ok(read('docs', 'DEPLOY.md').includes(MIN));
});

test('production steps accept the minimum commit and newer ones', () => {
  for (const step of GUARDED) {
    accepted(step, minimum);
    accepted(step, newer);
  }
});

test('production steps refuse older commits, including old rules on main and in server-migration', () => {
  for (const step of GUARDED) {
    for (const sha of [oldServer, oldMain, mainTip]) refused(/too old for/, step, sha);
  }
});

test('backup and set-image-cleanup have no minimum', () => {
  accepted('backup', mainTip);
  accepted('set-image-cleanup', oldServer);
});

test('a nickname is needed for the admin steps and refused for every other step', () => {
  for (const step of ['admin-dry-run', 'admin-apply']) refused(/Type the nickname/, step, newer, '', '');
  for (const step of ['backup', 'deploy-functions', 'migrate-apply']) refused(/nickname is only for/, step, newer, '', 'Ann');
});

test('a deliberate rules rollback accepts an old commit of main and says so', () => {
  assert.match(accepted('deploy-rules', mainTip, 'rollback'), /RULES ROLLBACK/);
  accepted('deploy-rules', oldMain, 'rollback');
});

test('rules_rollback cannot be used for anything else', () => {
  refused(/exactly 'rollback'/, 'deploy-rules', mainTip, 'yes');
  for (const step of ['deploy-functions', 'migrate-apply', 'backup']) refused(/only for the deploy-rules step/, step, mainTip, 'rollback');
  refused(/from the history of main/, 'deploy-rules', oldServer, 'rollback');
  refused(/no firestore\.rules/, 'deploy-rules', bare, 'rollback');
});

test('after server-migration is merged into main, a new commit is not a rollback', () => {
  git('checkout', '-q', mainTip);
  git('merge', '-q', '--no-ff', '-m', 'merge server-migration', newer);
  const merged = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', merged);
  accepted('deploy-rules', merged);
  refused(/not a rollback/, 'deploy-rules', merged, 'rollback');
  accepted('deploy-rules', mainTip, 'rollback');
});
