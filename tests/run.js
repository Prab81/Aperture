'use strict';
/* Entry point: node tests/run.js
   Imports every suite in order, runs them, prints a summary table,
   exits non-zero if anything failed so CI can gate on it. */

const path = require('path');
const { runAll, summary, colours } = require('./harness');

const FILES = [
  '01-boot.test.js',
  '02-queue.test.js',
  '03-agents.test.js',
  '04-documents.test.js',
  '05-decision.test.js',
  '06-policy.test.js',
  '07-simulator.test.js',
  '08-a11y.test.js',
  '09-corrections.test.js',
  '10-licensing.test.js',
  '11-auth.test.js',
  '12-api-contract.test.js',
  '13-security.test.js',
  '14-config.test.js'
];

const only = process.argv.slice(2).filter(a => !a.startsWith('-'));
const selected = only.length
  ? FILES.filter(f => only.some(o => f.includes(o)))
  : FILES;

if (!selected.length) {
  console.error('No suites matched: ' + only.join(', '));
  process.exit(1);
}

for (const f of selected) require(path.join(__dirname, f));

console.log('');
console.log(colours.bold('  APERTURE — automated regression suite'));
console.log(colours.dim('  target: mocks/aperture-console.html · runner: jsdom'));

(async () => {
  const result = await runAll();
  const failed = summary(result);
  process.exit(failed ? 1 : 0);
})().catch(err => {
  console.error(colours.red('\n  Runner crashed:\n'), err);
  process.exit(1);
});
