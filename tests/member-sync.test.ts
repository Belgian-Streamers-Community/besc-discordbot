import test from "node:test";
import assert from "node:assert/strict";
import { GatewayIntentBits } from "discord.js";
import { createMemberApi, createMemberSync, memberEntry, type MemberApi, type MemberLike } from "../src/member-sync.ts";
import { gatewayIntents } from "../src/rewards-runtime.ts";
import { loadConfig } from "../src/config.ts";

const guild = "333333333333333333";
const like = (id: string, roles: string[], extra: Partial<MemberLike> & { bot?: boolean; nick?: string | null } = {}): MemberLike => ({
  id, nickname: extra.nick ?? null, joinedAt: new Date("2026-11-01T10:00:00Z"),
  user: { id, username: "lid" + id.slice(-3), globalName: "Lid " + id.slice(-3), bot: extra.bot ?? false },
  roles: { cache: new Map([[guild, {}], ...roles.map(r => [r, {}] as [string, object])]) },
});

test("ledengegevens: minimaal, zonder @everyone en bots", () => {
  assert.deepEqual(memberEntry(guild, like("444444444444444441", ["555555555555555552", "555555555555555551"], { nick: "Bijnaam" })),
    { id: "444444444444444441", username: "lid441", display_name: "Bijnaam", role_ids: ["555555555555555551", "555555555555555552"], joined_at: "2026-11-01T10:00:00.000Z" });
  assert.equal(memberEntry(guild, like("444444444444444442", [], { bot: true })), null);
});

test("volledige synchronisatie in genummerde pagina's; gebeurtenissen alleen bij echte wijziging", async () => {
  const calls: unknown[][] = [];
  const api: MemberApi = { event: (async (...a: unknown[]) => { calls.push(["event", ...a]); }) as MemberApi["event"], page: async (...a) => { calls.push(["page", ...a]); } };
  const all = Array.from({ length: 450 }, (_, i) => like(String(400000000000000000n + BigInt(i)), []));
  const sync = createMemberSync(api, guild, async () => [...all, like("444444444444444449", [], { bot: true })], () => {});
  await sync.full();
  const pages = calls.filter(c => c[0] === "page");
  assert.deepEqual(pages.map(c => [c[2], c[3], (c[4] as unknown[]).length]), [[0, false, 200], [1, false, 200], [2, true, 50]]);
  assert.equal(new Set(pages.map(c => c[1])).size, 1, "één sync-ID");
  calls.length = 0;
  const empty = createMemberSync(api, guild, async () => [], () => {});
  await empty.full();
  assert.deepEqual(calls.map(c => [c[0], c[2], c[3]]), [["page", 0, true]], "lege server: één afsluitende pagina");
  calls.length = 0;
  const a = like("444444444444444441", ["555555555555555551"]);
  await sync.changed(a, like("444444444444444441", ["555555555555555551"]));
  assert.equal(calls.length, 0);
  await sync.changed(a, like("444444444444444441", ["555555555555555552"]));
  await sync.left("444444444444444441");
  await sync.left("444444444444444442", true);
  assert.deepEqual(calls.map(c => [c[0], c[1]]), [["event", true], ["event", false]]);
  const codes: string[] = [];
  const broken = createMemberSync({ ...api, page: async () => { throw new Error("x"); } }, guild, async () => all, c => codes.push(c));
  await broken.full();
  assert.deepEqual(codes, ["member_sync_unavailable"]);
});

test("API-aanroepen en instelling", async () => {
  const seen: { url: string; body: Record<string, unknown> }[] = [];
  const fetcher = (async (url: URL, init: RequestInit) => { seen.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ recorded: true }), { status: 200, headers: { "content-type": "application/json" } }); }) as typeof fetch;
  const api = createMemberApi({ apiUrl: "https://cc.example.invalid/api/v1/bot/", apiKey: `bb_fixture.${"a".repeat(43)}`, guildId: guild }, fetcher);
  await api.event(false, { id: "444444444444444441" });
  await api.page("20000000-0000-4000-8000-000000000002", 0, true, []);
  assert.deepEqual(seen.map(s => s.url.split("/bot/")[1]), ["bot-runtime/members", "bot-runtime/members/sync"]);
  assert.deepEqual(seen[0].body, { present: false, member: { id: "444444444444444441" }, guild_id: guild });
  assert.ok(gatewayIntents(false, false, true).includes(GatewayIntentBits.GuildMembers));
  assert.ok(!gatewayIntents(false, false).includes(GatewayIntentBits.GuildMembers));
  const base = { DISCORD_BOT_TOKEN: "x", DISCORD_APPLICATION_ID: "1558542661265129474", DISCORD_GUILD_ID: guild, COMMANDCENTER_API_URL: "https://cc.example.invalid/api/v1/bot/",
    COMMANDCENTER_WEB_URL: "https://cc.example.invalid", BESC_BOT_API_KEY: `bb_fixture.${"a".repeat(43)}` };
  assert.equal(loadConfig(base).memberSyncEnabled, undefined, "standaard uit");
  assert.equal(loadConfig({ ...base, BESC_MEMBER_SYNC_ENABLED: "true" }).memberSyncEnabled, true);
  assert.throws(() => loadConfig({ ...base, BESC_MEMBER_SYNC_ENABLED: "ja" }));
});
