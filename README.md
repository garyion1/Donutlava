# Donut Lava

A Discord bot built with [discord.js](https://discord.js.org/) v14, using classic **prefix commands**
(default prefix `,`) — no slash-command registration needed. Includes a button-driven ticket system with
**Buy / Sell / Support** options, moderation, welcome/leave messages, auto-role, a leveling system, and
utility/fun commands.

Everything lives in a single `index.js`. Settings and ticket/warning/XP data persist in local JSON files
under `data/` (created automatically, git-ignored).

## Features

- **Ticket system** — a panel with **Buy**, **Sell**, and **Support** buttons. Each opens a private channel
  for that user (them + the support role + the bot), with Claim/Close buttons, `,ticketadd`/`,ticketremove`,
  auto-generated transcripts, and open/close logging.
- **Moderation** — `,ban`, `,kick`, `,timeout`, `,unban`, `,warn`, `,warnings`, `,clear`.
- **Welcome/leave messages** and **auto-role** on join.
- **Message-delete logging** to a configurable log channel.
- **Leveling system** — XP from chatting, `,rank`, `,leaderboard`.
- **Utility** — `,ping`, `,userinfo`, `,serverinfo`, `,avatar`, `,help`.
- **Fun** — `,8ball`, `,coinflip`, `,dice`.

## 1. Create the Discord application

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create a new
   application, then add a **Bot** to it.
2. Under **Bot**, enable these **Privileged Gateway Intents**:
   - `SERVER MEMBERS INTENT` (welcome/leave, auto-role)
   - `MESSAGE CONTENT INTENT` (required — prefix commands and leveling read message text)
3. Copy the **Bot Token** (under Bot). Keep it secret — never paste it in chat, a screenshot, or a
   repository. If a token has ever been shared anywhere outside your own `.env` file, reset it immediately
   from that same page.
4. Invite the bot to your server using this URL template (replace `YOUR_CLIENT_ID` with the Application ID
   from General Information):

   ```
   https://discord.com/api/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=1099780067382&scope=bot
   ```

## 2. Configure

```bash
cp .env.example .env
```

Edit `.env` and fill in your own token:

```
DISCORD_TOKEN=your-bot-token-here
PREFIX=,
```

`.env` is git-ignored — it never gets committed. The ticket-related variables (`TICKET_CATEGORY_ID`,
`SUPPORT_ROLE_ID`, etc.) are optional there; you can instead set them at runtime with `,ticketsetup` (see
below), which is usually easier since it lets you pick channels/roles by mention instead of copying IDs.

## 3. Install and run

```bash
npm install
npm start
```

No command deployment step is needed — prefix commands work as soon as the bot logs in.

## 4. Set up the ticket system

In your server, as an admin (**Manage Server** permission):

```
,ticketsetup category <categoryId>        # category new ticket channels are created under
,ticketsetup role @role                    # role that can see, claim, and manage tickets
,ticketsetup log #channel                  # optional: logs ticket open/close events
,ticketsetup transcript #channel           # optional: receives a .txt transcript when a ticket closes
,ticketpanel                               # posts the Buy / Sell / Support panel in the current channel
```

Categories can't be `@mentioned` in Discord, so `,ticketsetup category` needs the category's ID (right-click
it in Discord with Developer Mode enabled → **Copy Channel ID**).

Users click **Buy**, **Sell**, or **Support** to get a private channel with them, the support role, and the
bot. Staff can **Claim** it or **Close** it (saves a transcript, then deletes the channel after a few
seconds). Anyone can also use `,ticketclose`, `,ticketadd @user`, and `,ticketremove @user` from inside a
ticket channel.

## Other setup commands

```
,setwelcome #channel
,setleave #channel
,setlog #channel
,setautorole @role
```

Run `,help` in Discord any time for the full, live command list.

## Notes

- Data files under `data/` hold per-server settings, open/closed tickets, warnings, and XP — back them up if
  you care about that history.
- All commands are registered in `index.js` via the small `cmd(name, handler, meta)` helper near the top of
  the file — add a new one there and restart the bot.
