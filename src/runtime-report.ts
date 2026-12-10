import { ChannelType, type Client, type TextChannel } from "discord.js";
import { ApiError, createTransport } from "./api.ts";

/**
 * Runtimemelding aan het Command Center: de bot is geïnstalleerd en meldt de tekstkanalen van de server.
 * Het CC gebruikt die kanaalcatalogus om het vaste staffkanaal voor ticketmeldingen te kiezen.
 */
export type RuntimeReport = { application_id: string; installed: true; runtime_version: string; features: string[]; channels: { id: string; name: string; type: 0 }[] };

export function createRuntimeApi(config: { apiUrl: string; apiKey: string; guildId: string }, fetcher: typeof fetch = fetch) {
  const request = createTransport(config, fetcher, 8000, 65_536);
  return {
    async report(data: RuntimeReport) {
      if ((await request("bot-runtime/report", {}, data)).recorded !== true) throw new ApiError("invalid_response", 502);
    },
  };
}

export function textChannels(guildId: string, channels: Iterable<unknown>) {
  return [...channels].filter((c): c is TextChannel => Boolean(c && (c as TextChannel).type === ChannelType.GuildText && (c as TextChannel).guildId === guildId))
    .sort((a, b) => a.id.localeCompare(b.id)).slice(0, 50).map(c => ({ id: c.id, name: c.name.slice(0, 100), type: 0 as const }));
}

export async function guildTextChannels(client: Client, guildId: string) {
  const guild = await client.guilds.fetch(guildId);
  return textChannels(guildId, (await guild.channels.fetch()).values());
}
