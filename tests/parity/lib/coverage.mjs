// Which test suites and which frontend files mention a route (plain text match of the path).
const SEGMENT = String.raw`(?:\$\{[^}]*\}|[^/\s'"` + '`' + String.raw`?#$]+)`;

/** Regular expression that finds `path` in a source text, with every {parameter} as a wildcard segment. */
export function pathPattern(path) {
  const body = path.split('/').map((part) => (part.startsWith('{') ? SEGMENT : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/');
  return new RegExp(body + String.raw`(?![\w/-])`);
}

/** Short name of the test that owns a file: `regression/<suite>`, or `<project>/<file>`. */
export function suiteName(path) {
  const parts = path.split('/');
  if (parts[1] === 'regression') return `regression/${parts[2]}`;
  if (parts[1]?.startsWith('Dar.')) return `${parts[1]}/${parts.at(-1).replace(/\.\w+$/, '')}`;
  return parts.slice(0, 2).join('/');
}

/** { tests: [suite names], frontend: [file paths] } for one route path. */
export function coverageOf(path, testSources, frontendSources) {
  const pattern = pathPattern(path);
  const tests = new Set(testSources.filter((s) => pattern.test(s.text)).map((s) => suiteName(s.path)));
  const frontend = frontendSources.filter((s) => pattern.test(s.text)).map((s) => s.path);
  return { tests: [...tests].sort(), frontend: frontend.sort() };
}
