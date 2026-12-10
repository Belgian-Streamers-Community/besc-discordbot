import test from "node:test";
import assert from "node:assert/strict";
import { DiscordAPIError } from "discord.js";
import { createNotificationApi, createNotificationWorker, failureCode, notificationMessage, parseNotification, type NotificationApi, type TicketNotification } from "../src/ticket-notifications.ts";
import { isTicketInteraction, webTicketReply } from "../src/ticket-web.ts";
import { loadConfig } from "../src/config.ts";

const web = "https://cc-dev.example.invalid";
const base = (extra: Partial<TicketNotification> = {}): TicketNotification => ({
  id: "10000000-0000-4000-8000-000000000001", ticketId: "20000000-0000-4000-8000-000000000002", kind: "requester_dm", reason: "awaiting_requester",
  recipientDiscordId: "666666666666666666", channelId: null, subject: "Mijn stream crasht", leaseToken: "30000000-0000-4000-8000-000000000003",
  leasedUntil: new Date(Date.now() + 60_000).toISOString(), ...extra });

test("melding wordt strikt gecontroleerd", () => {
  assert.equal(parseNotification(base()).kind, "requester_dm");
  assert.equal(parseNotification(base({ kind: "staff_notice", reason: "new_ticket", recipientDiscordId: null, channelId: "444444444444444444" })).kind, "staff_notice");
  for (const bad of [base({ channelId: "444444444444444444" }), base({ recipientDiscordId: "abc" }), base({ kind: "x" as never }), base({ reason: "y" as never }), base({ subject: "" })])
    assert.throws(() => parseNotification(bad));
});

test("berichten linken naar de juiste pagina en negeren vermeldingen", () => {
  const dm = notificationMessage(base(), web);
  assert.match(dm.content, /antwoord nodig/);
  assert.equal(dm.components[0].components[0].url, `${web}/tickets/20000000-0000-4000-8000-000000000002`);
  assert.deepEqual(dm.allowedMentions, { parse: [] });
  const closed = notificationMessage(base({ reason: "closed" }), web);
  assert.match(closed.content, /afgesloten/);
  const staff = notificationMessage(base({ kind: "staff_notice", reason: "requester_reply", recipientDiscordId: null, channelId: "444444444444444444", subject: "@everyone **hoi** <@1>" }), web);
  assert.equal(staff.components[0].components[0].url, `${web}/app/tickets/20000000-0000-4000-8000-000000000002`);
  assert.doesNotMatch(staff.content, /@|\*|<|>/);
});

test("Discordfouten: gesloten DM's zijn definitief", () => {
  const err = (code: number) => new DiscordAPIError({ code, message: "x" }, code, 403, "POST", "https://discord.invalid", {});
  assert.equal(failureCode(err(50007)), "dm_closed");
  assert.equal(failureCode(err(10013)), "recipient_unknown");
  assert.equal(failureCode(err(50013)), "permission_denied");
  assert.equal(failureCode(err(500)), "discord_unavailable");
  assert.equal(failureCode(new Error("x")), "outcome_unknown");
});

test("worker: versturen, bevestigen en fout melden", async () => {
  const calls: string[] = [];
  const items = [base(), base({ id: "10000000-0000-4000-8000-000000000009" }), base({ id: "10000000-0000-4000-8000-00000000000a", leasedUntil: new Date(Date.now() + 1000).toISOString() })];
  const api: NotificationApi = { claim: async () => items, complete: async n => { calls.push(`complete:${n.id.slice(-1)}`); }, fail: async (n, _w, code) => { calls.push(`fail:${n.id.slice(-1)}:${code}`); } };
  const sent: string[] = [];
  const worker = createNotificationWorker(api, { send: async n => { if (n.id.endsWith("9")) throw new DiscordAPIError({ code: 50007, message: "x" }, 50007, 403, "POST", "u", {}); sent.push(n.id); } });
  await worker();
  assert.deepEqual(calls, ["complete:1", "fail:9:dm_closed"]);
  assert.deepEqual(sent, [items[0].id], "bijna verlopen lease wordt niet verstuurd");
});

test("API: paden en antwoorden", async () => {
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  const fetcher = (async (url: URL, init: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init.body)) });
    const body = String(url).endsWith("claim") ? { notifications: [base()] } : { recorded: true };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const api = createNotificationApi({ apiUrl: "https://cc.example.invalid/api/v1/bot/", apiKey: `bb_fixture.${"a".repeat(43)}`, guildId: "333333333333333333" }, fetcher);
  const [n] = await api.claim("notify_worker_01");
  await api.complete(n, "notify_worker_01");
  await api.fail(n, "notify_worker_01", "dm_closed");
  assert.deepEqual(requests.map(r => r.url.replace("https://cc.example.invalid/api/v1/bot/", "")), ["ticket-notifications/claim", `ticket-notifications/${n.id}/complete`, `ticket-notifications/${n.id}/fail`]);
  assert.deepEqual(requests[2].body, { worker_id: "notify_worker_01", lease_token: n.leaseToken, error_code: "dm_closed", guild_id: "333333333333333333" });
});

test("tickets in Discord verwijzen altijd naar de ticketpagina", () => {
  const reply = webTicketReply(`${web}/`);
  assert.equal(reply.components[0].components[0].url, `${web}/tickets`);
  const component = (kind: "button" | "menu" | "modal", customId: string) => ({ isChatInputCommand: () => false, isButton: () => kind === "button",
    isStringSelectMenu: () => kind === "menu", isModalSubmit: () => kind === "modal", customId }) as never;
  const slash = (group: string | null, sub: string) => ({ isChatInputCommand: () => true, commandName: "besc", options: { getSubcommandGroup: () => group, getSubcommand: () => sub } }) as never;
  assert.equal(isTicketInteraction(component("button", "besc:v2:p:abc")), true, "knop van een oud paneel");
  assert.equal(isTicketInteraction(component("menu", "besc:v2:choose:abc")), true);
  assert.equal(isTicketInteraction(component("modal", "besc:ticket:open:v1")), true, "een nog openstaand oud formulier");
  assert.equal(isTicketInteraction(component("button", "besc:r:x")), false);
  assert.equal(isTicketInteraction(slash("ticket", "openen")), true);
  assert.equal(isTicketInteraction(slash("ticket", "bekijken")), true);
  assert.equal(isTicketInteraction(slash(null, "status")), false);
});

test("configuratie: instellingen van de vroegere Discord-ticketwerking worden genegeerd", () => {
  const env = { DISCORD_BOT_TOKEN: "x", DISCORD_APPLICATION_ID: "111111111111111111", DISCORD_GUILD_ID: "222222222222222222",
    COMMANDCENTER_API_URL: "https://cc.example.invalid/api/v1/bot/", COMMANDCENTER_WEB_URL: "https://cc.example.invalid", BESC_BOT_API_KEY: `bb_fixture.${"a".repeat(43)}` };
  const legacy = { DISCORD_TICKET_PARENT_CHANNEL_ID: "333333333333333333", BESC_TICKETING_V2: "true", BESC_TICKET_WEB_INTAKE: "true" };
  assert.deepEqual(loadConfig({ ...env, ...legacy }), loadConfig(env));
});
