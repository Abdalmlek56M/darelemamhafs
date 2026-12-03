// Money as whole cents (BigInt): amounts arrive as text ("120.50") and never pass through a floating point number.
/** "120.5" -> 12050n, "-3" -> -300n, "0" -> 0n. Throws on anything that is not a decimal number with at most two decimals. */
export function toCents(text) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(text).trim());
  if (!match) throw new Error(`not a money amount: ${text}`);
  const cents = BigInt(match[2]) * 100n + BigInt((match[3] ?? '').padEnd(2, '0') || '0');
  return match[1] ? -cents : cents;
}

/** 12050n -> "120.50". */
export function fromCents(cents) {
  const sign = cents < 0n ? '-' : '';
  const abs = cents < 0n ? -cents : cents;
  return `${sign}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}

export const sumCents = (texts) => texts.reduce((total, text) => total + toCents(text), 0n);
