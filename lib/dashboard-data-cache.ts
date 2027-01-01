export type DashboardCacheEntry<T> = {
  value: T;
  updatedAt: number;
};

export const DASHBOARD_CACHE_STALE_TIME_MS = 60_000;

const dashboardCache = new Map<string, DashboardCacheEntry<unknown>>();

export function getDashboardCache<T>(
  key: string,
): DashboardCacheEntry<T> | null {
  const entry = dashboardCache.get(key);
  return entry ? (entry as DashboardCacheEntry<T>) : null;
}

export function setDashboardCache<T>(key: string, value: T): void {
  dashboardCache.set(key, { value, updatedAt: Date.now() });
}

export function isDashboardCacheFresh<T>(
  entry: DashboardCacheEntry<T>,
  now = Date.now(),
): boolean {
  return now - entry.updatedAt < DASHBOARD_CACHE_STALE_TIME_MS;
}
