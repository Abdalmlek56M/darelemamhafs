// Golden responses: the legacy answer for one case and role, recorded once and kept as the oracle.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const goldenId = (caseId, role) => `${caseId}.${role}`;

export class GoldenStore {
  constructor(dir) {
    this.dir = dir;
  }

  file(id) {
    return join(this.dir, `${id}.json`);
  }

  save(id, record) {
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(this.file(id), JSON.stringify({ schema: 1, id, ...record }, null, 1) + '\n');
  }

  load(id) {
    return existsSync(this.file(id)) ? JSON.parse(readFileSync(this.file(id), 'utf8')) : null;
  }

  ids() {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)).sort();
  }
}
