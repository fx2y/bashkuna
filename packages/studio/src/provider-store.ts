/**
 * C5.T4.2: Provider persistence and scoped query keys.
 * ST.C5.08 + ST.C5.09.
 * localStorage key: "studio.provider"; valid ids: local|docker|remote.
 */

export type ProviderId = "local" | "docker" | "remote";

const STORAGE_KEY = "studio.provider";

export const providerStore = {
  get(): ProviderId {
    return (localStorage.getItem(STORAGE_KEY) as ProviderId | null) ?? "local";
  },
  set(v: ProviderId): void {
    localStorage.setItem(STORAGE_KEY, v);
  },
};

/** Scoped cache key – include providerId to prevent cross-provider cache poisoning. */
export const qk = (providerId: ProviderId, key: string): string[] => ["studio", providerId, key];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  local: "Local",
  docker: "Docker",
  remote: "Remote",
};
