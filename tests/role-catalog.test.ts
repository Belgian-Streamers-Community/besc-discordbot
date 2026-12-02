import test from "node:test";
import assert from "node:assert/strict";
import { createRoleApi, roleCatalog } from "../src/role-catalog.ts";

const guild = "333333333333333333";

test("rolcatalogus: zonder @everyone, zonder dubbels, gesorteerd en begrensd", () => {
  const roles = roleCatalog(guild, [
    { id: guild, name: "@everyone", position: 0, managed: false, colors: { primaryColor: 0 } },
    { id: "444444444444444442", name: "Moderator", position: 4, managed: false, colors: { primaryColor: 0x00ff00 } },
    { id: "444444444444444441", name: " Bestuur ", position: 5, managed: false, colors: { primaryColor: 0xfe0100 } },
    { id: "444444444444444441", name: "Dubbel", position: 9, managed: false },
    { id: "444444444444444443", name: "MEE6", position: 3, managed: true, color: -5 },
    { id: "abc", name: "Kapot", position: 1, managed: false },
    { id: "444444444444444444", name: "   ", position: 2, managed: false },
  ]);
  assert.deepEqual(roles, [
    { id: "444444444444444441", name: "Bestuur", position: 5, color: 0xfe0100, managed: false },
    { id: "444444444444444442", name: "Moderator", position: 4, color: 0x00ff00, managed: false },
    { id: "444444444444444443", name: "MEE6", position: 3, color: 0, managed: true },
  ]);
  const many = Array.from({ length: 300 }, (_, i) => ({ id: String(500000000000000000n + BigInt(i)), name: "Rol " + i, position: i, managed: false }));
  assert.equal(roleCatalog(guild, many).length, 250);
});

test("rolcatalogus: melding naar het Command Center", async () => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  let answer: Record<string, unknown> = { recorded: true, roles: 1 };
  const fetcher = (async (url: URL, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const api = createRoleApi({ apiUrl: "https://cc.example.invalid/api/v1/bot/", apiKey: `bb_fixture.${"a".repeat(43)}`, guildId: guild }, fetcher);
  const roles = [{ id: "444444444444444441", name: "Bestuur", position: 5, color: 0, managed: false }];
  await api.report(roles);
  assert.equal(calls[0].url, "https://cc.example.invalid/api/v1/bot/bot-runtime/roles");
  assert.deepEqual(calls[0].body, { roles, guild_id: guild });
  answer = { error: { code: "server_unavailable" } };
  await assert.rejects(api.report(roles));
});
