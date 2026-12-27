'use strict';

// Runs the real "Run the step" script of .github/workflows/deploy-firebase.yml in bash, with `node` and `firebase`
// replaced by stubs. Nothing talks to Google or Firebase.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'deploy-firebase.yml'), 'utf8');

// The block scalar of the step "Run the step", without its YAML indentation.
function runScript() {
  const lines = workflow.split(/\r?\n/);
  const name = lines.findIndex((line) => line.trim() === '- name: Run the step');
  assert.ok(name >= 0, 'step "Run the step" not found');
  const start = lines.findIndex((line, index) => index > name && line.trim() === 'run: |') + 1;
  const indent = lines[start].match(/^ */)[0].length;
  const body = [];
  for (const line of lines.slice(start)) {
    if (line.trim() && line.match(/^ */)[0].length < indent) break;
    body.push(line.slice(indent));
  }
  return body.join('\n');
}

const DEPLOY_ONLY = 'functions:initPlayer,functions:hourlyPodium';
const SUMMARY = [
  'Cloud Functions exported by functions/index.js (2): hourlyPodium, initPlayer',
  'Functions listed in DEPLOY_ONLY (2): hourlyPodium, initPlayer'
];

// Executes the deploy-functions step. `check` is what the stubbed check script prints and returns.
function deploy(check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-step-'));
  try {
    const stub = (name, body) => fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'stdout.txt'), check.stdout || '');
    fs.writeFileSync(path.join(dir, 'stderr.txt'), check.stderr || '');
    stub('node', `echo "node $*" >> "${dir}/calls"\ncat "${dir}/stdout.txt"\ncat "${dir}/stderr.txt" >&2\nexit ${check.status}`);
    stub('firebase', `echo "firebase $*" >> "${dir}/calls"`);
    fs.writeFileSync(path.join(dir, 'step.sh'), runScript());
    // The same shell options GitHub Actions uses for a run step without an explicit shell.
    const result = spawnSync('bash', ['-e', path.join(dir, 'step.sh')], {
      encoding: 'utf8',
      env: { PATH: `${dir}:${process.env.PATH}`, STEP: 'deploy-functions', DEPLOY_ONLY, PROJECT_ID: 'test-project' }
    });
    const calls = fs.readFileSync(path.join(dir, 'calls'), 'utf8').trim().split('\n');
    const errors = result.stdout.split('\n').filter((line) => line.startsWith('::error::'));
    return { status: result.status, output: result.stdout, calls, errors };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const CHECK_CALL = `node scripts/check-deploy-functions.js ${DEPLOY_ONLY}`;
const failed = (lines) => ({ status: 1, stdout: [...SUMMARY, ...lines].join('\n') + '\n' });

// A failed check must stop the step with exactly one annotation and without any Firebase command.
function assertStopped(result) {
  assert.equal(result.status, 1);
  assert.deepEqual(result.calls, [CHECK_CALL]);
  assert.equal(result.errors.length, 1);
  return result.errors[0];
}

test('a passing check keeps the same deploy commands', () => {
  const result = deploy({ status: 0, stdout: [...SUMMARY, 'OK: the lists are identical.'].join('\n') + '\n' });
  assert.equal(result.status, 0);
  assert.deepEqual(result.errors, []);
  assert.match(result.output, /OK: the lists are identical\./);
  assert.deepEqual(result.calls, [
    CHECK_CALL,
    'firebase functions:list --project test-project --non-interactive',
    `firebase deploy --only ${DEPLOY_ONLY} --project test-project --non-interactive`
  ]);
});

test('a function missing from DEPLOY_ONLY is reported as a mismatch, with its name', () => {
  const result = deploy(failed(['ERROR: exported by the code but missing from DEPLOY_ONLY (they would NOT be deployed): heartbeat']));
  const error = assertStopped(result);
  assert.match(error, /^::error::DEPLOY_ONLY does not match .*missing from DEPLOY_ONLY.*heartbeat/);
});

test('a listed function that the code does not export is reported as a mismatch', () => {
  const error = assertStopped(deploy(failed(['ERROR: listed in DEPLOY_ONLY but not exported by the code: ghost'])));
  assert.match(error, /^::error::DEPLOY_ONLY does not match .*not exported by the code: ghost/);
});

test('another problem found by the check is quoted and not called a mismatch', () => {
  const error = assertStopped(deploy(failed(['ERROR: DEPLOY_ONLY lists a function twice: initPlayer', 'ERROR: functions/index.js exports function groups, which this check does not support: admin'])));
  assert.match(error, /^::error::The function list check failed: .*twice: initPlayer;.*function groups.*admin$/);
  assert.doesNotMatch(error, /does not match/);
});

test('a crash while loading the code shows the real error (the 27.11 failure)', () => {
  const result = deploy({
    status: 1,
    stderr: [
      '/work/functions/node_modules/firebase-admin/lib/app/credential-internal.js:496',
      "    throw new error_1.FirebaseAppError(code, 'Invalid contents in the credentials file');",
      '    ^',
      '',
      'FirebaseAppError: Invalid contents in the credentials file',
      '    at credentialFromFile (credential-internal.js:496:11)'
    ].join('\n') + '\n'
  });
  const error = assertStopped(result);
  assert.equal(error, '::error::The function list check could not run (exit code 1): FirebaseAppError: Invalid contents in the credentials file. The lists were not compared.');
  assert.match(result.output, /at credentialFromFile/); // the full trace stays in the log
});

test('Node errors with a code are recognised and "%" is escaped in the annotation', () => {
  const error = assertStopped(deploy({ status: 1, stderr: 'Error [ERR_REQUIRE_ESM]: bad 100% module\n' }));
  assert.match(error, /Error \[ERR_REQUIRE_ESM\]: bad 100%25 module\./);
});

test('a failure without a recognisable message reports the exit code', () => {
  const error = assertStopped(deploy({ status: 134 }));
  assert.match(error, /could not run \(exit code 134\): see the output above\. The lists were not compared\./);
});

test('the "Error [Name]:" form of a crash is recognised too', () => {
  const error = assertStopped(deploy({ status: 1, stderr: 'Error [FirebaseAppError]: Invalid contents\n    at x (a.js:1:1)\n' }));
  assert.match(error, /Error \[FirebaseAppError\]: Invalid contents\. The lists were not compared\./);
});

test('the admin steps pass the nickname as one argument, and only admin-apply writes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-step-'));
  try {
    fs.writeFileSync(path.join(dir, 'node'), '#!/bin/sh\nprintf "[%s]" "$@"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'step.sh'), runScript());
    const step = (name) => spawnSync('bash', ['-e', path.join(dir, 'step.sh')], {
      encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, STEP: name, NICKNAME: 'A b"; $(id)', PROJECT_ID: 'test-project' }
    }).stdout;
    const call = '[scripts/admin-account.js][--nickname][A b"; $(id)]';
    assert.equal(step('admin-dry-run'), call);
    assert.equal(step('admin-apply'), `${call}[--apply]`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('lab-open and lab-close run the one script, each with its own word', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-step-'));
  try {
    fs.writeFileSync(path.join(dir, 'node'), '#!/bin/sh\nprintf "[%s]" "$@"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'step.sh'), runScript());
    const step = (name) => spawnSync('bash', ['-e', path.join(dir, 'step.sh')], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, STEP: name } }).stdout;
    assert.equal(step('lab-open'), '[scripts/lab-access.js][--open]');
    assert.equal(step('lab-close'), '[scripts/lab-access.js][--close]');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // They write Firestore data, so: the account that may, after the server tests.
  assert.match(workflow, /service_account: .*startsWith\(inputs\.action, 'lab'\)\) && vars\.GCP_MIGRATOR_SA/);
  assert.equal(workflow.match(/if: .*startsWith\(env\.STEP, 'lab'\)/g).length, 2);
});
