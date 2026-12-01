import { randomUUID } from "node:crypto";
import { DiscordAPIError, type Client } from "discord.js";
import { ApiError, createTransport } from "./api.ts";

/**
 * Webtickets: het Command Center beheert het hele gesprek. De bot verstuurt alleen nog
 * - een DM aan de melder (antwoord nodig / afgesloten), en
 * - een korte melding met link in één vast staff-kanaal (nieuw ticket / antwoord melder).
 * Er worden geen kanalen of threads aangemaakt.
 */
export type TicketNotification = {
  id: string; ticketId: string; kind: "requester_dm" | "staff_notice";
  reason: "new_ticket" | "requester_reply" | "awaiting_requester" | "closed";
  recipientDiscordId: string | null; channelId: string | null; subject: string; leaseToken: string; leasedUntil: string;
};
export type NotificationFailure = "discord_unavailable" | "dm_closed" | "recipient_unknown" | "channel_unavailable" | "permission_denied" | "outcome_unknown";
export interface NotificationApi {
  claim(worker: string): Promise<TicketNotification[]>;
  complete(n: TicketNotification, worker: string): Promise<void>;
  fail(n: TicketNotification, worker: string, code: NotificationFailure): Promise<void>;
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const snowflake = /^[1-9]\d{16,19}$/;
const record = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === "object" && !Array.isArray(v));
const invalid = (): never => { throw new ApiError("invalid_response", 502); };

export function parseNotification(v: unknown): TicketNotification {
  if (!record(v) || typeof v.id !== "string" || !uuid.test(v.id) || typeof v.ticketId !== "string" || !uuid.test(v.ticketId)
    || typeof v.leaseToken !== "string" || !uuid.test(v.leaseToken) || typeof v.leasedUntil !== "string" || Number.isNaN(Date.parse(v.leasedUntil))
    || typeof v.subject !== "string" || v.subject.length < 1 || v.subject.length > 160
    || !["new_ticket", "requester_reply", "awaiting_requester", "closed"].includes(String(v.reason))) return invalid();
  if (v.kind === "requester_dm") {
    if (typeof v.recipientDiscordId !== "string" || !snowflake.test(v.recipientDiscordId) || v.channelId !== null) return invalid();
  } else if (v.kind === "staff_notice") {
    if (typeof v.channelId !== "string" || !snowflake.test(v.channelId) || v.recipientDiscordId !== null) return invalid();
  } else return invalid();
  return v as TicketNotification;
}

export function createNotificationApi(config: { apiUrl: string; apiKey: string; guildId: string }, fetcher: typeof fetch = fetch): NotificationApi {
  const request = createTransport(config, fetcher);
  const done = async (path: string, body: Record<string, unknown>) => { if ((await request(path, {}, body)).recorded !== true) invalid(); };
  return {
    async claim(worker) {
      const result = await request("ticket-notifications/claim", {}, { worker_id: worker });
      if (!Array.isArray(result.notifications) || result.notifications.length > 10) return invalid();
      return result.notifications.map(parseNotification);
    },
    complete: (n, worker) => done(`ticket-notifications/${n.id}/complete`, { worker_id: worker, lease_token: n.leaseToken }),
    fail: (n, worker, code) => done(`ticket-notifications/${n.id}/fail`, { worker_id: worker, lease_token: n.leaseToken, error_code: code }),
  };
}

/** Onderwerp tonen zonder opmaak of vermeldingen die de melder zelf typte. */
const plain = (value: string) => value.replace(/[\\*_`~|>#[\]()<@]/g, "").replace(/\s+/g, " ").trim().slice(0, 160) || "Ticket";

export function notificationMessage(n: TicketNotification, webUrl: string) {
  const base = new URL("/", webUrl);
  const requesterLink = new URL(`tickets/${n.ticketId}`, base).toString();
  const staffLink = new URL(`app/tickets/${n.ticketId}`, base).toString();
  const subject = plain(n.subject);
  const text = {
    awaiting_requester: `Het BESC-team heeft je antwoord nodig in je ticket „${subject}”. Antwoorden kan op de ticketpagina.`,
    closed: `Je ticket „${subject}” is afgesloten. Bedankt! Heb je nog een vraag, dien dan gerust een nieuw ticket in.`,
    new_ticket: `Nieuw ticket: „${subject}”.`,
    requester_reply: `Nieuw antwoord van de melder in „${subject}”.`,
  }[n.reason];
  const link = n.kind === "requester_dm" ? requesterLink : staffLink;
  return { content: text, allowedMentions: { parse: [] as [] },
    components: [{ type: 1 as const, components: [{ type: 2 as const, style: 5 as const, label: "Ticket openen", url: link }] }] };
}

export class NotificationSendFailure extends Error {
  code: NotificationFailure;
  constructor(code: NotificationFailure) { super(code); this.code = code; }
}

export function failureCode(error: unknown): NotificationFailure {
  if (error instanceof NotificationSendFailure) return error.code;
  if (error instanceof DiscordAPIError) {
    const code = Number(error.code);
    if (code === 50007) return "dm_closed";
    if (code === 10013) return "recipient_unknown";
    if (code === 10003) return "channel_unavailable";
    if (code === 50001 || code === 50013) return "permission_denied";
    return "discord_unavailable";
  }
  return "outcome_unknown";
}

export interface NotificationSender { send(n: TicketNotification): Promise<void>; }

export function createDiscordNotificationSender(client: Client, guildId: string, webUrl: string): NotificationSender {
  return {
    async send(n) {
      const message = notificationMessage(n, webUrl);
      if (n.kind === "requester_dm") {
        const user = await client.users.fetch(n.recipientDiscordId!);
        await user.send(message);
        return;
      }
      const channel = await client.channels.fetch(n.channelId!);
      // Alleen een tekstkanaal binnen de ingestelde server; nooit een DM- of ander kanaal.
      if (!channel || !("guildId" in channel) || channel.guildId !== guildId || !channel.isSendable()) throw new NotificationSendFailure("channel_unavailable");
      await channel.send(message);
    },
  };
}

export function createNotificationWorker(api: NotificationApi, sender: NotificationSender, log: (code: string) => void = () => {}, worker = `notify_${randomUUID().replaceAll("-", "")}`.slice(0, 40)) {
  let running = false;
  return async () => {
    if (running) return;
    running = true;
    try {
      const notifications = await api.claim(worker);
      for (const n of notifications) {
        if (Date.parse(n.leasedUntil) - Date.now() < 10_000) continue;
        try { await sender.send(n); }
        catch (error) {
          try { await api.fail(n, worker, failureCode(error)); } catch { log("notification_failure_ack_unavailable"); }
          continue;
        }
        try { await api.complete(n, worker); }
        catch {
          // Eén herhaalpoging; anders kan de melding na het verlopen van de lease nogmaals verstuurd worden.
          try { await api.complete(n, worker); } catch { log("notification_complete_ack_unavailable"); }
        }
      }
    } catch { log("notification_claim_unavailable"); }
    finally { running = false; }
  };
}
