// Structural comparison of two normalized responses. Returns a list of differences, empty when they match.
const kindOf = (value) => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);

function walkArray(expected, actual, path, shapeOnly, out) {
  if (expected.length !== actual.length && !shapeOnly) out.push({ path, kind: 'length', expected: expected.length, actual: actual.length });
  const common = shapeOnly ? Math.min(1, expected.length, actual.length) : Math.min(expected.length, actual.length);
  for (let i = 0; i < common; i++) walk(expected[i], actual[i], `${path}[${shapeOnly ? '' : i}]`, shapeOnly, out);
}

function walkObject(expected, actual, path, shapeOnly, out) {
  for (const key of Object.keys(expected)) {
    if (!(key in actual)) out.push({ path: `${path}.${key}`, kind: 'missing', expected: kindOf(expected[key]) });
    else walk(expected[key], actual[key], `${path}.${key}`, shapeOnly, out);
  }
  for (const key of Object.keys(actual)) {
    if (!(key in expected)) out.push({ path: `${path}.${key}`, kind: 'extra', actual: kindOf(actual[key]) });
  }
}

function walk(expected, actual, path, shapeOnly, out) {
  const a = kindOf(expected);
  const b = kindOf(actual);
  if (a !== b) out.push({ path, kind: 'type', expected: a, actual: b });
  else if (a === 'array') walkArray(expected, actual, path, shapeOnly, out);
  else if (a === 'object') walkObject(expected, actual, path, shapeOnly, out);
  else if (!shapeOnly && expected !== actual) out.push({ path, kind: 'value', expected, actual });
}

function compareHeaders(expected, actual, names, out) {
  for (const name of names ?? Object.keys(expected)) {
    const want = JSON.stringify(expected[name] ?? null);
    if (want !== JSON.stringify(actual[name] ?? null)) {
      out.push({ path: `header:${name}`, kind: 'value', expected: expected[name] ?? null, actual: actual[name] ?? null });
    }
  }
}

/** Differences between `expected` and `actual` ({ status, headers, body }); `shapeOnly` ignores scalar values and array lengths. */
export function compareResponses(expected, actual, { shapeOnly = false, headerNames = null } = {}) {
  const diffs = [];
  if (expected.status !== actual.status) diffs.push({ path: 'status', kind: 'value', expected: expected.status, actual: actual.status });
  compareHeaders(expected.headers, actual.headers, headerNames, diffs);
  walk(expected.body, actual.body, 'body', shapeOnly, diffs);
  return diffs;
}

/** One line per difference, for reports. */
export function describeDiff(diff) {
  const parts = [`${diff.path} [${diff.kind}]`];
  if ('expected' in diff) parts.push(`expected ${JSON.stringify(diff.expected)}`);
  if ('actual' in diff) parts.push(`actual ${JSON.stringify(diff.actual)}`);
  return parts.join(' ');
}

/** Differences between any two plain values (used by the session parity run, whose steps are not single responses). */
export function diffValues(expected, actual) {
  const out = [];
  walk(expected, actual, '$', false, out);
  return out;
}
