import { createEventSyncApi } from './event-sync-api.ts';
import { createEventSyncDiscord } from './event-sync-discord.ts';
import { createEventSyncWorker } from './event-sync-worker.ts';
import { createEventInterestWorker } from './event-interest-worker.ts';
import { FileEventSyncState } from './event-sync-state.ts';
import { Client, Events, MessageFlags } from "discord.js";
import { loadConfig } from "./config.ts";
import { createApi } from "./api.ts";
import { createCommandHandler } from "./handler.ts";
import { createDiscordNotificationSender, createNotificationApi, createNotificationWorker } from "./ticket-notifications.ts";
import { isTicketInteraction, webTicketReply } from "./ticket-web.ts";
import { createRuntimeApi, guildTextChannels } from "./runtime-report.ts";
import { createRoleApi, roleCatalog } from "./role-catalog.ts";
import { createMemberApi, createMemberSync } from "./member-sync.ts";
import { createSlotApi, slotScope } from "./slot-api.ts";
import { createSlotDiscord } from "./slot-discord.ts";
import { FileSlotState } from "./slot-state.ts";
import { createSlotWorker } from "./slot-worker.ts";
import { FileRewardState } from "./rewards-state.ts";
import { rewardScopes, rewardActivityScope } from "./rewards-api.ts";
import { createRewardsRuntime, gatewayIntents } from "./rewards-runtime.ts";
import { isRewardsInteraction } from "./rewards-handler.ts";
import { campaignScope,campaignSubmitScope, createCampaignApi } from './campaign-api.ts';
import { createCampaignHandler, isCampaignInteraction } from './campaign-handler.ts';

async function main() {
  const config = loadConfig();
  const api = createApi(config);
  // Validate the restricted client identity before starting the Discord connection.
  const identity = await api.identity();
  if (config.eventSyncEnabled && (identity.readOnly || !identity.scopes.includes('events:sync'))) throw Error('Eventworker mist events:sync.');
  if (config.eventInterestEnabled && !identity.scopes.includes('events:interest')) throw Error('Interesseworker mist events:interest.');
  const campaigns = config.campaignsEnabled && identity.scopes.includes(campaignScope)
    ? createCampaignHandler(createCampaignApi(config), {...config,submissionsEnabled:config.campaignSubmissionsEnabled&&identity.scopes.includes(campaignSubmitScope)}, undefined, code => console.error(JSON.stringify({ type: 'campaign', code }))) : undefined;
  if (!["identity:read", "account:read", "events:read"].every(s => identity.scopes.includes(s))) throw Error("API-client mist benodigde leesrechten.");
  if (config.slotWorkerEnabled && !identity.scopes.includes(slotScope)) throw Error("Slotworker mist slots:deliver.");
  const rewardsLog = (code: string) => console.error(JSON.stringify({ type: "rewards", code }));
  let rewardJournal: FileRewardState | undefined;
  if (config.rewardsEnabled) {
    if (!rewardScopes.every(s => identity.scopes.includes(s))) rewardsLog("rewards_scopes_missing");
    else try { rewardJournal = new FileRewardState(config.stateDir!, { apiUrl: config.apiUrl, guildId: config.guildId, applicationId: config.applicationId, clientId: identity.clientId }); }
    catch { rewardsLog("rewards_state_unavailable"); }
  }
  const rewardActivity = Boolean(rewardJournal && config.rewardsActivityEnabled && identity.scopes.includes(rewardActivityScope));
  if (config.rewardsActivityEnabled && !rewardActivity) rewardsLog("rewards_activity_unavailable");
  // Ledensynchronisatie gebruikt dezelfde rapportagescope als de rolcatalogus.
  const memberSyncActive = Boolean(config.memberSyncEnabled && !identity.readOnly && identity.scopes.includes("bot-config:report"));
  if (config.memberSyncEnabled && !memberSyncActive) console.error(JSON.stringify({ type: "members", code: "member_sync_scope_missing" }));
  const client = new Client({ intents: gatewayIntents(false, rewardActivity, memberSyncActive),
    rest: { timeout: 8000, retries: 0, rejectOnRateLimit: () => true }, allowedMentions: { parse: [] } });
  const handler = createCommandHandler(api, config.guildId, undefined, record => console.error(JSON.stringify(record)), config.webUrl);
  const log = (code: string) => console.error(JSON.stringify({ type: "ticket", code }));
  // Tickets lopen volledig via het Command Center; de bot verstuurt alleen DM's en teammeldingen.
  const notificationWorker = !identity.readOnly && identity.scopes.includes("tickets:deliver")
    ? createNotificationWorker(createNotificationApi(config), createDiscordNotificationSender(client, config.guildId, config.webUrl), log) : undefined;
  const roleApi = createRoleApi(config);
  // Runtimemelding (kanalen + rollen) alleen met de rapportagescope.
  const runtimeApi = !identity.readOnly && identity.scopes.includes("bot-config:report") ? createRuntimeApi(config) : undefined;
  const memberLog = (code: string) => console.error(JSON.stringify({ type: "members", code }));
  const members = memberSyncActive ? createMemberSync(createMemberApi(config), config.guildId,
    async () => (await (await client.guilds.fetch(config.guildId)).members.fetch()).values(), memberLog) : undefined;
  let reporting = false;
  const report = async () => {
    if (!runtimeApi || reporting) return; reporting = true;
    try { await runtimeApi.report({ application_id: config.applicationId, installed: true, runtime_version: "2.1.0", features: [], channels: await guildTextChannels(client, config.guildId) }); }
    catch { log("runtime_report_unavailable"); }
    // Rolcatalogus apart: een fout hier blokkeert de kanaalmelding niet (en omgekeerd).
    try { const guild = await client.guilds.fetch(config.guildId); await roleApi.report(roleCatalog(config.guildId, (await guild.roles.fetch()).values())); }
    catch { log("roles_report_unavailable"); }
    finally { reporting = false; }
  };
  const timers: ReturnType<typeof setInterval>[] = [];
  const slotLog = (code: string) => console.error(JSON.stringify({ type: "slot", code }));
  // Open the bound durable journal only when explicitly enabled. The default performs zero slot requests.
  let slotState: FileSlotState | undefined;
  try { if (config.slotWorkerEnabled) slotState = new FileSlotState(config.stateDir!, {
    apiUrl: config.apiUrl, guildId: config.guildId, applicationId: config.applicationId, clientId: identity.clientId }); }
  catch (e) { rewardJournal?.close(); client.destroy(); throw e; }
  const slots = slotState ? createSlotWorker(createSlotApi(config), createSlotDiscord(config.token), slotState, slotLog) : undefined;
  const eventLog = (code: string) => console.error(JSON.stringify({ type: 'event', code }));
  let eventState: FileEventSyncState | undefined;
  if (config.eventSyncEnabled) {
    try { eventState = new FileEventSyncState(config.stateDir!, { apiUrl: config.apiUrl, guildId: config.guildId, applicationId: config.applicationId, clientId: identity.clientId }); }
    catch (e) { slotState?.close(); rewardJournal?.close(); client.destroy(); throw e; }
  }
  const eventApi = eventState ? createEventSyncApi(config) : undefined;
  const eventDiscord = eventState ? createEventSyncDiscord(config) : undefined;
  const eventWorker = eventState && eventApi && eventDiscord ? createEventSyncWorker(eventApi, eventDiscord, eventState, eventLog) : undefined;
  const interestWorker = config.eventInterestEnabled && eventApi && eventDiscord ? createEventInterestWorker(eventApi, eventDiscord, eventLog) : undefined;
  const rewards = rewardJournal ? createRewardsRuntime(client, config, rewardJournal, rewardActivity, rewardsLog) : undefined;
  let enabled = false;
  client.once(Events.ClientReady, ready => { void (async () => {
    if (ready.application.id !== config.applicationId) {
      console.error("Bot-token hoort niet bij de ingestelde applicatie."); slotState?.close(); eventState?.close(); rewardJournal?.close(); client.destroy(); process.exitCode = 1; return;
    }
    enabled = true;
    if (rewards) { await rewards.start(); console.info("BESC Bucks en XP ingeschakeld; automatische activiteit heeft een afzonderlijke opt-in."); }
    if (eventWorker) { void eventWorker.tick(); timers.push(setInterval(() => { void eventWorker.tick(); }, 30_000)); }
    if (interestWorker) { void interestWorker.tick(); timers.push(setInterval(() => { void interestWorker.tick(); }, 300_000)); }
    if (slots) { void slots.tick(); timers.push(setInterval(() => { void slots.tick(); }, 15_000)); }
    console.info("BESC-bot verbonden. Alleen /besc; geen moderatie of rolbeheer.");
    // Eerst de runtimemelding: het CC aanvaardt ledenlijsten pas van een client die zich voor deze server heeft aangemeld.
    if (runtimeApi) { await report(); timers.push(setInterval(() => { void report(); }, 60_000)); }
    if (members) { void members.full(); timers.push(setInterval(() => { void members.full(); }, 24 * 3600_000)); console.info("Ledensynchronisatie naar het Command Center actief (zonder effect op toegang)."); }
    if (notificationWorker) { void notificationWorker(); timers.push(setInterval(() => { void notificationWorker(); }, 10_000)); console.info("Ticketmeldingen (DM en teamkanaal) actief."); }
    console.info("Tickets via het Command Center; /besc ticket verwijst naar de ticketpagina.");
  })().catch(async () => { log("ticket_startup_configuration_unavailable"); await Promise.all([rewards?.stop(), eventWorker?.stop(), interestWorker?.stop()]); eventState?.close(); slotState?.close(); client.destroy(); process.exitCode = 1; });
  });
  client.on(Events.InteractionCreate, interaction => {
    if (!enabled || !(interaction.isChatInputCommand() || interaction.isModalSubmit() || interaction.isButton() || interaction.isStringSelectMenu())) return;
    void (async () => {
      if (interaction.isChatInputCommand() && isCampaignInteraction(interaction)) {
        if (campaigns) await campaigns(interaction);
        else await interaction.reply({ content: 'Campagnes zijn hier nog niet ingeschakeld of vereisen beheercontrole.', flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        return;
      }
      if ((interaction.isChatInputCommand() || interaction.isButton() || interaction.isStringSelectMenu()) && isRewardsInteraction(interaction)) {
        if (rewards) await rewards.handler(interaction);
        else await interaction.reply({ content: "BESC Bucks en XP is hier nog niet ingeschakeld of vereist beheercontrole.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (isTicketInteraction(interaction)) { await interaction.reply(webTicketReply(config.webUrl)); return; }
      if (interaction.isChatInputCommand()) await handler(interaction);
    })().catch(() => log("ticket_interaction_unavailable"));
  });
  client.on(Events.MessageCreate, message => { if (enabled) rewards?.message(message); });
  client.on(Events.ShardResume, () => { if (enabled) rewards?.resumed(); });
  if (rewardActivity && rewards) {
    client.on(Events.VoiceStateUpdate, (_old, next) => { if (enabled) rewards.voice(next.guild.id); });
    client.on(Events.ShardDisconnect, () => rewards.disconnected());
    client.on(Events.ShardReconnecting, () => rewards.disconnected());
    client.on(Events.Invalidated, () => rewards.disconnected());
    client.on(Events.ShardReady, () => { if (enabled) rewards.resumed(); });
    client.on(Events.GuildUnavailable, guild => { if (guild.id === config.guildId) rewards.disconnected(); });
    client.on(Events.GuildAvailable, guild => { if (enabled && guild.id === config.guildId) rewards.resumed(); });
  }
  if (members) {
    client.on(Events.GuildMemberAdd, m => { if (enabled && m.guild.id === config.guildId) void members.joined(m); });
    client.on(Events.GuildMemberUpdate, (before, after) => { if (enabled && after.guild.id === config.guildId) void members.changed(before.partial ? null : before, after); });
    client.on(Events.GuildMemberRemove, m => { if (enabled && m.guild.id === config.guildId) void members.left(m.id, Boolean(m.user?.bot)); });
  }
  client.on(Events.Error, () => console.error("Discord-verbinding meldt een fout."));
  const stop = () => { enabled = false; for (const timer of timers) clearInterval(timer);
    void (async () => { await Promise.all([slots?.stop(), rewards?.stop(), eventWorker?.stop(), interestWorker?.stop()]); eventState?.close(); slotState?.close(); client.destroy(); })().catch(() => { client.destroy(); process.exitCode = 1; }); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try { await client.login(config.token); } catch (e) { await Promise.all([rewards?.stop(), eventWorker?.stop(), interestWorker?.stop()]); eventState?.close(); slotState?.close(); throw e; }
}
main().catch(() => { console.error("Bot niet gestart. Controleer instellingen en API-bereikbaarheid; geheimen worden niet gelogd."); process.exitCode = 1; });
