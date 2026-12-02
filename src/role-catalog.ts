import { ApiError, createTransport } from "./api.ts";

/** Discordrollen stap 1: de bot meldt alleen de rolcatalogus (geen leden, geen rechten) aan het Command Center. */
export type RoleEntry = { id: string; name: string; position: number; color: number; managed: boolean };
type DiscordRole = { id: string; name: string; position: number; managed: boolean; colors?: { primaryColor: number } | null; color?: number | null };

const snowflake = /^[1-9][0-9]{16,19}$/;

export function roleCatalog(guildId: string, roles: Iterable<DiscordRole>): RoleEntry[] {
  const seen = new Set<string>();
  const result: RoleEntry[] = [];
  for (const r of roles) {
    // @everyone heeft het server-ID als rol-ID en hoort niet in de catalogus.
    if (r.id === guildId || !snowflake.test(r.id) || seen.has(r.id)) continue;
    const name = r.name.trim().slice(0, 100);
    if (!name) continue;
    const raw = r.colors?.primaryColor ?? r.color ?? 0;
    const color = Number.isInteger(raw) && raw >= 0 && raw <= 0xffffff ? raw : 0;
    const position = Number.isInteger(r.position) ? Math.min(Math.max(r.position, 0), 1000) : 0;
    seen.add(r.id);
    result.push({ id: r.id, name, position, color, managed: Boolean(r.managed) });
  }
  return result.sort((a, b) => b.position - a.position || a.id.localeCompare(b.id)).slice(0, 250);
}

export function createRoleApi(config: { apiUrl: string; apiKey: string; guildId: string }, fetcher: typeof fetch = fetch) {
  const request = createTransport(config, fetcher, 8000, 65_536);
  return {
    async report(roles: RoleEntry[]) {
      const r = await request("bot-runtime/roles", {}, { roles });
      if (r.recorded !== true) throw new ApiError("invalid_response", 502);
    },
  };
}
