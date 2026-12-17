import { battleFormats, type BattleFormat } from './battle-format.ts';
import { readJson, writeJson } from './storage-json.ts';

const notificationSettingsKey = 'champions-atlas:notifications:v1';

export interface NotificationSettings {
  newTeams: boolean;
  newTeamsWithoutEvs: boolean;
  pokemon: string[];
  pokemonWithoutEvs: boolean;
  doubles: boolean;
  singles: boolean;
}

export function readNotificationSettings(
  storage: Pick<Storage, 'getItem'>
): NotificationSettings {
  const stored = readJson<Record<string, unknown>>(
    storage,
    notificationSettingsKey,
    (value) =>
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)
        : {},
    {}
  );
  return {
    newTeams: stored.newTeams !== false,
    newTeamsWithoutEvs: stored.newTeamsWithoutEvs !== false,
    pokemon: Array.isArray(stored.pokemon)
      ? stored.pokemon.filter(
          (name): name is string => typeof name === 'string' && name !== ''
        )
      : [],
    pokemonWithoutEvs: stored.pokemonWithoutEvs !== false,
    doubles: stored.doubles !== false,
    singles: stored.singles !== false,
  };
}

export function tappedDestination(path: string): {
  path: string;
  format: BattleFormat | null;
} {
  if (!path.startsWith('?')) return { path, format: null };
  const params = new URLSearchParams(path.slice(1));
  const format =
    battleFormats.find((value) => value === params.get('format')) ?? null;
  params.delete('format');
  return { path: `?${params}`, format };
}

export function writeNotificationSettings(
  storage: Pick<Storage, 'setItem'>,
  settings: NotificationSettings
): void {
  writeJson(storage, notificationSettingsKey, settings);
}
