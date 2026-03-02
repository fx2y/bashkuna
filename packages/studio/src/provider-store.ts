/**
 * C5.T4.2: Provider persistence and scoped query keys.
 * ST.C5.08 + ST.C5.09.
 * localStorage key: "studio.provider"; valid ids: local|docker|remote.
 */

export type ProviderId = "local" | "docker" | "remote";
export const PROVIDER_IDS = ["local", "docker", "remote"] as const;

const STORAGE_KEY = "studio.provider";
const isProviderId = (v: string | null): v is ProviderId =>
  v === "local" || v === "docker" || v === "remote";

export const providerStore = {
  get(): ProviderId {
    const raw = localStorage.getItem(STORAGE_KEY);
    return isProviderId(raw) ? raw : "local";
  },
  set(v: ProviderId): void {
    localStorage.setItem(STORAGE_KEY, v);
  },
};

/** Scoped cache key – include providerId to prevent cross-provider cache poisoning. */
export const qk = (providerId: ProviderId, key: string): string[] => ["studio", providerId, key];

export const nextProvider = (current: ProviderId): ProviderId => {
  const idx = PROVIDER_IDS.indexOf(current);
  return PROVIDER_IDS[(idx + 1) % PROVIDER_IDS.length] as ProviderId;
};

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  local: "Local",
  docker: "Docker",
  remote: "Remote",
};
