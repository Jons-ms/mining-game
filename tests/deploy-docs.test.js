'use strict';

// Keeps docs/DEPLOY.md in step with .github/workflows/deploy-firebase.yml. Reads the two files only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8').replace(/\r\n/g, '\n');
const workflow = read('.github', 'workflows', 'deploy-firebase.yml');
const docs = read('docs', 'DEPLOY.md');

const unique = (list) => [...new Set(list)].sort();
const matches = (text, pattern) => unique([...text.matchAll(pattern)].map((match) => match[1]));
const envValue = (name) => workflow.match(new RegExp(`^ +${name}: (\\S+)$`, 'm'))[1];

test('every function list check message of the workflow has a row in the troubleshooting table', () => {
  const messages = matches(workflow, /REASON="((?:DEPLOY_ONLY|The function list check)[^:$(]*)/g).map((text) => text.trim());
  assert.equal(messages.length, 3);
  const rows = docs.split('\n').filter((line) => line.startsWith('| `'));
  for (const message of messages) {
    assert.ok(rows.some((row) => row.startsWith(`| \`${message}`)), `no row for: ${message}`);
  }
});

test('the documented steps are exactly the steps the workflow offers', () => {
  const options = unique(workflow.match(/options:\n((?: +- \S+\n)+)/)[1].match(/[a-z]+(?:-[a-z]+)+|backup/g));
  const table = matches(docs, /^\| `([a-z-]+)`(?: \([^)]*\))? \| `firebase-/gm);
  assert.deepEqual(table, options);
});

test('the guide names every deployed function, repository variable and fixed resource of the workflow', () => {
  const functions = envValue('DEPLOY_ONLY').split(',').map((entry) => entry.replace('functions:', ''));
  const variables = matches(workflow, /vars\.([A-Z_]+)/g);
  const resources = ['PROJECT_ID', 'STORAGE_BUCKET', 'FUNCTIONS_REGION'].map(envValue);
  const cli = workflow.match(/firebase-tools@([\d.]+)/)[1];
  for (const name of [...functions, ...variables, ...resources, cli]) {
    assert.ok(docs.includes(name), `DEPLOY.md does not mention ${name}`);
  }
});
