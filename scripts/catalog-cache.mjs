import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const FETCH_ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;

const isTransient = (status) => status === 429 || status >= 500;

export async function fetchWithRetry(address, options, timeoutMs = 30000) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(address, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!isTransient(response.status) || attempt >= FETCH_ATTEMPTS)
        return response;
      throw new Error(`${response.status} fetching ${address}`);
    } catch (error) {
      if (attempt >= FETCH_ATTEMPTS) throw error;
      console.warn(`${address} failed (${error.message}); retrying`);
      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_DELAY_MS * attempt)
      );
    }
  }
}

export async function fetchCached(
  name,
  address,
  {
    cache,
    validate,
    refresh = false,
    offline = false,
    allowStale = false,
    fetchOptions = { redirect: 'error' },
    missingMessage = `Missing cached file: ${name}`,
    optional = false,
    onStale,
  }
) {
  const path = resolve(cache, name);
  const validated = (text) => {
    if (text.length > 5000000)
      throw new Error('Source response exceeds size limit');
    validate(text);
    return text;
  };
  const readCached = async () => validated(await readFile(path, 'utf8'));
  if (!refresh) {
    try {
      return await readCached();
    } catch (error) {
      if (offline && error.code !== 'ENOENT') throw error;
    }
  }
  if (offline) {
    if (optional) return null;
    throw new Error(missingMessage);
  }

  let text;
  try {
    const response = await fetchWithRetry(address, fetchOptions);
    if (optional && response.status === 404) {
      const cached = await readCached().catch(() => null);
      if (cached !== null) onStale?.(name, '404');
      return cached;
    }
    if (!response.ok) throw new Error(`${response.status} fetching ${address}`);
    text = validated(await response.text());
  } catch (refreshError) {
    if (!allowStale) throw refreshError;
    let cached;
    let cacheFailure;
    try {
      cached = await readCached();
    } catch (cacheError) {
      cacheFailure = cacheError;
    }
    if (cacheFailure?.code === 'ENOENT') throw refreshError;
    if (cacheFailure)
      throw Object.assign(
        new Error(
          `Cached source ${name} is unusable after failed refresh: ${cacheFailure.message}`,
          { cause: refreshError }
        ),
        { reason: refreshError.reason }
      );
    const reason =
      refreshError.cause?.code || refreshError.code || refreshError.message;
    console.warn(
      `Using validated cached source ${name} (${address}) after refresh failure: ${reason}`
    );
    onStale?.(name, reason);
    return cached;
  }
  await writeFile(path, text);
  return text;
}
