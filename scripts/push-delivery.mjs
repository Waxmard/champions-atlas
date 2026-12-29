import { sign } from 'node:crypto';
import { connect } from 'node:http2';

const BUNDLE_ID = 'com.maxwellward.championsatlas';
const APPLE_TEAM_ID = '48TY2FP59S';
const APNS_HOSTS = [
  'https://api.push.apple.com',
  'https://api.sandbox.push.apple.com',
];
const REQUIRED_ENV = ['APNS_KEY_ID', 'APNS_KEY_P8', 'FIREBASE_SERVICE_ACCOUNT'];

export function pushAccount(env) {
  const missing = REQUIRED_ENV.filter((name) => !env[name]);
  if (missing.length)
    throw new Error(
      `Missing required environment variable(s): ${missing.join(' ')}`
    );
  return JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
}

export const documentsUrl = (account) =>
  `https://firestore.googleapis.com/v1/projects/${account.project_id}/databases/(default)/documents`;

function jwt(header, claims, signInput) {
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const input = `${encode(header)}.${encode(claims)}`;
  return `${input}.${signInput(Buffer.from(input)).toString('base64url')}`;
}

export async function googleAccessToken(account) {
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt(
    { alg: 'RS256', typ: 'JWT' },
    {
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 600,
    },
    (input) => sign('RSA-SHA256', input, account.private_key)
  );
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok)
    throw new Error(`Google sign-in failed: HTTP ${response.status}.`);
  return (await response.json()).access_token;
}

export async function firestore(accessToken, url, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
  });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error(`Firestore request failed: HTTP ${response.status}.`);
  return response.json();
}

export async function registeredDevices(accessToken, documents, fields) {
  const mask = fields.map((field) => `mask.fieldPaths=${field}`).join('&');
  const devices = [];
  let pageToken = '';
  do {
    const page = await firestore(
      accessToken,
      `${documents}/pushTokens?pageSize=300&${mask}&pageToken=${encodeURIComponent(pageToken)}`
    );
    devices.push(...(page?.documents ?? []));
    pageToken = page?.nextPageToken ?? '';
  } while (pageToken);
  return devices;
}

export function openApns(env) {
  const authorization = `bearer ${jwt(
    { alg: 'ES256', kid: env.APNS_KEY_ID },
    { iss: APPLE_TEAM_ID, iat: Math.floor(Date.now() / 1000) },
    (input) =>
      sign('sha256', input, {
        key: env.APNS_KEY_P8,
        dsaEncoding: 'ieee-p1363',
      })
  )}`;
  const sessions = APNS_HOSTS.map((host) =>
    connect(host).on('error', (error) =>
      console.error(`APNs connection to ${host} failed: ${error.message}`)
    )
  );
  return { sessions, authorization };
}

function failureReason(body) {
  try {
    return JSON.parse(body).reason;
  } catch {
    return body;
  }
}

function send(session, authorization, deviceToken, payload, collapseId) {
  const { promise, resolve: done, reject } = Promise.withResolvers();
  const request = session.request({
    ':method': 'POST',
    ':path': `/3/device/${deviceToken}`,
    authorization,
    'apns-topic': BUNDLE_ID,
    'apns-push-type': 'alert',
    'apns-collapse-id': collapseId,
    'apns-expiration': String(Math.floor(Date.now() / 1000) + 86400),
  });
  let status = 0;
  let body = '';
  request.setEncoding('utf8');
  request.on('response', (headers) => {
    status = headers[':status'];
  });
  request.on('data', (chunk) => {
    body += chunk;
  });
  request.on('end', () => done({ status, reason: failureReason(body) }));
  request.on('error', reject);
  request.end(payload);
  return promise;
}

export async function deliver(
  sessions,
  authorization,
  deviceToken,
  payload,
  collapseId
) {
  for (const session of sessions) {
    const { status, reason } = await send(
      session,
      authorization,
      deviceToken,
      payload,
      collapseId
    );
    if (status === 200) return 'sent';
    if (status === 410) return 'dead';
    if (status === 400 && reason === 'BadDeviceToken') continue;
    if (status >= 400 && status < 500 && status !== 403 && status !== 429)
      return `rejected: ${status} ${reason}`;
    return `failed: ${status} ${reason}`;
  }
  return 'dead';
}
