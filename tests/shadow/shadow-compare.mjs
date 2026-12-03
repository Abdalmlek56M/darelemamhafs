#!/usr/bin/env node
// Shadow compare: replays a recorded list of READ requests against the legacy host and the new host and diffs the answers.
// Only GET is ever sent (anything else in the list is refused), so it is safe on production once the owner agrees.
// usage: node tests/shadow/shadow-compare.mjs --legacy http://127.0.0.1:6180 --new http://127.0.0.1:6181 --list tests/shadow/reads.sample.txt
// The session cookie comes from the DAR_SHADOW_COOKIE variable ("name=value"), never from an argument, and is never printed.
import { readFileSync } from 'node:fs';
import { ShadowCompare, parseList, report } from './lib/shadow.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, v, i, all) => (v.startsWith('--') ? [...pairs, [v.slice(2), all[i + 1]]] : pairs), []));
for (const need of ['legacy', 'new', 'list']) if (!args[need]) { console.error(`missing --${need}`); process.exit(2); }
const requests = parseList(readFileSync(args.list, 'utf8'));
const shadow = new ShadowCompare({ legacy: args.legacy, modern: args.new, cookie: process.env.DAR_SHADOW_COOKIE ?? '', ignore: (args.ignore ?? '').split(',').filter(Boolean) });
const results = await shadow.run(requests);
const { text, ok } = report(results);
console.log(text);
process.exit(ok ? 0 : 1);
