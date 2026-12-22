export const vgcPastesName = 'VGCPastes';
export const pochName = 'Poch.ms';
export const pochUrl = 'https://poch.ms/en/leaderboard';
export const collectionEvent = (name: string): string => `${name} collection`;
export const videoEvent = (name: string): string => `${name} video`;
export const collectionName = (event: string): string | undefined =>
  /^(.+) collection$/.exec(event)?.[1];

export const reportTitle = (report: {
  event: string;
  sourceUrl: string;
}): string =>
  report.event ||
  (/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//i.test(report.sourceUrl)
    ? 'X link'
    : 'Event not listed');

const youtubeChannelUrl = 'https://www.youtube.com/@';

export function collections(
  reports: readonly { event: string; sourceUrl: string }[]
): { name: string; youtube: boolean }[] {
  const found: { name: string; youtube: boolean }[] = [];
  for (const report of reports) {
    const name = collectionName(report.event);
    if (name && !found.some((entry) => entry.name === name))
      found.push({
        name,
        youtube: report.sourceUrl.startsWith(youtubeChannelUrl),
      });
  }
  return found;
}
