import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse as parseCsvRecords } from 'csv-parse/sync';
import { vgcPastesName } from '../src/lib/source-labels.ts';
import { catalogId } from './catalog-payloads.mjs';

export const sheet =
  'https://docs.google.com/spreadsheets/d/1axlwmzPA49rYkqXh7zHvAtSP-TKbM0ijGYBPRflLSWw';
const tabs = { 'M-C': '2001945654', 'M-B': '1458357160' };

export function sheetTabGid(html, regulation) {
  if (!html.includes('name: "Champions M-C"'))
    throw new Error('Sheet tab list not recognised');
  return (
    new RegExp(
      `name: "Champions ${regulation}", pageUrl: "[^"]*", gid: "(\\d+)"`
    ).exec(html)?.[1] ?? null
  );
}

export function parseCsv(text) {
  return parseCsvRecords(text, {
    relax_column_count: true,
    record_delimiter: ['\r\n', '\n', '\r'],
  });
}

const value = (text = '') =>
  ['-', 'None', 'N/A', 'No Tweet', 'Discord Submission'].includes(text.trim())
    ? ''
    : text.trim();
function url(text, host) {
  if (!value(text)) return '';
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error(`Invalid ${host} URL`);
  }
  if (
    host === 'pokepast.es' &&
    parsed.hostname === host &&
    parsed.protocol === 'http:'
  )
    parsed.protocol = 'https:';
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    (host && parsed.hostname !== host)
  )
    throw new Error(`Unexpected source URL: ${text}`);
  return parsed.href;
}
function optionalSourceUrl(text = '') {
  const cleaned = value(text);
  if (!cleaned) return '';
  const raw = /^(?:www\.)?(?:youtube\.com|youtu\.be)\//i.test(cleaned)
    ? `https://${cleaned}`
    : cleaned;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return '';
  }
  if (parsed.protocol === 'http:') parsed.protocol = 'https:';
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password)
    return '';
  const host = parsed.hostname.toLowerCase().replace(/^(?:www|m)\./, '');
  const untimed =
    !parsed.searchParams.has('t') &&
    !parsed.searchParams.has('start') &&
    !parsed.hash;
  const shortId =
    host === 'youtu.be' &&
    untimed &&
    /^\/([A-Za-z0-9_-]{11})\/?$/.exec(parsed.pathname)?.[1];
  const watchId =
    host === 'youtube.com' &&
    parsed.pathname === '/watch' &&
    untimed &&
    /^[A-Za-z0-9_-]{11}$/.test(parsed.searchParams.get('v') || '') &&
    parsed.searchParams.get('v');
  const videoId = shortId || watchId;
  return videoId ? `https://www.youtube.com/watch?v=${videoId}` : parsed.href;
}

const optionalColumn = (header, name) => header.indexOf(name);
const months = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec'.split('|');
function date(text) {
  if (!text) return '';
  const match = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(text);
  const month = match ? months.indexOf(match[2]) : -1;
  if (!match || month < 0) throw new Error(`Unexpected date: ${text}`);
  const result = new Date(Date.UTC(Number(match[3]), month, Number(match[1])));
  if (result.getUTCMonth() !== month) throw new Error(`Invalid date: ${text}`);
  return result.toISOString().slice(0, 10);
}

export function parseSheet(text, regulation) {
  const rows = parseCsv(text);
  const headerIndex = rows.findIndex((row) => row[0] === 'Team ID');
  if (headerIndex < 0) throw new Error('Team sheet header missing');
  const header = rows[headerIndex];
  const column = (name) => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`Missing sheet column: ${name}`);
    return index;
  };
  const pokemonStart = column('Pokemon Text for Copypasta');
  const reportVideoColumn = optionalColumn(header, 'Report / Video');
  const otherLinksColumn = optionalColumn(header, 'Other Links');
  const teams = rows
    .slice(headerIndex + 1)
    .filter((row) => row.some(Boolean))
    .map((row) => {
      const field = (name) => value(row[column(name)]);
      if (!new RegExp(`^${regulation.replace('-', '')}\\d+$`).test(row[0]))
        throw new Error(`Unexpected team ID: ${row[0]}`);
      const members = Array.from({ length: 6 }, (_, i) => {
        const pokemon = value(row[pokemonStart + i]);
        if (!pokemon) throw new Error(`Missing member in ${row[0]}`);
        return {
          pokemon,
          item: value(row[column(String(i + 1)) + 2]) || null,
          ability: null,
          moves: [],
          nature: null,
          spread: null,
        };
      });
      const pasteUrl = url(field('Pokepaste'), 'pokepast.es');
      if (!/^https:\/\/pokepast\.es\/[a-f0-9]{16}$/.test(pasteUrl))
        throw new Error(`Invalid paste URL in ${row[0]}`);
      const primary = {
        event: field('Tournament / Event'),
        rank: field('Rank'),
        sourceUrl: url(field('Link to Source')),
      };
      const reports = [primary];
      const reportVideo =
        reportVideoColumn >= 0 ? optionalSourceUrl(row[reportVideoColumn]) : '';
      const otherLink =
        otherLinksColumn >= 0 ? optionalSourceUrl(row[otherLinksColumn]) : '';
      if (
        primary.event.toLowerCase() === 'video' &&
        !primary.sourceUrl &&
        reportVideo
      ) {
        primary.sourceUrl = reportVideo;
      } else if (
        reportVideo &&
        !reports.some(({ sourceUrl }) => sourceUrl === reportVideo)
      ) {
        reports.push({
          event: /^https:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//i.test(
            reportVideo
          )
            ? 'YouTube video'
            : 'Team report',
          rank: '',
          sourceUrl: reportVideo,
        });
      }
      if (
        otherLink &&
        !reports.some(({ sourceUrl }) => sourceUrl === otherLink)
      ) {
        reports.push({
          event: field('Tournament / Event') || 'Tournament page',
          rank: '',
          sourceUrl: otherLink,
        });
      }
      return {
        id: catalogId(regulation, pasteUrl, members),
        sheetIds: [row[0]],
        name: field('Team Description'),
        creator: field('Full Name') || field('Owner'),
        regulation,
        publishedAt: date(field('Date Shared')),
        pasteUrl,
        replicaCode: field('Replica Code\n(Click text for image)') || null,
        replicaStatus: field('Replica Status'),
        reports,
        members,
        paste: null,
        pasteNotes: null,
      };
    });
  if (!teams.length) throw new Error(`Empty ${regulation} catalog`);
  return teams;
}

export const sheetSource = {
  name: vgcPastesName,
  kind: 'sheet',
  async fetch({
    cache,
    fetchCached,
    indexRefresh,
    fullHistory,
    activeRegulations,
    currentRegulation,
    previousTeams,
  }) {
    const teams = [];
    const csvs = [];
    const sheetTabs = { ...tabs };
    if (!sheetTabs[currentRegulation]) {
      const hadTeams = previousTeams.some(
        (team) =>
          team?.regulation === currentRegulation && team.sheetIds?.length
      );
      const missingTab = () =>
        new Error(
          `VGCPastes: Champions ${currentRegulation} tab was not found, but earlier ${currentRegulation} teams came from the sheet.`
        );
      const html = await fetchCached(
        'sheet-tabs.html',
        `${sheet}/htmlview`,
        (text) => {
          if (sheetTabGid(text, currentRegulation) === null && hadTeams)
            throw missingTab();
        },
        indexRefresh,
        { fetchOptions: { redirect: 'follow' }, optional: true }
      );
      const gid = html && sheetTabGid(html, currentRegulation);
      if (gid) sheetTabs[currentRegulation] = gid;
      else if (hadTeams) throw missingTab();
      else console.log(`VGCPastes: no Champions ${currentRegulation} tab yet.`);
    }
    for (const [regulation, gid] of Object.entries(sheetTabs)) {
      if (!fullHistory && !activeRegulations.has(regulation)) continue;
      const address = `${sheet}/export?format=csv&gid=${gid}`;
      let csv = null;
      if (!indexRefresh) {
        try {
          csv = await readFile(resolve(cache, `${regulation}.csv`), 'utf8');
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      try {
        if (csv === null) {
          csv = await fetchCached(
            `${regulation}.csv`,
            address,
            (text) => parseSheet(text, regulation),
            true,
            {
              fetchOptions: { redirect: 'follow' },
              missingMessage: `Missing cached sheet: ${regulation}`,
            }
          );
        }
        teams.push(...parseSheet(csv, regulation));
        csvs.push(csv);
      } catch (error) {
        if (
          tabs[regulation] ||
          previousTeams.some(
            (team) => team?.regulation === regulation && team.sheetIds?.length
          )
        )
          throw error;
        console.log(
          `VGCPastes: Champions ${regulation} tab is not ready (${error.message}).`
        );
      }
    }
    return { teams, hashTexts: csvs };
  },
  credits: () => [{ name: vgcPastesName, url: `${sheet}/edit` }],
};
