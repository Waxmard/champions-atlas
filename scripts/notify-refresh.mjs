import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deliver,
  documentsUrl,
  googleAccessToken,
  openApns,
  pushAccount,
  registeredDevices,
} from './push-delivery.mjs';

export function refreshAlert({ published, failed, sources }) {
  const stale = sources.length
    ? `No fresh data from ${sources.join(', ')}.`
    : '';
  const alert = (title, ...body) => ({
    title,
    body: body.filter(Boolean).join(' '),
  });
  if (!published)
    return alert(
      'Catalog refresh failed',
      'The previous catalog is still in use.',
      stale
    );
  if (failed)
    return alert(
      'New-team notifications failed',
      'The catalog was updated.',
      stale
    );
  if (stale) return alert('Catalog updated with some old data', stale);
  return alert('Catalog alert test', 'Refresh alerts reach this phone.');
}

export function adminDevices(documents, adminUids) {
  const admins = new Set(
    adminUids
      .split(',')
      .map((uid) => uid.trim())
      .filter(Boolean)
  );
  return documents.filter(({ fields }) => admins.has(fields?.uid?.stringValue));
}

async function notifyRefresh(env) {
  if (!env.ADMIN_UIDS?.trim())
    throw new Error(
      'ADMIN_UIDS is not set; no one was told about this refresh.'
    );
  const account = pushAccount(env);
  const payload = JSON.stringify({
    aps: {
      alert: refreshAlert({
        published: env.PUBLISHED === 'true',
        failed: env.FAILED === 'true',
        sources: [
          env.DEGRADED,
          env.STALE,
          env.OVERDUE && `Smogon ladder data for ${env.OVERDUE}`,
        ].filter(Boolean),
      }),
    },
    path: '?',
  });
  const accessToken = await googleAccessToken(account);
  const devices = adminDevices(
    await registeredDevices(accessToken, documentsUrl(account), ['uid']),
    env.ADMIN_UIDS
  );
  const { sessions, authorization } = openApns(env);
  let sent = 0;
  try {
    for (const { name } of devices) {
      const outcome = await deliver(
        sessions,
        authorization,
        name.split('/').pop(),
        payload,
        'catalog-refresh'
      );
      if (outcome === 'sent') sent++;
      else console.error(`Refresh alert ${outcome}`);
    }
  } finally {
    for (const session of sessions) session.close();
  }
  if (!sent) throw new Error('No admin device received the refresh alert.');
  return `Sent the refresh alert to ${sent} admin device(s).`;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(await notifyRefresh(process.env));
}
