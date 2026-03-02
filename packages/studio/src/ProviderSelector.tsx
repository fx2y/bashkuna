/**
 * C5.T4.2: ProviderSelector – dropdown persisted in localStorage.
 * ST.C5.08: provider persistence. ST.C5.09: scoped query keys.
 */
import { useState } from "react";
import { PROVIDER_LABELS, type ProviderId, providerStore } from "./provider-store.js";

const selectStyle: React.CSSProperties = {
  background: "#252526",
  color: "#ccc",
  border: "1px solid #444",
  borderRadius: "3px",
  padding: "2px 4px",
  fontSize: "11px",
};

export interface ProviderSelectorProps {
  value?: ProviderId;
  onProviderChange?: (id: ProviderId) => void;
}

export function ProviderSelector({ value, onProviderChange }: ProviderSelectorProps) {
  const [localProvider, setLocalProvider] = useState<ProviderId>(providerStore.get);
  const provider = value ?? localProvider;

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value as ProviderId;
    providerStore.set(id);
    if (value == null) setLocalProvider(id);
    onProviderChange?.(id);
  };

  return (
    <div
      data-testid="provider-selector"
      style={{
        display: "flex",
        alignItems: "center",
        gap: "6px",
        padding: "4px 8px",
        fontSize: "11px",
        color: "#ccc",
        borderBottom: "1px solid #333",
      }}
    >
      <span style={{ color: "#569cd6" }}>Provider:</span>
      <select
        data-testid="provider-select"
        style={selectStyle}
        value={provider}
        onChange={handleChange}
      >
        {(Object.entries(PROVIDER_LABELS) as [ProviderId, string][]).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
