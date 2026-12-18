/** Store server (edge) settings. A normal cloud API has CULLINOS_MODE unset. */
export function isEdge(): boolean {
  return process.env.CULLINOS_MODE === "edge";
}

/** Cloud side: log changes for orgs with a store server. Off until ops turns it on. */
export function cloudSyncEnabled(): boolean {
  return !isEdge() && process.env.EDGE_SYNC_ENABLED === "true";
}

export type EdgeConfig = {
  orgId: string;
  cloudUrl: string;
  token: string;
};

/** Required env on a store server; throws at boot so a half-configured edge never starts. */
export function edgeConfig(env: NodeJS.ProcessEnv = process.env): EdgeConfig {
  const orgId = env.EDGE_ORG_ID?.trim();
  const cloudUrl = env.CLOUD_API_URL?.trim().replace(/\/$/, "");
  const token = env.EDGE_DEVICE_TOKEN?.trim();
  const missing = [!orgId && "EDGE_ORG_ID", !cloudUrl && "CLOUD_API_URL", !token && "EDGE_DEVICE_TOKEN"].filter(Boolean);
  if (missing.length) throw new Error(`Store server mode needs ${missing.join(", ")}`);
  if (!/^https:\/\//.test(cloudUrl!) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(cloudUrl!)) {
    throw new Error("CLOUD_API_URL must be https (http only for localhost)");
  }
  return { orgId: orgId!, cloudUrl: cloudUrl!, token: token! };
}
