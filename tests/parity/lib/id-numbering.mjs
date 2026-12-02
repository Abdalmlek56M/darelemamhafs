// Gives the ids a write created (not in the shared seed) the same number in both databases, whatever order the rows
// came back in: two rows that differ only by their random ids (a bulk insert) used to swap numbers between hosts.
// An id's number follows a fingerprint of its own row and of the rows that mention it; the fingerprint is refined a few
// rounds so a row that names another new id also carries what that id looks like.
import { createHash } from 'node:crypto';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const ROUNDS = 4;
const hash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 12);

/** `lines`: [{ table, text, own }] where `own` is the row's own id (lower-case) or undefined; `known` the shared ids. */
export function numberNewIds(lines, known) {
  const referrers = new Map();
  for (const [index, line] of lines.entries()) {
    for (const id of new Set([...line.text.matchAll(UUID)].map((m) => m[0].toLowerCase()))) {
      if (known.has(id)) continue;
      if (!referrers.has(id)) referrers.set(id, []);
      referrers.get(id).push(index);
    }
  }
  let labels = new Map([...referrers.keys()].map((id) => [id, '0']));
  for (let round = 0; round < ROUNDS; round++) {
    const next = new Map();
    for (const [id, indexes] of referrers) {
      const views = indexes.map((i) => `${lines[i].table}|${lines[i].own === id ? 'self|' : ''}${lines[i].text.replace(UUID, (m) => {
        const other = m.toLowerCase();
        return other === id ? '@' : known.has(other) ? other : `#${labels.get(other)}`;
      })}`);
      next.set(id, hash(views.sort().join('\n')));
    }
    labels = next;
  }
  const order = [...labels].sort((x, y) => (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));
  return new Map(order.map(([id], position) => [id, position + 1]));
}
