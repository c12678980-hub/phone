import type { HistoryEntry } from './types';

export interface AppConfig {
  supabase: { url: string; anonKey: string } | null;
  turn: boolean;
  maxFileBytes: number;
  pairingTtlSeconds: number;
}

let configPromise: Promise<AppConfig> | null = null;
let clientPromise: Promise<unknown> | null = null;

export function getAppConfig(): Promise<AppConfig> {
  if (!configPromise) {
    configPromise = fetch('/api/config', { headers: { accept: 'application/json' } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => ({
        supabase: data?.supabase ?? null,
        turn: Boolean(data?.turn),
        maxFileBytes: Number(data?.maxFileBytes) || 300 * 1024 * 1024,
        pairingTtlSeconds: Number(data?.pairingTtlSeconds) || 300,
      }))
      .catch(() => ({ supabase: null, turn: false, maxFileBytes: 300 * 1024 * 1024, pairingTtlSeconds: 300 }));
  }
  return configPromise;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function getClient(): Promise<any | null> {
  if (clientPromise) return clientPromise;
  clientPromise = (async () => {
    const config = await getAppConfig();
    if (!config.supabase) return null;
    try {
      const mod: any = await import('@supabase/supabase-js');
      const client = mod.createClient(config.supabase.url, config.supabase.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true },
      });
      const session = await client.auth.getSession();
      if (!session?.data?.session) {
        const signedIn = await client.auth.signInAnonymously();
        if (signedIn.error) return null;
      }
      return client;
    } catch {
      return null;
    }
  })();
  return clientPromise;
}

/** Cloud history is optional: without Supabase configured this returns null. */
export async function cloudLoadHistory(): Promise<HistoryEntry[] | null> {
  const client = await getClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('connection_history')
      .select('id,peer_name,peer_type,role,permissions,started_at,ended_at,duration_seconds,transport')
      .order('ended_at', { ascending: false })
      .limit(30);
    if (error || !Array.isArray(data)) return null;
    return data.map(
      (row: any): HistoryEntry => ({
        id: String(row.id),
        peerName: String(row.peer_name ?? 'Unknown device'),
        peerType: String(row.peer_type ?? ''),
        role: row.role === 'host' ? 'host' : 'controller',
        permissions: Array.isArray(row.permissions) ? row.permissions : [],
        startedAt: new Date(row.started_at ?? row.ended_at).getTime(),
        endedAt: new Date(row.ended_at).getTime(),
        durationSeconds: Number(row.duration_seconds ?? 0),
        transport: String(row.transport ?? 'webrtc'),
        cloud: true,
      }),
    );
  } catch {
    return null;
  }
}

export async function cloudSaveHistory(entry: HistoryEntry): Promise<boolean> {
  const client = await getClient();
  if (!client) return false;
  try {
    const { data: auth } = await client.auth.getUser();
    const userId = auth?.user?.id;
    if (!userId) return false;
    const { error } = await client.from('connection_history').insert({
      user_id: userId,
      peer_name: entry.peerName.slice(0, 64),
      peer_type: entry.peerType.slice(0, 32),
      role: entry.role,
      permissions: entry.permissions,
      started_at: new Date(entry.startedAt).toISOString(),
      ended_at: new Date(entry.endedAt).toISOString(),
      duration_seconds: entry.durationSeconds,
      transport: entry.transport.slice(0, 24),
    });
    return !error;
  } catch {
    return false;
  }
}
