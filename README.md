# Donut Lava

A Discord bot built with [discord.js](https://discord.js.org/) v14, using classic **prefix commands**
(default prefix `,`) — no slash-command registration needed. Includes a button-driven ticket system with
**Buy / Sell / Support** options, moderation, welcome/leave messages, auto-role, a leveling system, and a
big batch of utility/fun commands. The bot's status shows as **Do Not Disturb**. Run `,help` in Discord any
time for the full, live, ~57-command list.

Everything lives in a single `index.js`. Settings and ticket/warning/XP data persist in local JSON files
under `data/` (created automatically, git-ignored).

## Features

- **Ticket system** — a panel with **Buy**, **Sell**, and **Support** buttons. Each opens a private,
  color-coded channel for that user (them + the support role + the bot), with **Claim** (renames the
  channel to include the claimer), **Close** (auto-transcript + log), and **Call Staff** (rate-limited
  re-ping) buttons, `,ticketpriority`, `,ticketstats`, a post-close 1–5 star rating DM, and `,staffrating`.
- **Moderation** — `,ban`, `,kick`, `,timeout`, `,unban`, `,warn`, `,warnings`, `,clear`, `,slowmode`,
  `,lock`/`,unlock`, `,nick`, `,softban`, `,roleadd`/`,roleremove`.
- **Welcome/leave messages** and **auto-role** on join.
- **Message-delete logging** to a configurable log channel, plus `,snipe`.
- **Leveling system** — XP from chatting, `,rank`, `,leaderboard`.
- **Utility** — `,ping`, `,userinfo`, `,serverinfo`, `,avatar`, `,afk`, `,poll`, `,suggest`, `,remindme`,
  `,invite`, `,uptime`, `,botinfo`, `,help`.
- **Fun** — `,8ball`, `,coinflip`, `,dice`, `,rps`, `,slap`, `,hug`, `,pat`, `,ship`, `,rate`, `,reverse`,
  `,mock`, `,choose`, `,joke`, `,fact`.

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

**Fastest way** — one command, no IDs to copy. In the channel where you want the panel, as an admin
(**Manage Server** permission):

```
,quicksetup
```

This creates a `🎫 Tickets` category and a `Ticket Support` role if you don't already have them (or pass an
existing role: `,quicksetup @role`), saves them as this server's ticket settings, and immediately posts the
Buy/Sell/Support panel in the current channel. If you used a newly-created support role, remember to assign
it to your staff afterward.

**Manual way** — if you want to reuse specific existing channels/roles instead:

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

If a ticket button ever fails with "couldn't create your ticket channel" or "category no longer exists,"
the category or role saved in settings was deleted or the bot's role lost **Manage Channels** in that
category — just re-run `,quicksetup` (or `,ticketsetup category/role`) to fix it.

## Custom commands

Server admins can add their own simple text-reply commands without touching code:

```
,addcommand faq Check #rules before asking — most questions are answered there!
,removecommand faq
,customcommands
```

Once added, anyone can trigger it with `,faq` (or whatever name you picked) and the bot replies with the
text you set. Names that collide with a built-in command are rejected.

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
