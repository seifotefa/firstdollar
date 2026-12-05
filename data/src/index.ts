// STUB: returns fixture data. data-agent replaces this with real YouTube + Reddit ingestion.
import type { Signal } from "@contracts/types";
import signals from "@contracts/fixtures/signals.json";

const fixtureSignals = signals as Signal[];

export async function getSignals(niche: string): Promise<Signal[]> {
  return fixtureSignals.filter((s) => s.niche === niche);
}

// Pulls YouTube + Reddit, writes signals, returns count.
export async function ingest(niche: string): Promise<number> {
  return (await getSignals(niche)).length;
}
