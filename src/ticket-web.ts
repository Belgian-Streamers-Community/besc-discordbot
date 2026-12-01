import { MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction } from "discord.js";

type Interaction = ChatInputCommandInteraction | ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

/** Ticket openen via Discord (slash of paneel). Formulieren die al open stonden (modal) laten we afwerken. */
export function isTicketIntakeInteraction(i: Interaction) {
  if (i.isChatInputCommand()) return i.commandName === "besc" && i.options.getSubcommandGroup(false) === "ticket" && i.options.getSubcommand(false) === "openen";
  if (i.isButton() || i.isStringSelectMenu()) return i.customId.startsWith("besc:v2:");
  return false;
}

export function webIntakeReply(webUrl: string) {
  const url = new URL("tickets", new URL("/", webUrl)).toString();
  return {
    content: "Tickets dien je voortaan in op de BESC-ticketpagina. Log in met Discord; daar volg je ook het hele gesprek. Je krijgt een DM wanneer we je antwoord nodig hebben of je ticket afsluiten.",
    components: [{ type: 1 as const, components: [{ type: 2 as const, style: 5 as const, label: "Ticket indienen", url }] }],
    flags: MessageFlags.Ephemeral as const, allowedMentions: { parse: [] as [] },
  };
}
