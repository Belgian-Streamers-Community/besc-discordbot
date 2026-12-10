# Webtickets (vanaf december 2026)

Tickets worden ingediend en behandeld in het Command Center (`/tickets` voor melders, `/app/tickets` voor het team).
De bot maakt **geen kanalen of threads** meer voor nieuwe tickets. Hij doet nog twee dingen:

1. **DM aan de melder** wanneer het team op zijn antwoord wacht of het ticket afsluit, met knop "Ticket openen".
2. **Korte melding in één vast staff-kanaal** bij een nieuw ticket of een antwoord van de melder. Het kanaal kies je in het Command Center (Tickets → Meldingskanaal). Geen kanaal gekozen = geen teammelding.

## Instellingen
- Geen ticketinstellingen meer. `/besc ticket openen`, `/besc ticket bekijken` en knoppen of formulieren van oude ticketpanelen antwoorden altijd met een link naar `COMMANDCENTER_WEB_URL/tickets`.
- De vroegere Discord-ticketwerking (intakekanaal, privéthreads, panelen, Ticketing V2) is in december 2026 verwijderd. `DISCORD_TICKET_PARENT_CHANNEL_ID`, `BESC_TICKETING_V2` en `BESC_TICKET_WEB_INTAKE` worden genegeerd en mogen uit het envbestand.
- De meldingsworker start automatisch als de botclient de scope `tickets:deliver` heeft. De runtimemelding (tekstkanalen en rollen) gebruikt `bot-config:report`.

## Goed om te weten
- Een DM komt alleen aan als de melder een server met de bot deelt en DM's van serverleden toestaat. Lukt dat niet, dan toont het Command Center "Niet afgeleverd (melder ontvangt geen DM's)"; de melder ziet het antwoord wel op de ticketpagina.
- De Discord-ID voor de DM komt uit de echte Discord-login van de melder, niet uit een profielveld.
- Meldingen worden minstens één keer verstuurd: als de bevestiging aan het Command Center tweemaal mislukt, kan een DM na één minuut opnieuw verstuurd worden.
