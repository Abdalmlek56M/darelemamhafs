// One current-state block: only docs/00-current-state.md states what production runs;
// the other entry documents point to it (no database, no network).
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

const state = readFileSync('docs/00-current-state.md', 'utf8');
const count = (text, marker) => text.split(marker).length - 1;
assert.equal(count(state, '<!-- current-state:start -->'), 1, 'exactly one current-state block');
assert.equal(count(state, '<!-- current-state:end -->'), 1, 'the current-state block is closed');
const block = state.split('<!-- current-state:start -->')[1].split('<!-- current-state:end -->')[0];
assert.match(block, /`[0-9a-f]{7}`/, 'the block names the production revision');
assert.match(block, /ledger \*\*\d+\/\d+\*\*/, 'the block states the production ledger');

const pointers = ['README.md', 'docs/README.md', 'deepseek.md', 'docs/02-architecture.md',
  'docs/11-deployment.md', 'AGENTS.md'];
// A line that talks about production must not carry its own revision or ledger number.
const claim = /(الإنتاج|إنتاجي|[Pp]roduction|\| Live \|).*(ledger[\s*]*\**\d+|`a823b32`|\b26\/26\b)/;
for (const file of pointers) {
  const offending = readFileSync(file, 'utf8').split(/\r?\n/)
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => claim.test(line) && !/deploy `\d{8}-\d{6}`|منشورة على الإنتاج\*\*:/.test(line));
  assert.deepEqual(offending.map(({ number }) => `${file}:${number}`), [],
    'production state is repeated outside the current-state block');
}
console.log(JSON.stringify({ suite: 'docs-current-state', ok: true, documents: pointers.length }));
