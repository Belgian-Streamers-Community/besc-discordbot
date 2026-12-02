import { randomUUID } from "node:crypto";
import { ApiError, createTransport } from "./api.ts";

/**
 * Discordrollen stap 3: ledensynchronisatie naar het Command Center.
 * Alleen Discord-ID, gebruikersnaam, weergavenaam, rol-ID's en lid-sinds. Bots worden overgeslagen.
 * Het CC bewaart zelf alleen leden met een CC-account of een gekoppelde functierol.
 */
export type MemberEntry = { id: string; username: string; display_name: string | null; role_ids: string[]; joined_at: string | null };
export type MemberLike = {
  id: string; nickname?: string | null; joinedAt?: Date | null;
  user: { id: string; username: string; globalName?: string | null; bot?: boolean };
  roles: { cache: { keys(): Iterable<string> } };
};
export interface MemberApi {
  event(present: true, member: MemberEntry): Promise<void>;
  event(present: false, member: { id: string }): Promise<void>;
  page(syncId: string, page: number, final: boolean, members: MemberEntry[]): Promise<void>;
}

const snowflake = /^[1-9][0-9]{16,19}$/;
const PAGE = 200;

export function memberEntry(guildId: string, m: MemberLike): MemberEntry | null {
  if (m.user.bot || !snowflake.test(m.id)) return null;
  const username = m.user.username.trim().slice(0, 40);
  if (!username) return null;
  const shown = (m.nickname ?? m.user.globalName ?? "").trim().slice(0, 100);
  const roles = [...new Set([...m.roles.cache.keys()].filter(r => r !== guildId && snowflake.test(r)))].sort().slice(0, 250);
  return { id: m.id, username, display_name: shown || null, role_ids: roles, joined_at: m.joinedAt ? m.joinedAt.toISOString() : null };
}

export function sameMember(a: MemberEntry | null, b: MemberEntry | null) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createMemberApi(config: { apiUrl: string; apiKey: string; guildId: string }, fetcher: typeof fetch = fetch): MemberApi {
  const request = createTransport(config, fetcher, 15000, 65_536);
  const recorded = async (path: string, body: Record<string, unknown>) => { if ((await request(path, {}, body)).recorded !== true) throw new ApiError("invalid_response", 502); };
  return {
    event: (present: boolean, member: MemberEntry | { id: string }) => recorded("bot-runtime/members", { present, member }),
    page: (sync_id, page, final, members) => recorded("bot-runtime/members/sync", { sync_id, page, final, members }),
  } as MemberApi;
}

export function createMemberSync(api: MemberApi, guildId: string, fetchAll: () => Promise<Iterable<MemberLike>>, log: (code: string) => void) {
  let running = false;
  return {
    /** Volledige lijst in genummerde pagina's; het CC markeert pas na de laatste pagina wie vertrokken is. */
    async full() {
      if (running) return; running = true;
      try {
        const entries = [...await fetchAll()].map(m => memberEntry(guildId, m)).filter((e): e is MemberEntry => e !== null);
        const syncId = randomUUID();
        const pages = Math.max(1, Math.ceil(entries.length / PAGE));
        for (let p = 0; p < pages; p++) await api.page(syncId, p, p === pages - 1, entries.slice(p * PAGE, (p + 1) * PAGE));
      } catch { log("member_sync_unavailable"); }
      finally { running = false; }
    },
    async joined(m: MemberLike) { const e = memberEntry(guildId, m); if (e) await api.event(true, e).catch(() => log("member_event_unavailable")); },
    async changed(before: MemberLike | null, after: MemberLike) {
      const next = memberEntry(guildId, after);
      if (!next || (before && sameMember(memberEntry(guildId, before), next))) return;
      await api.event(true, next).catch(() => log("member_event_unavailable"));
    },
    async left(id: string, bot = false) { if (!bot && snowflake.test(id)) await api.event(false, { id }).catch(() => log("member_event_unavailable")); },
  };
}
