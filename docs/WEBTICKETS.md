# Webtickets (vanaf december 2026)

Tickets worden ingediend en behandeld in het Command Center (`/tickets` voor melders, `/app/tickets` voor het team).
De bot maakt **geen kanalen of threads** meer voor nieuwe tickets. Hij doet nog twee dingen:

1. **DM aan de melder** wanneer het team op zijn antwoord wacht of het ticket afsluit, met knop "Ticket openen".
2. **Korte melding in één vast staff-kanaal** bij een nieuw ticket of een antwoord van de melder. Het kanaal kies je in het Command Center (Tickets → Meldingskanaal). Geen kanaal gekozen = geen teammelding.

## Instellingen
- `BESC_TICKET_WEB_INTAKE=true`: de bestaande ticketknop(pen) en `/besc ticket openen` antwoorden met een link naar `COMMANDCENTER_WEB_URL/tickets`. Formulieren die al open stonden worden nog afgewerkt; `/besc ticket bekijken` en lopende Discordthreads blijven werken tot die tickets gesloten zijn.
- De meldingsworker start automatisch als de botclient de scope `tickets:deliver` heeft (zoals nu). Geen nieuwe scope of sleutel nodig.

## Goed om te weten
- Een DM komt alleen aan als de melder een server met de bot deelt en DM's van serverleden toestaat. Lukt dat niet, dan toont het Command Center "Niet afgeleverd (melder ontvangt geen DM's)"; de melder ziet het antwoord wel op de ticketpagina.
- De Discord-ID voor de DM komt uit de echte Discord-login van de melder, niet uit een profielveld.
- Meldingen worden minstens één keer verstuurd: als de bevestiging aan het Command Center tweemaal mislukt, kan een DM na één minuut opnieuw verstuurd worden.
