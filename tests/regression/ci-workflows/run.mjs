// Structural check for GitHub workflow files (no dependencies, no database): every job
// is a mapping header on its own line and declares runs-on or uses.
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const directory = '.github/workflows';
let jobs = 0;
for (const file of readdirSync(directory).filter((name) => /\.ya?ml$/.test(name))) {
  const lines = readFileSync(join(directory, file), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  assert.ok(start >= 0, `${file}: no jobs section`);
  let job = null;
  const finish = () => {
    if (job) assert.ok(job.runnable, `${file}: job "${job.name}" has no runs-on/uses`);
  };
  for (const [index, line] of lines.entries()) {
    if (index <= start || /^\s*(#.*)?$/.test(line)) continue;
    if (/^\S/.test(line)) break;
    if (/^  \S/.test(line)) {
      const header = line.match(/^  ([\w-]+):\s*(#.*)?$/);
      assert.ok(header, `${file}:${index + 1}: a job header must be alone on its line: ${line.trim()}`);
      finish();
      job = { name: header[1], runnable: false };
      jobs += 1;
    } else if (job && /^    (runs-on|uses):/.test(line)) {
      job.runnable = true;
    }
  }
  finish();
}
console.log(JSON.stringify({ suite: 'ci-workflows', ok: true, jobs }));
