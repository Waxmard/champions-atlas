export type HelpTopic =
  | 'regulation'
  | 'custom-rules'
  | 'evs'
  | 'ev-spreads'
  | 'nature'
  | 'atlas-picks'
  | 'benchmarks'
  | 'vp'
  | 'in-game'
  | 'replica'
  | 'current-team'
  | 'share-import';

export interface HelpRow {
  label: string;
  value: string;
  note: string;
}

export const help = $state<{
  open: boolean;
  topic: HelpTopic | null;
  rows: HelpRow[];
}>({
  open: false,
  topic: null,
  rows: [],
});

export function openHelp(
  topic: HelpTopic | null = null,
  rows: HelpRow[] = []
): void {
  help.topic = topic;
  help.rows = rows;
  help.open = true;
}

export function closeHelp(): void {
  help.open = false;
}
