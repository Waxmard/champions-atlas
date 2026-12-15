import { rosterMatches, teamFromIndex } from './catalog-payloads.mjs';
import {
  rejectIneligibleTeam,
  settleRegulation,
} from './champions-eligibility.mjs';
import { retriableReasons } from './youtube-decisions.mjs';

export async function admitIndexRows(
  rows,
  {
    fullHistory,
    activeRegulations,
    frozenIds,
    noteReason,
    sourceStats,
    emitted,
    budget,
    loadPayload,
    loadedPayload,
    canonicalNames,
    previousTeams,
  }
) {
  const priorByKey = new Map();
  for (const team of previousTeams)
    if (team.pasteUrl && !priorByKey.has(`${team.pasteUrl}|${team.regulation}`))
      priorByKey.set(`${team.pasteUrl}|${team.regulation}`, team);
  const compatiblePrior = (candidate) => {
    const prior = priorByKey.get(
      `${candidate.pasteUrl}|${candidate.regulation}`
    );
    if (!prior) return null;
    if (
      !Array.isArray(prior.reports) ||
      !prior.reports.some((report) => report?.sourceUrl === candidate.indexUrl)
    )
      return null;
    if (candidate.expectedSpecies) {
      try {
        rosterMatches(prior.members || [], candidate.expectedSpecies);
      } catch {
        return null;
      }
    }
    return prior;
  };
  let publicUsed = 0;
  const publicTeams = [];
  let reused = 0;
  for (const row of rows) {
    const { name, source, retainedTeams = [] } = row;
    const teamOf =
      row.team ??
      ((candidate, payload) =>
        teamFromIndex(candidate, payload, canonicalNames));
    const priorOf = row.prior ?? compatiblePrior;
    const skipReasons = row.skipReasons ?? null;
    const counts = {
      discovered: source.candidates.length + (source.skipped?.length || 0),
      scanned: row.scanned,
      accepted: 0,
      priorRetained: 0,
      skipped: 0,
      merged: 0,
    };
    const addReason = (reason) => {
      noteReason(reason);
      if (skipReasons) skipReasons[reason] = (skipReasons[reason] || 0) + 1;
    };
    const rowReasons = new Map();
    for (const entry of source.skipped || []) {
      counts.skipped += 1;
      addReason(entry.reason);
      if (entry.pasteUrl)
        console.warn(`${name}: skipped ${entry.pasteUrl} (${entry.reason})`);
      else
        rowReasons.set(entry.reason, (rowReasons.get(entry.reason) || 0) + 1);
    }
    for (const [reason, total] of rowReasons)
      console.warn(`${name}: skipped ${total} rows (${reason})`);
    sourceStats.push({ name, counts, skipReasons });
    const keep = (team, field, discoveryCandidate = null) => {
      settleRegulation(name, team);
      if (!fullHistory && !activeRegulations.has(team?.regulation)) {
        counts.skipped += 1;
        addReason('outside_current_regulation');
        return;
      }
      if (!fullHistory && frozenIds.has(team?.id)) {
        counts.skipped += 1;
        addReason('frozen_history_conflict');
        console.warn(
          `${name}: skipped ID ${team.id} (frozen history conflict)`
        );
        return;
      }
      if (rejectIneligibleTeam(name, team, addReason)) {
        counts.skipped += 1;
        return;
      }
      publicTeams.push(team);
      if (discoveryCandidate) row.admitted?.push(discoveryCandidate);
      if (emitted.has(team.id)) counts.merged += 1;
      else {
        emitted.add(team.id);
        counts[field] += 1;
      }
    };
    const handleFailure = (candidate, prior, error) => {
      const reason = error.reason || 'paste_unavailable';
      if (prior && retriableReasons.has(reason))
        return keep(
          { ...prior, pasteError: error.message },
          'priorRetained',
          candidate
        );
      counts.skipped += 1;
      addReason(reason);
      row.decisions?.skip(candidate, reason);
      console.warn(
        `${name}: skipped ${candidate.pasteUrl} (${reason}: ${error.message})`
      );
    };
    for (const team of retainedTeams) keep(team, 'priorRetained');
    for (const candidate of source.candidates) {
      if (
        row.frozen?.(candidate) ||
        (!fullHistory &&
          candidate.regulation &&
          !activeRegulations.has(candidate.regulation))
      ) {
        counts.skipped += 1;
        addReason('outside_current_regulation');
        continue;
      }
      const memo = row.decisions?.reuse(candidate) ?? null;
      if (memo) {
        reused += 1;
        counts.skipped += 1;
        addReason(memo);
        continue;
      }
      const prior = priorOf(candidate);
      if (publicUsed >= budget) {
        const loaded =
          prior && row.reuseLoaded ? loadedPayload(candidate) : undefined;
        if (loaded) {
          try {
            keep(teamOf(candidate, await loaded), 'accepted', candidate);
          } catch (error) {
            handleFailure(candidate, prior, error);
          }
        } else if (prior) keep(prior, 'priorRetained', candidate);
        else {
          counts.skipped += 1;
          addReason('limited');
        }
        continue;
      }
      publicUsed += 1;
      try {
        const payload = await loadPayload(candidate);
        keep(teamOf(candidate, payload), 'accepted', candidate);
      } catch (error) {
        handleFailure(candidate, prior, error);
      }
    }
  }
  return { teams: publicTeams, reused };
}

export function logSourceSummaries(sourceStats, youtubeActive) {
  for (const { name, counts, skipReasons } of sourceStats)
    console.log(
      `${name}: ${skipReasons ? (youtubeActive ? `${counts.scanned} uploads scanned, ${counts.discovered} linked candidates` : 'inactive (no completed snapshot)') : `${counts.discovered} discovered`} — ${counts.accepted} accepted, ${counts.priorRetained} retained, ${counts.skipped} skipped, ${counts.merged} merged${
        skipReasons
          ? `; skip reasons: ${
              Object.entries(skipReasons)
                .map(([reason, total]) => `${reason}=${total}`)
                .join(', ') || 'none'
            }`
          : ''
      }.`
    );
}
