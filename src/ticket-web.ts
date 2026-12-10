import { MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction } from "discord.js";

type Interaction = ChatInputCommandInteraction | ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

/**
 * Tickets lopen volledig via het Command Center. Elke ticketinteractie in Discord (/besc ticket …,
 * of een knop/keuzemenu/formulier van een oud ticketpaneel) krijgt een link naar de ticketpagina.
 */
export function isTicketInteraction(i: Interaction) {
  if (i.isChatInputCommand()) return i.commandName === "besc" && i.options.getSubcommandGroup(false) === "ticket";
  if (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) return i.customId.startsWith("besc:v2:") || i.customId.startsWith("besc:ticket:");
  return false;
}

export function webTicketReply(webUrl: string) {
  const url = new URL("tickets", new URL("/", webUrl)).toString();
  return {
    content: "Tickets dien je in op de BESC-ticketpagina. Log in met Discord; daar volg je ook het hele gesprek. Je krijgt een DM wanneer we je antwoord nodig hebben of je ticket afsluiten.",
    components: [{ type: 1 as const, components: [{ type: 2 as const, style: 5 as const, label: "Naar de ticketpagina", url }] }],
    flags: MessageFlags.Ephemeral as const, allowedMentions: { parse: [] as [] },
  };
}
