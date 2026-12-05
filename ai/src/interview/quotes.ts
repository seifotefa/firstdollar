// Every quote in the profile must appear word for word in profile.interview. The model checks this too.

const tokens = (s: string) => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];

export function sentences(corpus: string): string[] {
  return corpus
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Returns the quote if it is verbatim; otherwise the corpus sentence it most likely came from
 * (if at least 60% of its words match); otherwise null (drop it).
 */
export function verbatim(quote: string | null | undefined, corpus: string): string | null {
  const q = quote?.trim();
  if (!q) return null;
  if (corpus.includes(q)) return q;
  const unquoted = q.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
  if (unquoted && corpus.includes(unquoted)) return unquoted;
  const want = new Set(tokens(q));
  if (!want.size) return null;
  let best: { s: string; score: number } | null = null;
  for (const s of sentences(corpus)) {
    const have = tokens(s);
    const hit = have.filter((t) => want.has(t)).length;
    const score = hit / Math.max(want.size, have.length);
    if (!best || score > best.score) best = { s, score };
  }
  return best && best.score >= 0.6 ? best.s : null;
}

export function verbatimAll(quotes: (string | null | undefined)[], corpus: string): string[] {
  return [...new Set(quotes.map((q) => verbatim(q, corpus)).filter((q): q is string => q !== null))];
}

export function corpusOf(interview: Record<string, string>): string {
  return Object.values(interview).join("\n");
}
