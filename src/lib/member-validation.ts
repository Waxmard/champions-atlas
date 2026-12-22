import { normalize, type Member } from './catalog.ts';
import { formId } from './pokemon-names.ts';
import { battleSpecies } from './battle-forms.ts';
import { canonicalName, knownName } from './canonical-names.ts';
import {
  abilitiesFor,
  championsItemsFor,
  movepoolFor,
  withPreMegaAbility,
} from './movepools.ts';
import {
  canonicalNature,
  championsSpreadTotal,
  formatChampionsSpread,
  normalizeSpread,
  NATURES,
  parseChampionsSpread,
  parsePaste,
} from './paste.ts';
import { resolvedForm } from './spread-provenance.ts';

export function memberRosterError(next: Member, teammates: Member[]): string {
  if (
    teammates.some(
      (teammate) => formId(teammate.pokemon) === formId(next.pokemon)
    )
  )
    return 'This Pokémon is already on the team.';
  return '';
}

export function repeatedItemError(next: Member, teammates: Member[]): string {
  const item = normalize(next.item ?? '');
  return item && teammates.some((mate) => normalize(mate.item ?? '') === item)
    ? 'Each item can be used once per team.'
    : '';
}

export function memberValidationError(
  next: Member,
  accepted: Member,
  teammates: Member[],
  mode: 'structured' | 'text'
): {
  field:
    'pokemon' | 'item' | 'ability' | 'nature' | 'spread' | 'moves' | 'text';
  message: string;
} | null {
  const reason = memberRosterError(next, teammates);
  if (reason)
    return {
      field: mode === 'text' ? 'text' : 'pokemon',
      message: reason,
    };
  if (!next.pokemon.trim())
    return {
      field: mode === 'text' ? 'text' : 'pokemon',
      message: 'Enter a Pokémon.',
    };
  if (
    normalize(next.pokemon) !== normalize(accepted.pokemon) &&
    !battleSpecies(next.pokemon)
  )
    return {
      field: mode === 'text' ? 'text' : 'pokemon',
      message: 'Choose a known Pokémon.',
    };

  const validSpecies = Boolean(battleSpecies(next.pokemon));
  const item = next.item ?? '';
  const itemKey = normalize(item);
  if (
    itemKey &&
    itemKey !== normalize(accepted.item ?? '') &&
    (!knownName('item', item) ||
      (mode === 'structured' &&
        validSpecies &&
        !championsItemsFor(next.pokemon).some(
          (opt) => normalize(opt) === itemKey
        )))
  )
    return {
      field: mode === 'text' ? 'text' : 'item',
      message: 'Choose a known item.',
    };
  const repeatedItem = repeatedItemError(next, teammates);
  if (
    repeatedItem &&
    itemKey !== normalize(accepted.item ?? '') &&
    mode === 'structured' &&
    validSpecies
  )
    return { field: 'item', message: repeatedItem };
  const ability = next.ability ?? '';
  if (
    normalize(ability) &&
    normalize(ability) !== normalize(accepted.ability ?? '') &&
    (!knownName('ability', ability) ||
      (mode === 'structured' &&
        validSpecies &&
        !abilitiesFor(next.pokemon).some(
          (opt) => normalize(opt) === normalize(ability)
        )))
  )
    return {
      field: mode === 'text' ? 'text' : 'ability',
      message: 'Choose a known ability.',
    };
  const acceptedMoves = new Set(accepted.moves.map(normalize));
  const speciesMoves =
    mode === 'structured' && validSpecies
      ? new Set(movepoolFor(next.pokemon).map(normalize))
      : null;
  if (
    next.moves.some(
      (move) =>
        normalize(move) &&
        !acceptedMoves.has(normalize(move)) &&
        (!knownName('move', move) ||
          (speciesMoves !== null && !speciesMoves.has(normalize(move))))
    )
  )
    return {
      field: mode === 'text' ? 'text' : 'moves',
      message: 'Choose a known move.',
    };

  const nature = next.nature?.trim() || '';
  if (nature && nature !== (accepted.nature || '')) {
    const standardNature = NATURES.find(
      (candidate) => candidate.toLowerCase() === nature.toLowerCase()
    );
    if (!standardNature)
      return {
        field: mode === 'text' ? 'text' : 'nature',
        message: 'Choose a standard nature.',
      };
    next.nature = standardNature;
  }

  const spread = next.spread?.trim() || '';
  if (spread === (accepted.spread || '') || (!spread && mode === 'text'))
    return null;
  const parsed = parseChampionsSpread(spread);
  if (!parsed)
    return {
      field: mode === 'text' ? 'text' : 'spread',
      message: 'Enter a valid EV spread totaling 66 points.',
    };
  const total = championsSpreadTotal(parsed);
  if (total !== 66)
    return {
      field: mode === 'text' ? 'text' : 'spread',
      message: `Changed EV spreads must total 66 points (currently ${total}).`,
    };
  return null;
}

export function parseTeamPaste(text: string, current: Member[]): Member[] {
  const matches = parsePaste(text).map((parsed) => {
    const exact = current.find(
      (candidate) => normalize(candidate.pokemon) === normalize(parsed.pokemon)
    );
    if (exact) return { member: parsed, previous: exact };
    const form = resolvedForm(parsed);
    const previous = form
      ? current.find((candidate) => resolvedForm(candidate) === form)
      : undefined;
    return {
      member: previous ? { ...parsed, pokemon: previous.pokemon } : parsed,
      previous,
    };
  });
  const members = matches.map(({ member }) => member);
  return matches.map(({ member, previous }, index) => {
    const accepted = previous ?? {
      ...member,
      pokemon: '',
      item: null,
      ability: null,
      moves: [],
      nature: null,
      spread: null,
    };
    const error = memberValidationError(
      member,
      accepted,
      members.filter((_, other) => other !== index),
      'text'
    );
    if (error)
      throw new Error(
        `${member.pokemon || `Slot ${index + 1}`}: ${error.message}`
      );
    return previous ? { ...previous, ...member } : member;
  });
}

export function canonicalMember(member: Member): Member {
  const parsed = parseChampionsSpread(normalizeSpread(member.spread ?? null));
  const spread = parsed
    ? formatChampionsSpread(parsed) || null
    : (member.spread ?? null);
  const nature = canonicalNature(member.nature) ?? member.nature ?? null;
  const item = member.item === null ? null : canonicalName('item', member.item);
  const ability =
    member.ability === null ? null : canonicalName('ability', member.ability);
  const moves = member.moves.map((move) => canonicalName('move', move));
  const set =
    typeof member.set === 'string'
      ? member.set
          .split('\n')
          .map((line, index) => {
            const text = line.trim();
            if (spread && text.startsWith('EVs:')) return `EVs: ${spread}`;
            if (text.endsWith(' Nature')) {
              const name = canonicalNature(text.slice(0, -7));
              if (name) return `${name} Nature`;
            }
            if (text.startsWith('Ability: '))
              return `Ability: ${canonicalName('ability', text.slice(9))}`;
            if (text.startsWith('- '))
              return `- ${canonicalName('move', text.slice(2))}`;
            const at = text.indexOf(' @ ');
            if (index === 0 && at > 0)
              return `${text.slice(0, at)} @ ${canonicalName('item', text.slice(at + 3))}`;
            return line;
          })
          .join('\n')
      : member.set;
  const canonical = { ...member, item, ability, moves, spread, nature };
  return withPreMegaAbility(
    set === undefined ? canonical : { ...canonical, set }
  );
}
