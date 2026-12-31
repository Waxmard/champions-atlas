import { z } from 'zod';
import type { BattleFormat } from './battle-format.ts';
import { normalize, type Member } from './catalog.ts';
import { baseForm, browsePokemon, pokemonId } from './pokemon-names.ts';
import { canonicalMember } from './member-validation.ts';
import { updateSetText } from './paste.ts';
import { memberSetSignature, resolvedForm } from './spread-provenance.ts';
import { canonicalSnapshot } from './team-history.ts';
import { memberSchema } from './workbench.ts';

const maxCopies = 6;

export const currentSetsKey = 'champions-atlas:current-sets:v1';

export const currentSetsChangedEvent = 'champions-atlas:current-sets-changed';

export interface CurrentSet {
  id: string;
  member: Member;
}

interface CurrentSetConflict {
  id: string;
  member: Member;
  copies: CurrentSet[];
}

export interface CurrentSetSavePlan {
  current: CurrentSet[];
  incoming: CurrentSet[];
  conflicts: CurrentSetConflict[];
  scope?: TeamScope;
}

export interface TeamScope {
  members: readonly Member[];
  format: BattleFormat;
}

export type CurrentSetChoice =
  | { kind: 'set' | 'item' | 'ability' | 'nature' | 'spread' }
  | { kind: 'move'; index: number; move: string };

const readError =
  'In-game sets could not be read. Existing data has been left untouched.';
const changedError =
  'In-game sets changed while confirming. Try recording again.';

const idSchema = z.string().regex(/^[a-z0-9]{1,1500}$/);
const rawCurrentSetSchema = z.strictObject({
  id: idSchema,
  member: memberSchema,
});

export interface CurrentSetCandidate extends CurrentSet {
  originalId: string;
}

export function restoreStorageValue(
  storage: Storage,
  key: string,
  raw: string | null
): void {
  if (raw === null) storage.removeItem(key);
  else storage.setItem(key, raw);
}

const copyIds = (identity: string) => [
  identity,
  ...Array.from(
    { length: maxCopies - 1 },
    (_, index) => `${identity}copy${index + 2}`
  ),
];

const copyIndex = new WeakMap<
  readonly CurrentSet[],
  Map<string, CurrentSet[]>
>();

export const bondGreninja = 'Greninja-Bond';
const bondId = normalize(bondGreninja);

export function inGameId(member: Pick<Member, 'pokemon' | 'ability'>): string {
  const id = pokemonId(member.pokemon);
  return id === 'greninja' &&
    (normalize(member.ability ?? '') === 'battlebond' ||
      normalize(baseForm(member.pokemon)) === bondId)
    ? bondId
    : id;
}

export function copiesOf(
  sets: readonly CurrentSet[],
  member: Pick<Member, 'pokemon' | 'ability'>
): readonly CurrentSet[] {
  let index = copyIndex.get(sets);
  if (!index) {
    index = new Map();
    for (const entry of sets) {
      const identity = inGameId(entry.member);
      const copies = index.get(identity);
      if (copies) copies.push(entry);
      else index.set(identity, [entry]);
    }
    for (const copies of index.values())
      copies.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    copyIndex.set(sets, index);
  }
  return index.get(inGameId(member)) ?? [];
}

export const inGameName = (
  member: Pick<Member, 'pokemon' | 'ability'>
): string =>
  inGameId(member) === bondId ? bondGreninja : browsePokemon(member.pokemon);

export const hasEverySet = (
  sets: readonly CurrentSet[] | null,
  members: readonly Member[],
  format: BattleFormat
): boolean =>
  !!sets &&
  members.every(
    (member) => copiesFor(sets, member, { members, format }).length > 0
  );

export interface UnrecordedEntry {
  id: string;
  name: string;
  teams: number;
  form?: string;
}

export function unrecordedPokemon<T extends { members: readonly Member[] }>(
  sets: readonly CurrentSet[] | null,
  teams: readonly T[],
  formatOf: (team: T) => BattleFormat
): UnrecordedEntry[] {
  if (!sets) return [];
  const entries = new Map<string, UnrecordedEntry>();
  for (const team of teams) {
    const { members } = team;
    const scope = { members, format: formatOf(team) };
    const missing = new Map(
      members
        .filter((member) => !copiesFor(sets, member, scope).length)
        .map((member) => {
          const form = formLocked(member, scope)
            ? baseForm(member.pokemon)
            : undefined;
          return [
            form ? normalize(form) : inGameId(member),
            { name: form ?? inGameName(member), form },
          ];
        })
    );
    for (const [id, { name, form }] of missing) {
      const entry = entries.get(id) ?? { id, name, teams: 0 };
      entry.teams += 1;
      if (form) entry.form = form;
      entries.set(id, entry);
    }
  }
  return [...entries.values()].sort(
    (a, b) => b.teams - a.teams || a.name.localeCompare(b.name)
  );
}

const formLocked = (member: Member, scope?: TeamScope) =>
  scope?.format === 'doubles' &&
  pokemonId(member.pokemon) === 'tatsugiri' &&
  normalize(member.ability ?? '') === 'commander' &&
  scope.members.some(({ pokemon }) => pokemonId(pokemon) === 'dondozo');

export function copiesFor(
  sets: readonly CurrentSet[],
  member: Member,
  scope?: TeamScope
): readonly CurrentSet[] {
  const copies = copiesOf(sets, member);
  if (!formLocked(member, scope)) return copies;
  const form = normalize(baseForm(member.pokemon));
  return copies.filter(
    (copy) => normalize(baseForm(copy.member.pokemon)) === form
  );
}

const openCopyId = (sets: readonly CurrentSet[], pokemon: string) =>
  copyIds(pokemonId(pokemon)).find(
    (id) => !sets.some((entry) => entry.id === id)
  );

function freeCopyId(sets: readonly CurrentSet[], pokemon: string): string {
  const id = openCopyId(sets, pokemon);
  if (!id) throw new Error('Six copies of this Pokémon are already recorded.');
  return id;
}

export function baseFormMember(member: Member): Member {
  const pokemon = baseForm(member.pokemon);
  const bond = normalize(pokemon) === bondId;
  if (!bond && pokemon === member.pokemon) return member;
  const next: Member = bond
    ? { ...member, pokemon: 'Greninja', ability: 'Battle Bond' }
    : { ...member, pokemon };
  if (typeof member.set === 'string') next.set = updateSetText(member, next);
  return next;
}

export function inspectRawCurrentSet(value: unknown): CurrentSetCandidate {
  const result = rawCurrentSetSchema.safeParse(value);
  if (!result.success) throw new Error(readError);
  const { id: originalId, member } = result.data;
  const identity = pokemonId(member.pokemon);
  const copies = copyIds(identity);
  const stripped = copyIds(
    normalize(member.pokemon.replace(/[- ]mega(?:[- ][xyz])?$/i, ''))
  ).indexOf(originalId);
  const id = copies.includes(originalId)
    ? originalId
    : stripped >= 0
      ? copies[stripped]
      : identity;
  const legacyForm =
    originalId === normalize(member.pokemon) &&
    !/[- ]mega(?:[- ][xy])?$/i.test(member.pokemon);
  if (originalId !== id && !legacyForm && stripped < 0)
    throw new Error(readError);

  const moves = member.moves.map(normalize);
  if (moves.some((move) => !move) || new Set(moves).size !== moves.length)
    throw new Error(readError);
  return { originalId, id, member };
}

export function inspectCurrentSets(value: unknown): CurrentSetCandidate[] {
  const result = z.array(z.unknown()).max(1500).safeParse(value);
  if (!result.success) throw new Error(readError);

  const candidates = Array.from(result.data, inspectRawCurrentSet);
  const originalIds = new Set<string>();
  for (const candidate of candidates) {
    if (originalIds.has(candidate.originalId)) throw new Error(readError);
    originalIds.add(candidate.originalId);
  }
  return candidates;
}

export function resolveLegacyDuplicates(
  candidates: readonly CurrentSetCandidate[]
): CurrentSetCandidate[] {
  const canonical = new Set(
    candidates
      .filter(({ id, originalId }) => id === originalId)
      .map(({ id }) => id)
  );
  return candidates.filter(
    (candidate) =>
      candidate.originalId === candidate.id || !canonical.has(candidate.id)
  );
}

export function readCurrentSetsValue(value: unknown): CurrentSet[] {
  const raw = JSON.stringify(value);
  if (raw === undefined) throw new Error(readError);
  return readCurrentSets({ getItem: () => raw });
}

function validateCurrentSets(value: unknown): CurrentSet[] {
  const resolved = resolveLegacyDuplicates(inspectCurrentSets(value));
  const ids = new Set<string>();
  for (const { id } of resolved) {
    if (ids.has(id)) throw new Error(readError);
    ids.add(id);
  }
  return resolved.map(({ id, member }) => ({ id, member }));
}

function serializeCurrentSets(sets: CurrentSet[]) {
  const serialized = JSON.stringify(sets);
  if (serialized === undefined) throw new Error(readError);
  return {
    serialized,
    validated: validateCurrentSets(JSON.parse(serialized)),
  };
}

function sameEntry(a: CurrentSet | undefined, b: CurrentSet | undefined) {
  return a === undefined
    ? b === undefined
    : b !== undefined && canonicalSnapshot(a) === canonicalSnapshot(b);
}

function newestFirst(
  previous: readonly CurrentSet[],
  next: readonly CurrentSet[]
): CurrentSet[] {
  const positions = new Map(previous.map(({ id }, index) => [id, index]));
  return next
    .map((entry) => {
      const index = positions.get(entry.id) ?? -1;
      return {
        entry,
        rank: sameEntry(previous[index], entry) ? index : -1,
      };
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ entry }) => entry);
}

function sameSet(a: Member, b: Member) {
  const signature = memberSetSignature(a, true);
  return signature !== null && signature === memberSetSignature(b, true);
}

function sameMember(a: Member, b: Member) {
  const first = baseFormMember(a);
  const second = baseFormMember(b);
  return (
    canonicalSnapshot(first) === canonicalSnapshot(second) ||
    sameSet(first, second)
  );
}

export const matchingCopy = (
  sets: readonly CurrentSet[],
  member: Member,
  pinned?: string,
  scope?: TeamScope
): CurrentSet | undefined => {
  const copies = copiesFor(sets, member, scope);
  const chosen = copies.find((copy) => copy.id === pinned);
  if (chosen) return sameMember(chosen.member, member) ? chosen : undefined;
  return copies.find((copy) => sameMember(copy.member, member));
};

export function targetCopy(
  sets: readonly CurrentSet[],
  member: Member,
  pinned?: string,
  scope?: TeamScope
): CurrentSet | undefined {
  const copies = copiesFor(sets, member, scope);
  const chosen =
    copies.find((copy) => copy.id === pinned) ??
    copies.find((copy) => sameMember(copy.member, member));
  if (chosen) return chosen;
  if (copies.length === 1) return copies[0];
  const withItem = copies.filter((copy) => copy.member.item?.trim());
  return withItem.length === 1 ? withItem[0] : undefined;
}

export const undecidedMembers = (
  sets: readonly CurrentSet[],
  members: readonly Member[],
  remembered: Readonly<Record<string, string>> = {},
  scope?: TeamScope
): Member[] =>
  members.filter(
    (member) =>
      copiesFor(sets, member, scope).length > 1 &&
      !targetCopy(sets, member, remembered[inGameId(member)], scope)
  );

export function currentSetsWouldChange(
  sets: CurrentSet[],
  members: Member[],
  remembered: Readonly<Record<string, string>> = {},
  scope?: TeamScope
): boolean {
  return members.some(
    (member) => !matchingCopy(sets, member, remembered[inGameId(member)], scope)
  );
}

export function canAddCopy(
  sets: readonly CurrentSet[],
  member: Member,
  scope?: TeamScope
): boolean {
  return (
    copiesFor(sets, member, scope).length > 0 &&
    !!openCopyId(sets, member.pokemon)
  );
}

export function readCurrentSets(
  storage: Pick<Storage, 'getItem'>
): CurrentSet[] {
  const raw = storage.getItem(currentSetsKey);
  if (raw === null) return [];
  try {
    return validateCurrentSets(JSON.parse(raw));
  } catch (error) {
    throw new Error(readError, { cause: error });
  }
}

export function prepareCurrentSets(
  storage: Pick<Storage, 'getItem'>,
  members: Member[],
  remembered: Readonly<Record<string, string>> = {},
  scope?: TeamScope
): CurrentSetSavePlan {
  const current = readCurrentSets(storage);
  const incoming = members.map((member) => {
    const snapshot = canonicalMember(baseFormMember(structuredClone(member)));
    if (typeof snapshot?.pokemon !== 'string') throw new Error(readError);
    return { id: inGameId(snapshot), member: snapshot };
  });
  const incomingIds = new Set<string>();
  for (const { id } of incoming) {
    if (incomingIds.has(id))
      throw new Error('Cannot save two sets for the same Pokémon at once.');
    incomingIds.add(id);
  }

  const candidate = new Map(current.map((entry) => [entry.id, entry]));
  const conflicts: CurrentSetConflict[] = [];
  for (const entry of incoming) {
    if (matchingCopy(current, entry.member, remembered[entry.id], scope))
      continue;
    const copies = copiesFor(current, entry.member, scope);
    const id =
      copies[0]?.id ??
      freeCopyId([...candidate.values()], entry.member.pokemon);
    candidate.set(id, { id, member: entry.member });
    if (copies.length === 0) continue;
    conflicts.push({
      id: entry.id,
      member: entry.member,
      copies: structuredClone([...copies]),
    });
  }
  serializeCurrentSets([...candidate.values()]);
  conflicts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { current, incoming, conflicts, scope };
}

export function saveCurrentSets(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  plan: CurrentSetSavePlan,
  targets: ReadonlyMap<string, string>
): CurrentSet[] {
  const conflictById = new Map(
    plan.conflicts.map((conflict) => [conflict.id, conflict])
  );
  for (const [id, target] of targets) {
    const conflict = conflictById.get(id);
    if (!conflict || !conflict.copies.some((copy) => copy.id === target))
      throw new Error(
        'Cannot replace a Pokémon set that was not offered for replacement.'
      );
  }

  const latest = readCurrentSets(storage);
  const merged = new Map(latest.map((entry) => [entry.id, entry]));
  let changed = false;
  for (const entry of plan.incoming) {
    const before = copiesFor(plan.current, entry.member, plan.scope);
    const now = copiesFor(latest, entry.member, plan.scope);
    if (
      now.some((copy) => sameMember(copy.member, entry.member)) &&
      !before.some((copy) => sameMember(copy.member, entry.member))
    )
      continue;
    const target = before.length
      ? targets.get(entry.id)
      : freeCopyId([...merged.values()], entry.member.pokemon);
    if (target === undefined) continue;
    if (canonicalSnapshot(before) !== canonicalSnapshot(now))
      throw new Error(changedError);
    merged.set(target, { id: target, member: entry.member });
    changed = true;
  }
  if (!changed) return latest;

  const { serialized, validated } = serializeCurrentSets(
    newestFirst(latest, [...merged.values()])
  );
  if (currentSetsSnapshot(latest) === currentSetsSnapshot(validated))
    return latest;
  storage.setItem(currentSetsKey, serialized);
  return validated;
}

export function autoTargets(
  plan: CurrentSetSavePlan,
  remembered: Readonly<Record<string, string>> = {}
): Map<string, string> {
  const targets = new Map<string, string>();
  for (const { id, member, copies } of plan.conflicts) {
    const copy = targetCopy(copies, member, remembered[id]);
    if (copy) targets.set(id, copy.id);
  }
  return targets;
}

export function recordKnownCopies(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  members: Member[],
  remembered: Readonly<Record<string, string>> = {},
  scope?: TeamScope,
  shown?: readonly CurrentSet[]
): { changed: boolean; skipped: number } {
  const plan = prepareCurrentSets(storage, members, remembered, scope);
  if (
    shown &&
    plan.incoming.some(
      ({ member }) =>
        canonicalSnapshot(copiesFor(shown, member, scope)) !==
        canonicalSnapshot(copiesFor(plan.current, member, scope))
    )
  )
    throw new Error(changedError);
  const targets = autoTargets(plan, remembered);
  const sets = saveCurrentSets(storage, plan, targets);
  return {
    changed: currentSetsSnapshot(plan.current) !== currentSetsSnapshot(sets),
    skipped: plan.conflicts.filter(
      ({ id, copies }) => copies.length > 1 && !targets.has(id)
    ).length,
  };
}

export function removeCurrentSet(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  id: string
): CurrentSet[] {
  const sets = readCurrentSets(storage);
  const kept = sets.filter((entry) => entry.id !== id);
  if (kept.length === sets.length) return sets;
  storage.setItem(currentSetsKey, serializeCurrentSets(kept).serialized);
  return kept;
}

export function addCurrentSet(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  member: Member
): CurrentSet {
  const sets = readCurrentSets(storage);
  const snapshot = canonicalMember(baseFormMember(structuredClone(member)));
  const entry = { id: freeCopyId(sets, snapshot.pokemon), member: snapshot };
  storage.setItem(
    currentSetsKey,
    serializeCurrentSets(newestFirst(sets, [...sets, entry])).serialized
  );
  return entry;
}

export function updateCurrentSet(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  id: string,
  member: Member
): CurrentSet[] {
  const sets = readCurrentSets(storage);
  const index = sets.findIndex((entry) => entry.id === id);
  const snapshot = canonicalMember(baseFormMember(structuredClone(member)));
  if (
    index < 0 ||
    pokemonId(snapshot.pokemon) !== pokemonId(sets[index].member.pokemon)
  )
    throw new Error(
      'This in-game set is no longer recorded. Close the editor and try again.'
    );
  const { serialized, validated } = serializeCurrentSets(
    newestFirst(sets, sets.with(index, { id, member: snapshot }))
  );
  if (currentSetsSnapshot(sets) !== currentSetsSnapshot(validated))
    storage.setItem(currentSetsKey, serialized);
  return validated;
}

export function reuseCurrentSet(
  current: Member,
  saved: Member,
  choice: CurrentSetChoice
): Member {
  if (pokemonId(current.pokemon) !== pokemonId(saved.pokemon))
    throw new Error('Current set Pokémon does not match the selected Pokémon.');
  if (choice.kind === 'set') {
    const next = structuredClone(saved);
    const form = resolvedForm(saved);
    if (
      form === null ||
      resolvedForm({ ...saved, pokemon: current.pokemon }) !== form
    )
      return next;
    next.pokemon = current.pokemon;
    if (typeof saved.set === 'string') next.set = updateSetText(saved, next);
    return next;
  }

  const next = structuredClone(current);
  if (choice.kind === 'item') next.item = saved.item;
  else if (choice.kind === 'ability') next.ability = saved.ability;
  else if (choice.kind === 'nature') next.nature = saved.nature;
  else if (choice.kind === 'spread') {
    next.nature = saved.nature;
    next.spread = saved.spread;
  } else if (choice.kind === 'move') {
    const { index, move } = choice;
    const moveKey = normalize(move);
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index > 3 ||
      !moveKey ||
      !saved.moves.some((savedMove) => normalize(savedMove) === moveKey)
    )
      throw new Error('Invalid in-game move choice.');
    const slots = Array.from(
      { length: 4 },
      (_, slot) => next.moves[slot] ?? ''
    );
    slots[index] = move;
    next.moves = slots.filter(Boolean);
  } else {
    throw new Error('Unknown current-set reuse choice.');
  }
  next.set = updateSetText(current, next);
  return next;
}

export function mergeCurrentSets(
  base: CurrentSet[] | null,
  local: CurrentSet[],
  remote: CurrentSet[]
): CurrentSet[] {
  const baseMap = new Map(
    (base === null ? [] : validateCurrentSets(base)).map((entry) => [
      entry.id,
      entry,
    ])
  );
  const localMap = new Map(
    validateCurrentSets(local).map((entry) => [entry.id, entry])
  );
  const remoteMap = new Map(
    validateCurrentSets(remote).map((entry) => [entry.id, entry])
  );
  const ids = [...new Set([...localMap.keys(), ...remoteMap.keys()])].sort();
  const merged: CurrentSet[] = [];
  for (const id of ids) {
    const localEntry = localMap.get(id);
    const remoteEntry = remoteMap.get(id);
    const baseEntry = baseMap.get(id);
    const chosen =
      localEntry === undefined
        ? baseEntry !== undefined &&
          (remoteEntry === undefined || sameEntry(remoteEntry, baseEntry))
          ? undefined
          : remoteEntry
        : sameEntry(localEntry, baseEntry)
          ? remoteEntry
          : localEntry;
    if (chosen !== undefined) merged.push(chosen);
  }
  return validateCurrentSets(merged);
}

export function currentSetsSnapshot(sets: CurrentSet[]): string {
  return canonicalSnapshot(
    validateCurrentSets(sets).sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    )
  );
}

interface CurrentSetWireState {
  setIds: string[];
  entries: CurrentSet[];
}

export interface CurrentSetStage {
  committed: CurrentSet[];
  pendingIds: string[];
  setIds: string[];
  writes: CurrentSet[];
  wireIds: ReadonlyMap<string, string>;
}

function wireEntries(stored: CurrentSetWireState) {
  const result = z.array(idSchema).max(1500).safeParse(stored.setIds);
  if (!result.success) throw new Error(readError);
  const ids = result.data;
  if (ids.some((id, i) => i > 0 && ids[i - 1] >= id))
    throw new Error(readError);
  const raw = new Map<string, CurrentSet>();
  for (const entry of stored.entries) {
    const candidate = inspectRawCurrentSet(entry);
    if (raw.has(candidate.originalId)) throw new Error(readError);
    raw.set(candidate.originalId, entry);
  }
  const active = resolveLegacyDuplicates(
    inspectCurrentSets(
      ids.map((id) => {
        const entry = raw.get(id);
        if (!entry) throw new Error(readError);
        return entry;
      })
    )
  );
  return { raw, active };
}

export function stageCurrentSets(
  remote: CurrentSet[],
  desired: CurrentSet[],
  stored: CurrentSetWireState
): CurrentSetStage {
  const remoteEntries = validateCurrentSets(remote);
  const desiredEntries = validateCurrentSets(desired);
  const desiredIds = new Set(desiredEntries.map(({ id }) => id));
  const physical = wireEntries(stored);
  if (
    currentSetsSnapshot(remoteEntries) !==
    currentSetsSnapshot(
      physical.active.map(({ id, member }) => ({ id, member }))
    )
  )
    throw new Error(readError);
  const changed = desiredEntries
    .filter((entry) => !sameEntry(entry, physical.raw.get(entry.id)))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const writes = changed.slice(0, 350);
  const pendingIds = changed.slice(350).map(({ id }) => id);
  const pending = new Set(pendingIds);
  const completed = desiredEntries.filter(({ id }) => !pending.has(id));
  const completedIds = new Set(completed.map(({ id }) => id));
  const committed = new Map(
    remoteEntries
      .filter(({ id }) => desiredIds.has(id))
      .map((entry) => [entry.id, entry])
  );
  for (const entry of completed) committed.set(entry.id, entry);
  const wireIds = new Map(
    physical.active
      .filter(({ id }) => desiredIds.has(id))
      .map(({ id, originalId }) => [id, originalId])
  );
  for (const id of completedIds) wireIds.set(id, id);
  const setIds = [...wireIds.values()].sort();
  return {
    committed: validateCurrentSets(
      [...committed.values()].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0
      )
    ),
    pendingIds,
    setIds,
    writes,
    wireIds,
  };
}

function retainCurrentSetWireIds(
  sets: CurrentSet[],
  identities: ReadonlyMap<string, string>
): CurrentSet[] {
  return validateCurrentSets(sets).map((entry) => {
    const wireId = identities.get(entry.id);
    if (wireId && wireId !== entry.id) {
      const wire = { id: wireId, member: entry.member };
      try {
        inspectRawCurrentSet(wire);
        return wire;
      } catch {
        return { id: entry.id, member: entry.member };
      }
    }
    return { id: entry.id, member: entry.member };
  });
}

export function rebaseStagedCurrentSets(
  captured: CurrentSet[],
  current: CurrentSet[],
  staged: CurrentSetStage
): { local: CurrentSet[]; base: CurrentSet[] } {
  const pending = new Set(staged.pendingIds);
  const local = new Map(
    [
      ...mergeCurrentSets(captured, current, staged.committed),
      ...current.filter(({ id }) => pending.has(id)),
    ].map((entry) => [entry.id, entry])
  );
  return {
    local: retainCurrentSetWireIds(
      newestFirst(current, [...local.values()]),
      staged.wireIds
    ),
    base: retainCurrentSetWireIds(staged.committed, staged.wireIds),
  };
}
