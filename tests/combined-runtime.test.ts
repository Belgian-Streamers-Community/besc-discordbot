import test from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { loadConfig } from "../src/config.ts";

const guild = "100000000000000001", app = "200000000000000001";
const env = { DISCORD_BOT_TOKEN: "TESTFIXTURE", DISCORD_APPLICATION_ID: app, DISCORD_GUILD_ID: guild,
  COMMANDCENTER_API_URL: "https://fixture.invalid/api/v1/bot/", COMMANDCENTER_WEB_URL: "https://fixture.invalid",
  BESC_BOT_API_KEY: `bb_fixture.${"a".repeat(43)}` };

for (const slots of [false, true]) for (const members of [false, true]) {
  test(`Combined opt-ins remain independent: slots=${slots}, members=${members}`, () => {
    const config = loadConfig({ ...env, BESC_SLOT_WORKER_ENABLED: String(slots), BESC_MEMBER_SYNC_ENABLED: String(members), BESC_BOT_STATE_DIR: tmpdir() });
    assert.equal(config.slotWorkerEnabled === true, slots); assert.equal(config.memberSyncEnabled === true, members);
    assert.equal(config.stateDir, tmpdir());
  });
}
test("Durable workers require absolute storage; former ticket settings do not", () => {
  for (const flags of [{ BESC_SLOT_WORKER_ENABLED: "true" }, { BESC_REWARDS_ENABLED: "true" }, { BESC_DISCORD_EVENTS_ENABLED: "true" }]) {
    assert.throws(() => loadConfig({ ...env, ...flags }));
    assert.throws(() => loadConfig({ ...env, ...flags, BESC_BOT_STATE_DIR: "relative-state" }));
  }
  assert.doesNotThrow(() => loadConfig({ ...env, BESC_TICKETING_V2: "true", DISCORD_TICKET_PARENT_CHANNEL_ID: "" }));
});
