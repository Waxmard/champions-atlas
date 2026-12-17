import type { BattleFormat } from './battle-format.ts';
import { setBattleFormat } from './catalog-runtime.svelte.ts';
import { notify } from './notifications.ts';
import { syncProfile } from './sync.svelte.ts';

export function switchBattleFormat(format: BattleFormat): boolean {
  if (!setBattleFormat(format)) {
    notify('Battle format could not be saved on this device.');
    return false;
  }
  void syncProfile();
  notify(
    format === 'singles' ? 'Switched to Singles.' : 'Switched to Doubles.'
  );
  return true;
}
