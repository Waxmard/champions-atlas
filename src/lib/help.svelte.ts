export type HelpTopic =
  | 'regulation'
  | 'evs'
  | 'ev-spreads'
  | 'nature'
  | 'atlas-picks'
  | 'vp'
  | 'in-game'
  | 'replica';

export interface HelpRow {
  label: string;
  value: string;
  notes: string[];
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
