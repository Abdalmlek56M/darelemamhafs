// The engine of the shadow compare (tests/shadow/shadow-compare.mjs): parse a list of reads, send each to both hosts, diff.
import { compareResponses, describeDiff } from '../../parity/lib/compare.mjs';

/** One request per line: "GET /api/path?query"; blank lines and # comments are skipped. Anything but GET is refused. */
export function parseList(text) {
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#')).map((line) => {
    const match = /^(\S+)\s+(\/\S*)$/.exec(line);
    if (!match) throw new Error(`bad line in the read list: ${line}`);
    if (match[1].toUpperCase() !== 'GET') throw new Error(`shadow compare only replays reads, refused: ${line}`);
    return { path: match[2] };
  });
}

const stripKeys = (value, names) => {
  if (Array.isArray(value)) return value.map((v) => stripKeys(v, names));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([k]) => !names.includes(k)).map(([k, v]) => [k, stripKeys(v, names)]));
  return value;
};

export class ShadowCompare {
  /** `ignore` lists JSON keys that legitimately differ per request (a generation time, say). */
  constructor({ legacy, modern, cookie = '', ignore = [], fetchImpl = fetch }) {
    Object.assign(this, { legacy, modern, cookie, ignore, fetchImpl });
  }

  async read(base, path) {
    const response = await this.fetchImpl(base + path, { method: 'GET', redirect: 'manual', headers: this.cookie ? { cookie: this.cookie } : {} });
    const text = await response.text();
    let body = text;
    try { body = stripKeys(JSON.parse(text), this.ignore); } catch { /* not JSON: compared as text */ }
    return { status: response.status, headers: {}, body };
  }

  async run(requests) {
    const results = [];
    for (const { path } of requests) {
      const [a, b] = [await this.read(this.legacy, path), await this.read(this.modern, path)];
      results.push({ path, status: [a.status, b.status], diffs: compareResponses(a, b) });
    }
    return results;
  }
}

/** { text, ok }: one line per request, the differences under the ones that differ. */
export function report(results) {
  const lines = results.flatMap((r) => [`${r.diffs.length ? 'DIFF' : 'ok  '} ${r.status.join('/')} ${r.path}`, ...r.diffs.slice(0, 5).map((d) => `     ${describeDiff(d)}`)]);
  const bad = results.filter((r) => r.diffs.length).length;
  lines.push(`${results.length} reads, ${bad} differ`);
  return { text: lines.join('\n'), ok: bad === 0 };
}
