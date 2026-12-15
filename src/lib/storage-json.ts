export function readJson<T>(
  storage: Pick<Storage, 'getItem'>,
  key: string,
  parse: (value: unknown) => T,
  fallback: T,
  missing: T = fallback
): T {
  try {
    const raw = storage.getItem(key);
    return raw === null ? missing : parse(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

export function writeJson(
  storage: Pick<Storage, 'setItem'>,
  key: string,
  value: unknown
): void {
  storage.setItem(key, JSON.stringify(value));
}
