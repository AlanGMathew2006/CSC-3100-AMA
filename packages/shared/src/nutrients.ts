// True when meals were logged but none of them has this value (e.g. none of the logged items lists its fat), so
// the total isn't a real 0 and should read "unavailable".
export function nutrientUnavailable<K extends string>(
  logs: ReadonlyArray<Partial<Record<K, number | null>>> | undefined,
  key: K,
): boolean {
  return Boolean(logs?.length) && logs!.every((log) => log[key] == null);
}
