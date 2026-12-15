import { z } from 'zod';
import { readJson, writeJson } from './storage-json.ts';

export const battleFormats = ['doubles', 'singles'] as const;
export type BattleFormat = (typeof battleFormats)[number];
interface BattleFormatSetting {
  format: BattleFormat;
  at: number;
}

export const battleFormatKey = 'champions-atlas:battle-format:v1';

export const teamFormat = (team: { format?: unknown }): BattleFormat =>
  team.format === 'singles' ? 'singles' : 'doubles';

const settingSchema = z.object({
  format: z.enum(battleFormats),
  at: z.number(),
});

export function parseBattleFormat(value: unknown): BattleFormatSetting {
  return settingSchema.parse(value);
}

export function readBattleFormat(
  storage: Pick<Storage, 'getItem'>
): BattleFormatSetting {
  return readJson(storage, battleFormatKey, parseBattleFormat, {
    format: 'doubles',
    at: 0,
  });
}

export function writeBattleFormat(
  storage: Pick<Storage, 'setItem'>,
  setting: BattleFormatSetting
): void {
  writeJson(storage, battleFormatKey, setting);
}

export const newestBattleFormat = (
  remote: BattleFormatSetting | null,
  local: BattleFormatSetting
): BattleFormatSetting => (remote && remote.at >= local.at ? remote : local);
