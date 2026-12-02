// Route catalog: every route of the legacy backend and of the new host, with authorization, tables
// touched and covering tests. Usage:
//   node tests/parity/extract-routes.mjs           write docs/route-catalog.json and .md
//   node tests/parity/extract-routes.mjs --check   fail when the committed files are stale
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalog, renderMarkdown } from './lib/catalog.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const files = { json: join(root, 'docs', 'route-catalog.json'), md: join(root, 'docs', 'route-catalog.md') };

const catalog = buildCatalog(root);
const output = { json: JSON.stringify(catalog, null, 1) + '\n', md: renderMarkdown(catalog) };

if (process.argv.includes('--check')) {
  const stale = Object.keys(files).filter((k) => readFileSync(files[k], 'utf8').replace(/\r\n/g, '\n') !== output[k]);
  if (stale.length) { console.error(`route catalog is stale (${stale.join(', ')}): run node tests/parity/extract-routes.mjs`); process.exit(1); }
  console.log(`route catalog is current: ${catalog.counts.legacy} legacy, ${catalog.counts.new} new`);
} else {
  for (const k of Object.keys(files)) writeFileSync(files[k], output[k]);
  console.log(`wrote docs/route-catalog.{json,md}: ${catalog.counts.legacy} legacy, ${catalog.counts.new} new routes`);
}
