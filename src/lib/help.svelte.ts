export type HelpTopic =
  | 'regulation'
  | 'evs'
  | 'ev-spreads'
  | 'nature'
  | 'atlas-picks'
  | 'vp'
  | 'in-game'
  | 'replica';

export const help = $state<{ open: boolean; topic: HelpTopic | null }>({
  open: false,
  topic: null,
});

export function openHelp(topic: HelpTopic | null = null): void {
  help.topic = topic;
  help.open = true;
}

export function closeHelp(): void {
  help.open = false;
}
