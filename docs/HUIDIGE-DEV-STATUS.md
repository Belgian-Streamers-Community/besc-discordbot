# Huidige DEV-status — 17 december 2026

[← Documentatie](README.md)

Gedateerde momentopname, geen automatische uitlezing. Controleer de server live voor je erop bouwt. De vorige momentopname (oktober, met de toenmalige Discord-ticketwerking) staat in [historie](historie/DEV-status-oktober-2026.md).

## Omgeving

| Onderdeel | Stand |
| --- | --- |
| Botserver | BESCSRVDEV-02 / `104.248.194.147`, werkmap `/opt/besc-discordbot`. De CC draait apart op BESCSRVDEV. |
| Container | `besc-discordbot-dev-bot-1`, Compose-project `besc-discordbot-dev`, gebruiker `node`, duurzaam state-volume `/app/state`, één instantie. |
| Code | main `d2a204d` (blok 1: discord.js 14.28.1, undici 6.29.2, ws 8.23.2, Node 24.24.0; audit 0 meldingen). |
| Image | `ghcr.io/belgian-streamers-community/besc-discordbot`, handmatig gepubliceerd met de workflow `Publish tested DEV image`. |
| Configuratie | geheimen in `/etc/besc-discordbot/bot.env`, imagekeuze in `deployment.env`; nooit in Git. |
| API | uitsluitend via de CC-API `/api/v1/bot/`; geen directe databasetoegang. |

## Wat de bot nu doet

- `/besc status`, `/besc account` en `/besc events`, privé voor de aanvrager.
- **Tickets lopen volledig via het Command Center** ([webtickets](WEBTICKETS.md)). De bot stuurt alleen DM's en teammeldingen en verwijst `/besc ticket` naar de ticketpagina. De oude Discord-ticketwerking (intakekanaal, privéthreads, panelen) is in december 2026 verwijderd.
- **Ledensynchronisatie** staat aan: leden en rollen gaan naar de CC.

## Schakelaars op 17/12/2026

| Schakelaar | Stand |
| --- | --- |
| `BESC_MEMBER_SYNC_ENABLED` | aan |
| `BESC_DISCORD_EVENTS_ENABLED`, `BESC_DISCORD_EVENT_INTEREST_ENABLED` | uit |
| `BESC_CAMPAIGN_COMMANDS_ENABLED`, `BESC_CAMPAIGN_SUBMISSIONS_ENABLED` | uit |
| `BESC_REWARDS_ENABLED`, `BESC_REWARDS_ACTIVITY_ENABLED` | uit |
| `BESC_SLOT_WORKER_ENABLED` | uit |

De keuze per schakelaar voor productie staat in de CC-repository: `docs/SCHAKELAARS-PRODUCTIE.md`.

## Uitrollen

Zie [DEV-hosting](DEV-HOSTING.md). Kort: image bouwen met `Publish tested DEV image`, daarna op de botserver het deployscript met de nieuwe digest. Het script bewaart een back-up van `deployment.env` en rolt automatisch terug als de controle faalt. Nooit `docker compose down -v`: het state-volume bevat de journals.

## Bekende aandachtspunten

- Af en toe `notification_claim_unavailable`, `roles_report_unavailable` of `runtime_report_unavailable` in de logs, vooral wanneer de CC herstart. Ze herstellen zichzelf; meldenswaard pas als ze blijven duren.
- Productie: de bot verhuist naar de gedeelde productieserver (zie het productieplan in het project).
