// Every @name in a raw-string SQL block must be bound next to it, and every value bound must be used.
// Source only: no server, no database. Covers the Npgsql repositories of the Meet module, where a
// scope clause once referenced parameters that the method never set (runtime error on first use).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const roots = [join(root, 'src', 'Modules', 'Meet', 'Dar.Modules.Meet', 'Persistence', 'MeetScopeRepository.cs')];

export function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'bin' || name === 'obj' ? [] : walk(full);
    return full.endsWith('.cs') ? [full] : [];
  });
}

// A method starts at an access modifier at four-space indent and ends before the next one.
export function methods(text) {
  const starts = [...text.matchAll(/^ {4}(?:public|private|internal|protected)[^\n]*\(/gm)].map((m) => m.index);
  return starts.map((start, i) => text.slice(start, starts[i + 1] ?? text.length));
}

export function check(text) {
  const problems = [];
  for (const body of methods(text)) {
    const blocks = [...body.matchAll(/"""([\s\S]*?)"""/g)].map((m) => m[1]);
    if (blocks.length === 0) continue;
    const used = new Set(blocks.flatMap((sql) => [...sql.replace(/::[a-z_]+/gi, '').matchAll(/(?<![@\w])@([A-Za-z_]\w*)/g)].map((m) => m[1])));
    const bound = new Set([...body.matchAll(/AddWithValue\(\s*"(\w+)"/g)].map((m) => m[1]));
    const name = body.match(/\b(\w+)\s*\(/)?.[1] ?? '?';
    for (const p of used) if (!bound.has(p)) problems.push(`${name}: SQL uses @${p} but the method never binds it`);
    for (const p of bound) if (!used.has(p)) problems.push(`${name}: binds "${p}" but the SQL never uses it`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const failures = [];
  for (const file of roots) {
    for (const problem of check(readFileSync(file, 'utf8'))) failures.push(`${relative(root, file)}: ${problem}`);
  }
  // The checker itself must see a missing and an unused parameter.
  const sample = `    public async Task<bool> A(Guid id)\n    {\n        var c = new NpgsqlCommand("""\n SELECT 1 WHERE id=@id AND x=@gone\n """, k);\n        c.Parameters.AddWithValue("id", id);\n        c.Parameters.AddWithValue("extra", 1);\n    }\n`;
  if (check(sample).length !== 2) failures.push('self-check: the checker did not report one missing and one unused parameter');
  if (failures.length) {
    for (const failure of failures) console.error('FAIL ' + failure);
    process.exit(1);
  }
  console.log(JSON.stringify({ suite: 'sql-parameter-binding', ok: true }));
}
