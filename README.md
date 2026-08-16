# Donut Lava

A full-featured Discord bot built with [discord.js](https://discord.js.org/) v14: a private-channel ticket
system, moderation tools, welcome/leave messages, auto-role, a leveling system, and utility/fun commands.

## Features

- **Ticket system** — a button-driven support panel that opens a private channel per user, with claim/close
  buttons, per-ticket add/remove, auto-generated transcripts, and logging.
- **Moderation** — `/ban`, `/kick`, `/timeout`, `/unban`, `/warn`, `/warnings`, `/clear`.
- **Welcome/leave messages** and **auto-role** on join.
- **Message-delete logging** to a configurable log channel.
- **Leveling system** — XP from chatting, `/rank`, `/leaderboard`.
- **Utility** — `/ping`, `/userinfo`, `/serverinfo`, `/avatar`, `/help`.
- **Fun** — `/8ball`, `/coinflip`, `/dice`.

All settings are per-server and stored locally in `data/*.json` (no external database needed).

## 1. Create the Discord application

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create a new
   application, then add a **Bot** to it.
2. Under **Bot**, enable these **Privileged Gateway Intents**:
   - `SERVER MEMBERS INTENT` (needed for welcome/leave and auto-role)
   - `MESSAGE CONTENT INTENT` (needed for the leveling system and message logging)
3. Copy the **Bot Token** (under Bot) and the **Application (Client) ID** (under General Information).
   Keep these secret — never paste your token in chat, a screenshot, or a public repo.
4. Invite the bot to your server using this URL template (replace `YOUR_CLIENT_ID`):

   ```
   https://discord.com/api/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=1099780067382&scope=bot%20applications.commands
   ```

   That permission set covers everything the bot uses: managing channels/roles, moderation, and messaging.

## 2. Configure the bot

```bash
cp .env.example .env
```

Edit `.env`:

```
DISCORD_TOKEN=your-bot-token-here
CLIENT_ID=your-application-client-id
GUILD_ID=your-test-server-id   # optional — instant command updates on one server; leave blank for global
```

`.env` is already git-ignored, so your token never gets committed.

## 3. Install, deploy commands, and run

```bash
npm install
npm run deploy   # registers the slash commands with Discord
npm start        # logs the bot in
```

If `GUILD_ID` is set, commands appear instantly in that server. Without it, commands register globally,
which can take up to an hour to propagate everywhere.

## 4. Set up the ticket system

In your server, run (as an admin, with **Manage Server** permission):

```
/ticket-setup category <category>        # the category new ticket channels are created under
/ticket-setup support-role <role>         # role that can see, claim, and manage tickets
/ticket-setup log-channel <channel>       # optional: logs ticket open/close events
/ticket-setup transcript-channel <channel> # optional: receives a .txt transcript when a ticket closes
/ticket-panel                             # posts the "Open Ticket" button in the current channel
```

Users click **Open Ticket** to get a private channel with them, the support role, and the bot. Staff can
**Claim** it or **Close** it (which saves a transcript and deletes the channel after a few seconds). Anyone
can also use `/ticket close`, `/ticket add <user>`, and `/ticket remove <user>` from inside a ticket channel.

## Other setup commands

```
/setup welcome-channel <channel>
/setup leave-channel <channel>
/setup log-channel <channel>
/setup auto-role <role>
```

## Project structure

```
src/
  index.js              entry point — logs in and wires up commands/events
  deploy-commands.js    registers slash commands with Discord
  config.js             loads .env
  database/store.js     lightweight JSON-file persistence
  handlers/              command/event auto-loaders + ticket logic
  events/                Discord.js event listeners
  commands/
    admin/                server configuration + ticket panel
    tickets/                /ticket add|remove|close
    moderation/           ban, kick, timeout, warn, clear, ...
    utility/               ping, userinfo, serverinfo, rank, help, ...
    fun/                   8ball, coinflip, dice
```

## Notes

- Data files under `data/` are created automatically and are git-ignored — they hold per-server settings,
  open/closed tickets, warnings, and XP. Back them up if you care about that history.
- To add a new slash command, drop a file exporting `{ data, execute }` into the matching `src/commands/*`
  folder and re-run `npm run deploy`.
