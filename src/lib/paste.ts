import {
  megaStoneTargets,
  normalize,
  type Member,
  type Team,
} from './catalog.ts';

export const CHAMPIONS_STATS = [
  'HP',
  'Atk',
  'Def',
  'SpA',
  'SpD',
  'Spe',
] as const;
export type ChampionsStat = (typeof CHAMPIONS_STATS)[number];
export type ChampionsSpread = Record<ChampionsStat, number>;

export function parseChampionsSpread(
  spread: string | null
): ChampionsSpread | null {
  const values = Object.fromEntries(
    CHAMPIONS_STATS.map((stat) => [stat, 0])
  ) as ChampionsSpread;
  if (!spread?.trim()) return values;
  const seen = new Set<ChampionsStat>();
  for (const part of spread.split('/')) {
    const match = /^(\d+)\s+(HP|Atk|Def|SpA|SpD|Spe)$/i.exec(part.trim());
    const stat = CHAMPIONS_STATS.find(
      (candidate) => candidate.toLowerCase() === match?.[2].toLowerCase()
    );
    const value = Number(match?.[1]);
    if (!stat || seen.has(stat) || !Number.isInteger(value) || value > 32)
      return null;
    seen.add(stat);
    values[stat] = value;
  }
  return values;
}

export const formatChampionsSpread = (spread: ChampionsSpread) =>
  CHAMPIONS_STATS.filter((stat) => spread[stat] > 0)
    .map((stat) => `${spread[stat]} ${stat}`)
    .join(' / ');

export const championsSpreadTotal = (spread: ChampionsSpread) =>
  CHAMPIONS_STATS.reduce((total, stat) => total + spread[stat], 0);

export function balanceChampionsStat(
  values: ChampionsSpread,
  stat: ChampionsStat
): ChampionsSpread {
  return {
    ...values,
    [stat]: Math.max(
      0,
      Math.min(32, values[stat] + 66 - championsSpreadTotal(values))
    ),
  };
}

export const isCompleteSpread = (
  spread: ChampionsSpread | null
): spread is ChampionsSpread =>
  !!spread &&
  championsSpreadTotal(spread) === 66 &&
  CHAMPIONS_STATS.every(
    (stat) =>
      Number.isInteger(spread[stat]) && spread[stat] >= 0 && spread[stat] <= 32
  );

export const hasCompleteEvs = (team: Pick<Team, 'members'>) =>
  team.members.length === 6 &&
  team.members.every((member) =>
    isCompleteSpread(parseChampionsSpread(member.spread))
  );

export const NATURES = [
  'Adamant',
  'Bashful',
  'Bold',
  'Brave',
  'Calm',
  'Careful',
  'Docile',
  'Gentle',
  'Hardy',
  'Hasty',
  'Impish',
  'Jolly',
  'Lax',
  'Lonely',
  'Mild',
  'Modest',
  'Naive',
  'Naughty',
  'Quiet',
  'Quirky',
  'Rash',
  'Relaxed',
  'Sassy',
  'Serious',
  'Timid',
] as const;
export type Nature = (typeof NATURES)[number];
export const canonicalNature = (nature: string | null) =>
  NATURES.find((name) => normalize(name) === normalize(nature ?? ''));

type NatureEffect = { raised: ChampionsStat; lowered: ChampionsStat };

const NATURE_EFFECTS: Record<Nature, NatureEffect | null> = {
  Adamant: { raised: 'Atk', lowered: 'SpA' },
  Bashful: null,
  Bold: { raised: 'Def', lowered: 'Atk' },
  Brave: { raised: 'Atk', lowered: 'Spe' },
  Calm: { raised: 'SpD', lowered: 'Atk' },
  Careful: { raised: 'SpD', lowered: 'SpA' },
  Docile: null,
  Gentle: { raised: 'SpD', lowered: 'Def' },
  Hardy: null,
  Hasty: { raised: 'Spe', lowered: 'Def' },
  Impish: { raised: 'Def', lowered: 'SpA' },
  Jolly: { raised: 'Spe', lowered: 'SpA' },
  Lax: { raised: 'Def', lowered: 'SpD' },
  Lonely: { raised: 'Atk', lowered: 'Def' },
  Mild: { raised: 'SpA', lowered: 'Def' },
  Modest: { raised: 'SpA', lowered: 'Atk' },
  Naive: { raised: 'Spe', lowered: 'SpD' },
  Naughty: { raised: 'Atk', lowered: 'SpD' },
  Quiet: { raised: 'SpA', lowered: 'Spe' },
  Quirky: null,
  Rash: { raised: 'SpA', lowered: 'SpD' },
  Relaxed: { raised: 'Def', lowered: 'Spe' },
  Sassy: { raised: 'SpD', lowered: 'Spe' },
  Serious: null,
  Timid: { raised: 'Spe', lowered: 'Atk' },
};

export function natureEffect(
  nature: string | null | undefined
): NatureEffect | null {
  const name = NATURES.find(
    (candidate) => candidate.toLowerCase() === nature?.trim().toLowerCase()
  );
  return name ? NATURE_EFFECTS[name] : null;
}

export function normalizeSpread(spread: string | null): string | null {
  if (!spread) return null;
  const parts = spread
    .split('/')
    .map((part) => part.trim())
    .map((part) => {
      const match = /^(\d+)\s+([A-Za-z]+)$/.exec(part);
      return match ? { value: Number(match[1]), stat: match[2] } : null;
    })
    .filter((entry): entry is { value: number; stat: string } =>
      Boolean(entry)
    );
  if (!parts.length) return spread.trim();
  const isTraditional = parts.some((entry) => entry.value > 32);
  return parts
    .map((entry) => ({
      ...entry,
      value: isTraditional
        ? Math.min(32, Math.floor((entry.value + 4) / 8))
        : entry.value,
    }))
    .filter((entry) => entry.value > 0)
    .map((entry) => `${entry.value} ${entry.stat}`)
    .join(' / ');
}

export function normalizeSet(set: string): string {
  return set
    .split(/\r?\n/)
    .filter((line) => !/^(?:IVs|Level|Tera Type):/.test(line.trim()))
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('EVs:')) {
        const spread = trimmed.slice(4).trim();
        const normalized = normalizeSpread(spread);
        return normalized ? `EVs: ${normalized}` : '';
      }
      return line.trimEnd();
    })
    .filter(Boolean)
    .join('\n');
}

export function updateSetText(previous: Member, next: Member): string {
  const [header, ...lines] = normalizeSet(
    previous.set || previous.pokemon
  ).split('\n');
  const head = header.split(' @ ')[0];
  let name = head;
  if (normalize(previous.pokemon) !== normalize(next.pokemon)) {
    const gender = / \([MF]\)$/.exec(head)?.[0] ?? '';
    const nickname = /^(.*) \([^)]+\)$/.exec(
      head.slice(0, head.length - gender.length)
    )?.[1];
    name = (nickname ? `${nickname} (${next.pokemon})` : next.pokemon) + gender;
  }
  return normalizeSet(
    [
      name + (next.item ? ` @ ${next.item}` : ''),
      ...lines.filter(
        (line) => !/^(?:Ability:|EVs:|.* Nature$|- )/.test(line.trim())
      ),
      next.ability ? `Ability: ${next.ability}` : '',
      next.spread ? `EVs: ${next.spread}` : '',
      next.nature ? `${next.nature} Nature` : '',
      ...next.moves.map((move) => `- ${move}`),
    ]
      .filter(Boolean)
      .join('\n')
  );
}
export function parseSetBlock(rawSet: string): Member {
  const set = normalizeSet(rawSet);
  const [first, ...lines] = set.split('\n').map((line) => line.trim());
  const [rawName, item] = first.split(' @ ');
  if (!rawName) throw new Error('Paste set is missing a Pokémon');
  const name = rawName.replace(/ \([MF]\)$/, '');
  const pokemon = /\(([^)]+)\)$/.exec(name)?.[1] || name;
  const field = (label: string) =>
    lines.find((line) => line.startsWith(label))?.slice(label.length) || null;
  const moves = lines
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2));
  if (moves.length > 4) throw new Error(`${pokemon} has more than four moves`);
  if (
    moves.some(
      (move, index) =>
        moves.findIndex(
          (candidate) => normalize(candidate) === normalize(move)
        ) !== index
    )
  )
    throw new Error(`${pokemon} has duplicate moves`);
  return {
    pokemon,
    item: item || null,
    ability: field('Ability: '),
    moves,
    nature:
      lines.find((line) => line.endsWith(' Nature'))?.replace(/ Nature$/, '') ||
      null,
    spread: field('EVs: '),
    set,
  };
}

export function parsePaste(text: string): Member[] {
  if (!text || text.length > 50000) throw new Error('Invalid paste payload');
  const blocks = text.trim().split(/\r?\n\s*\r?\n/);
  if (blocks.length !== 6) throw new Error('Paste must contain six sets');

  const members = blocks.map(parseSetBlock);
  const species = members.map(({ pokemon }) => normalize(pokemon));
  if (species.some((pokemon, index) => species.indexOf(pokemon) !== index))
    throw new Error('Paste contains duplicate Pokémon forms');
  return members;
}

export function parseCustomPaste(text: string): Member[] {
  const members = parsePaste(text);
  for (const member of members) {
    if (!member.item) throw new Error(`${member.pokemon} is missing an item`);
    if (!member.ability && !megaStoneTargets(member.item ?? ''))
      throw new Error(`${member.pokemon} is missing an ability`);
    if (!member.nature)
      throw new Error(`${member.pokemon} is missing a nature`);
    if (!member.spread) throw new Error(`${member.pokemon} is missing EVs`);
    if (member.moves.length !== 4)
      throw new Error(`${member.pokemon} must have exactly four moves`);
  }
  return members;
}

const FAST_BASE_SPEED = 70;

export function inferredNature(base: {
  atk: number;
  spa: number;
  spe: number;
}): Nature {
  const physical = base.atk >= base.spa;
  if (base.spe >= FAST_BASE_SPEED) return physical ? 'Jolly' : 'Timid';
  return physical ? 'Adamant' : 'Modest';
}

export function standardSpread(
  nature: string,
  base: { atk: number; spa: number; spe: number }
): string {
  const effect = natureEffect(nature);
  const raised = effect?.raised;
  const offense =
    raised === 'Atk' || raised === 'SpA'
      ? raised
      : effect?.lowered === 'Atk'
        ? 'SpA'
        : effect?.lowered === 'SpA' || base.atk >= base.spa
          ? 'Atk'
          : 'SpA';
  const spread = { HP: 32, Atk: 0, Def: 0, SpA: 0, SpD: 0, Spe: 0 };
  if (raised === 'Def' || raised === 'SpD') {
    spread[raised] = 32;
    spread[raised === 'Def' ? 'SpD' : 'Def'] = 2;
  } else if (
    raised === 'Spe' ||
    (effect?.lowered !== 'Spe' && base.spe >= FAST_BASE_SPEED)
  ) {
    spread.HP = 2;
    spread[offense] = 32;
    spread.Spe = 32;
  } else {
    spread[offense] = 32;
    spread.Def = 2;
  }
  return formatChampionsSpread(spread);
}
