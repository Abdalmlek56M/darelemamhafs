// The shadow compare engine with two fake hosts: equal answers pass, one different cent is reported, writes are refused, the cookie is sent.
import { createServer } from 'node:http';
import { ShadowCompare, parseList, report } from '../../shadow/lib/shadow.mjs';

const failures = [];
const expect = (condition, message) => { if (!condition) failures.push(message); };
const seen = [];
const host = (payload) => new Promise((resolve) => {
  const server = createServer((req, res) => {
    seen.push({ method: req.method, cookie: req.headers.cookie });
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(payload(req.url)));
  }).listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
});
const legacy = await host((url) => ({ url, amount: '120.00', generatedAt: Math.random() }));
const same = await host((url) => ({ url, amount: '120.00', generatedAt: Math.random() }));
const off = await host((url) => ({ url, amount: '120.01', generatedAt: 1 }));

const list = parseList('# c\nGET /api/payments\n\nGET /api/charges?x=1');
expect(list.length === 2 && list[1].path === '/api/charges?x=1', 'the read list was not parsed');
for (const bad of ['POST /api/payments', 'DELETE /api/x', 'nonsense']) {
  let refused = false;
  try { parseList(bad); } catch { refused = true; }
  expect(refused, `"${bad}" was accepted in a read list`);
}

const ok = await new ShadowCompare({ legacy: legacy.base, modern: same.base, cookie: 'sid=abc', ignore: ['generatedAt'] }).run(list);
expect(report(ok).ok, `equal hosts reported a diff: ${report(ok).text}`);
const wrong = await new ShadowCompare({ legacy: legacy.base, modern: off.base, ignore: ['generatedAt'] }).run(list);
expect(!report(wrong).ok && /body\.amount \[value\] expected "120.00" actual "120.01"/.test(report(wrong).text), 'one cent more was not reported');
const noIgnore = await new ShadowCompare({ legacy: legacy.base, modern: same.base }).run(list);
expect(!report(noIgnore).ok, 'a changing field was not reported when not ignored');
expect(seen.every((s) => s.method === 'GET'), 'a non-GET request was sent');
expect(seen.some((s) => s.cookie === 'sid=abc'), 'the cookie was not sent');
for (const h of [legacy, same, off]) h.server.close();

if (failures.length) { for (const f of failures) console.error(`FAIL ${f}`); process.exit(1); }
console.log('shadow-compare PASS');
