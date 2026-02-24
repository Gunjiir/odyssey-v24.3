type ProviderRole = "identity" | "scenery";

export type ProviderUsageState = {
  identity: "replicate" | "disabled";
  scenery: string;
  used: Record<string, number>;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function sanitizeKey(value: string): string {
  return value.replace(/[^a-zA-Z0-9_]/g, "_");
}

function canonicalProviderName(value: string): string {
  if (value === "sdxl-ip-adapter") return "replicate";
  return value;
}

export function initProviderUsage(params: {
  identityEnabled: boolean;
  sceneryProvider: string;
}): ProviderUsageState {
  return {
    identity: params.identityEnabled ? "replicate" : "disabled",
    scenery: params.sceneryProvider,
    used: {
      replicateIdentityCalls: 0,
      openaiImageCalls: 0
    }
  };
}

export function registerProviderCall(
  state: ProviderUsageState,
  params: { provider: string; role: ProviderRole }
) {
  const provider = canonicalProviderName(params.provider || "unknown");
  const key = `${sanitizeKey(provider)}Calls`;
  state.used[key] = (state.used[key] ?? 0) + 1;
  if (provider === "openai_image") {
    state.used.openaiImageCalls = (state.used.openaiImageCalls ?? 0) + 1;
  }
  if (params.role === "identity" && provider === "replicate") {
    state.used.replicateIdentityCalls = (state.used.replicateIdentityCalls ?? 0) + 1;
  }
}

export function withProvidersInMetadata(metadata: unknown, usage: ProviderUsageState) {
  const root = asRecord(metadata);
  const ops = asRecord(root.ops);
  return {
    ...root,
    ops: {
      ...ops,
      providers: {
        identity: usage.identity,
        scenery: usage.scenery,
        used: { ...usage.used }
      }
    }
  };
}
