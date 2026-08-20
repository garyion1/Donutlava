require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  Partials,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  AttachmentBuilder,
  ActivityType,
} = require('discord.js');

const TOKEN = process.env.DISCORD_TOKEN;
const PREFIX = process.env.PREFIX || ',';
const COLOR = 0xff7a00;
const MAX_TIMEOUT = 28 * 24 * 60 * 60 * 1000;
const LEVEL_COOLDOWN_MS = 60000;
const TICKET_CALL_COOLDOWN_MS = 60000;
const MAX_REMINDER_MS = 30 * 24 * 60 * 60 * 1000;

if (!TOKEN) {
  console.error('Missing DISCORD_TOKEN in .env. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

// ---------- persistence ----------

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function loadJSON(name) {
  const p = path.join(DATA_DIR, `${name}.json`);
  if (!fs.existsSync(p)) return {};
  try {
    const raw = fs.readFileSync(p, 'utf8');
    return raw ? JSON.parse(raw) : {};
  } catch (err) {
    console.error(`Failed to parse ${name}.json, treating as empty.`, err);
    return {};
  }
}

function saveJSON(name, data) {
  fs.writeFileSync(path.join(DATA_DIR, `${name}.json`), JSON.stringify(data, null, 2));
}

function getSettings(guildId) {
  const stored = loadJSON('settings')[guildId] || {};
  return {
    welcomeChannelId: stored.welcomeChannelId ?? null,
    leaveChannelId: stored.leaveChannelId ?? null,
    logChannelId: stored.logChannelId ?? process.env.TICKET_LOG_CHANNEL_ID ?? null,
    autoRoleId: stored.autoRoleId ?? null,
    supportRoleId: stored.supportRoleId ?? process.env.SUPPORT_ROLE_ID ?? null,
    ticketCategoryId: stored.ticketCategoryId ?? process.env.TICKET_CATEGORY_ID ?? null,
    transcriptChannelId: stored.transcriptChannelId ?? process.env.TRANSCRIPT_CHANNEL_ID ?? null,
    ticketCounter: stored.ticketCounter ?? 0,
  };
}

function setSetting(guildId, key, value) {
  const all = loadJSON('settings');
  all[guildId] = { ...(all[guildId] || {}), [key]: value };
  saveJSON('settings', all);
  return getSettings(guildId);
}

function nextTicketNumber(guildId) {
  const all = loadJSON('settings');
  const current = all[guildId] || {};
  current.ticketCounter = (current.ticketCounter || 0) + 1;
  all[guildId] = current;
  saveJSON('settings', all);
  return current.ticketCounter;
}

function getTicket(channelId) {
  return loadJSON('tickets')[channelId] || null;
}

function createTicketRecord(channelId, data) {
  const all = loadJSON('tickets');
  all[channelId] = { ...data, status: 'open', createdAt: Date.now() };
  saveJSON('tickets', all);
  return all[channelId];
}

function updateTicketRecord(channelId, patch) {
  const all = loadJSON('tickets');
  if (!all[channelId]) return null;
  all[channelId] = { ...all[channelId], ...patch };
  saveJSON('tickets', all);
  return all[channelId];
}

function deleteTicketRecord(channelId) {
  const all = loadJSON('tickets');
  delete all[channelId];
  saveJSON('tickets', all);
}

function findOpenTicketForUser(guildId, userId) {
  const all = loadJSON('tickets');
  return Object.entries(all).find(([, t]) => t.guildId === guildId && t.userId === userId && t.status === 'open');
}

function addWarning(guildId, userId, warning) {
  const all = loadJSON('warnings');
  all[guildId] = all[guildId] || {};
  all[guildId][userId] = all[guildId][userId] || [];
  all[guildId][userId].push(warning);
  saveJSON('warnings', all);
  return all[guildId][userId];
}

function getWarnings(guildId, userId) {
  const all = loadJSON('warnings');
  return (all[guildId] && all[guildId][userId]) || [];
}

function getLevel(guildId, userId) {
  const all = loadJSON('levels');
  return (all[guildId] && all[guildId][userId]) || { xp: 0, level: 0, lastMessage: 0 };
}

function setLevel(guildId, userId, data) {
  const all = loadJSON('levels');
  all[guildId] = all[guildId] || {};
  all[guildId][userId] = data;
  saveJSON('levels', all);
}

function getLeaderboard(guildId, limit = 10) {
  const all = loadJSON('levels');
  const guildData = all[guildId] || {};
  return Object.entries(guildData)
    .map(([userId, data]) => ({ userId, ...data }))
    .sort((a, b) => b.xp - a.xp)
    .slice(0, limit);
}

function xpForLevel(level) {
  return 5 * level ** 2 + 50 * level + 100;
}

function addXp(current, gained) {
  let { xp, level } = current;
  xp += gained;
  let leveledUp = false;
  while (xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
    leveledUp = true;
  }
  return { xp, level, leveledUp };
}

function addPendingRating(messageId, data) {
  const all = loadJSON('ratings');
  all.pending = all.pending || {};
  all.pending[messageId] = data;
  saveJSON('ratings', all);
}

function popPendingRating(messageId) {
  const all = loadJSON('ratings');
  all.pending = all.pending || {};
  const data = all.pending[messageId];
  if (!data) return null;
  delete all.pending[messageId];
  saveJSON('ratings', all);
  return data;
}

function addRatingResult(staffId, value) {
  const all = loadJSON('ratings');
  all.history = all.history || {};
  all.history[staffId] = all.history[staffId] || [];
  all.history[staffId].push(value);
  saveJSON('ratings', all);
}

function getStaffRating(staffId) {
  const all = loadJSON('ratings');
  const list = (all.history && all.history[staffId]) || [];
  if (!list.length) return { count: 0, average: 0 };
  const average = list.reduce((a, b) => a + b, 0) / list.length;
  return { count: list.length, average };
}

function getCustomCommands(guildId) {
  const all = loadJSON('customcommands');
  return all[guildId] || {};
}

function setCustomCommand(guildId, name, response) {
  const all = loadJSON('customcommands');
  all[guildId] = all[guildId] || {};
  all[guildId][name] = response;
  saveJSON('customcommands', all);
}

function deleteCustomCommand(guildId, name) {
  const all = loadJSON('customcommands');
  if (all[guildId]) delete all[guildId][name];
  saveJSON('customcommands', all);
}

// ---------- embeds ----------

function baseEmbed() {
  return new EmbedBuilder().setColor(COLOR).setTimestamp();
}
function success(desc) {
  return baseEmbed().setDescription(`✅ ${desc}`);
}
function error(desc) {
  return baseEmbed().setColor(0xe74c3c).setDescription(`❌ ${desc}`);
}
function info(desc) {
  return baseEmbed().setDescription(desc);
}

// ---------- helpers ----------

function isStaff(member) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.ManageChannels)) return true;
  const settings = getSettings(member.guild.id);
  if (settings.supportRoleId && member.roles.cache.has(settings.supportRoleId)) return true;
  return false;
}

function parseDuration(input) {
  const match = /^(\d+)\s*(s|m|h|d|w)$/i.exec(String(input || '').trim());
  if (!match) return null;
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
  return value * multipliers[unit];
}

function formatDuration(ms) {
  const units = [
    ['w', 604800000],
    ['d', 86400000],
    ['h', 3600000],
    ['m', 60000],
    ['s', 1000],
  ];
  for (const [label, size] of units) {
    if (ms >= size) return `${Math.floor(ms / size)}${label}`;
  }
  return `${Math.max(0, Math.floor(ms))}ms`;
}

async function buildTranscript(channel) {
  const messages = await channel.messages.fetch({ limit: 100 });
  const sorted = [...messages.values()].reverse();
  const lines = sorted.map((m) => {
    const time = new Date(m.createdTimestamp).toISOString();
    const content = m.content || (m.attachments.size ? '[attachment]' : '[no content]');
    return `[${time}] ${m.author.tag}: ${content}`;
  });
  const text = lines.join('\n') || 'No messages.';
  return new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `${channel.name}-transcript.txt` });
}

function resolveChannel(guild, arg) {
  if (!arg) return null;
  const id = arg.replace(/[<#>]/g, '');
  return guild.channels.cache.get(id) || null;
}
function resolveRole(guild, arg) {
  if (!arg) return null;
  const id = arg.replace(/[<@&>]/g, '');
  return guild.roles.cache.get(id) || null;
}
async function resolveUser(message, arg) {
  const mentioned = message.mentions.users.first();
  if (mentioned) return mentioned;
  const id = (arg || '').replace(/\D/g, '');
  if (!id) return null;
  return message.client.users.fetch(id).catch(() => null);
}
async function resolveMember(message, arg) {
  const mentioned = message.mentions.members.first();
  if (mentioned) return mentioned;
  const id = (arg || '').replace(/\D/g, '');
  if (!id) return null;
  return message.guild.members.fetch(id).catch(() => null);
}
function slugify(str) {
  return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'staff';
}
function chunkLines(lines, maxLen = 1000) {
  const chunks = [];
  let current = '';
  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > maxLen && current) {
      chunks.push(current);
      current = line;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// ---------- client ----------

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel],
});

const afkUsers = new Map();
const snipes = new Map();
const creatingTickets = new Set();

// ---------- ticket system ----------

const TICKET_TYPES = {
  ticket_buy: { label: 'Buy', emoji: '🛒', slug: 'buy', color: 0x57f287 },
  ticket_sell: { label: 'Sell', emoji: '💰', slug: 'sell', color: 0x5865f2 },
  ticket_support: { label: 'Support', emoji: '🛠️', slug: 'support', color: 0xff7a00 },
};

const PRIORITY_INFO = {
  low: { emoji: '🟢', label: 'Low' },
  standard: { emoji: '🟡', label: 'Standard' },
  high: { emoji: '🔴', label: 'High' },
};

function ticketPanelRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_buy').setLabel('Buy').setEmoji('🛒').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('ticket_sell').setLabel('Sell').setEmoji('💰').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ticket_support').setLabel('Support').setEmoji('🛠️').setStyle(ButtonStyle.Secondary),
  );
}

function ticketControlRow(claimed) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket_claim')
      .setLabel(claimed ? 'Claimed' : 'Claim')
      .setEmoji('🙋')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(claimed),
    new ButtonBuilder().setCustomId('ticket_close').setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('ticket_call').setLabel('Call Staff').setEmoji('🔔').setStyle(ButtonStyle.Secondary),
  );
}

function buildTicketEmbed(ticket) {
  const typeInfo = TICKET_TYPES[ticket.typeKey] || { emoji: '🎫', label: ticket.type, color: COLOR };
  const priorityInfo = PRIORITY_INFO[ticket.priority] || PRIORITY_INFO.standard;
  return baseEmbed()
    .setColor(typeInfo.color)
    .setTitle(`${typeInfo.emoji} ${typeInfo.label} Ticket #${ticket.number}`)
    .setDescription(
      `Thanks for reaching out about **${typeInfo.label.toLowerCase()}**. Support will be with you shortly.\n\nPlease describe what you need in as much detail as possible.`,
    )
    .addFields(
      { name: 'Type', value: typeInfo.label, inline: true },
      { name: 'Priority', value: `${priorityInfo.emoji} ${priorityInfo.label}`, inline: true },
      { name: 'Status', value: ticket.claimedBy ? `🙋 Claimed by <@${ticket.claimedBy}>` : '🟢 Unclaimed', inline: true },
    )
    .setFooter({ text: `Opened by ${ticket.userTag}` });
}

async function createTicket(interaction, typeKey) {
  const { guild, user } = interaction;
  const settings = getSettings(guild.id);
  const typeInfo = TICKET_TYPES[typeKey];

  if (!settings.ticketCategoryId || !settings.supportRoleId) {
    return interaction.reply({
      embeds: [error('Tickets are not configured yet. Ask an admin to run `,ticketsetup`.')],
      ephemeral: true,
    });
  }

  const existing = findOpenTicketForUser(guild.id, user.id);
  if (existing) {
    return interaction.reply({
      embeds: [error(`You already have an open ticket: <#${existing[0]}>`)],
      ephemeral: true,
    });
  }

  if (creatingTickets.has(user.id)) {
    return interaction.reply({ embeds: [error('Your ticket is already being created — hang tight.')], ephemeral: true });
  }
  creatingTickets.add(user.id);

  try {
    await interaction.deferReply({ ephemeral: true });

    const category = guild.channels.cache.get(settings.ticketCategoryId);
    if (!category || category.type !== ChannelType.GuildCategory) {
      return interaction.editReply({
        embeds: [
          error(
            'The configured ticket category no longer exists. Ask an admin to run `,quicksetup` or `,ticketsetup category <categoryId>` again.',
          ),
        ],
      });
    }
    const supportRole = guild.roles.cache.get(settings.supportRoleId);
    if (!supportRole) {
      return interaction.editReply({
        embeds: [error('The configured support role no longer exists. Ask an admin to run `,ticketsetup role @role` again.')],
      });
    }

    const number = nextTicketNumber(guild.id);
    const channelName = `${typeInfo.slug}-${number.toString().padStart(4, '0')}`;

    let channel;
    try {
      channel = await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        parent: settings.ticketCategoryId,
        topic: `Ticket owner: ${user.id} | Type: ${typeInfo.label}`,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: user.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
          },
          {
            id: settings.supportRoleId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
          },
          {
            id: interaction.client.user.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels],
          },
        ],
      });
    } catch (err) {
      console.error('Failed to create ticket channel:', err);
      return interaction.editReply({
        embeds: [
          error(
            'I couldn\'t create your ticket channel — I likely don\'t have **Manage Channels** permission in the ticket category. Ask an admin to check my role\'s permissions there.',
          ),
        ],
      });
    }

    const ticket = createTicketRecord(channel.id, {
      guildId: guild.id,
      userId: user.id,
      userTag: user.tag,
      type: typeInfo.label,
      typeKey,
      number,
      claimedBy: null,
      priority: 'standard',
      lastCalledAt: 0,
    });

    const panelMsg = await channel.send({
      content: `${user} <@&${settings.supportRoleId}>`,
      embeds: [buildTicketEmbed(ticket)],
      components: [ticketControlRow(false)],
    });

    updateTicketRecord(channel.id, { messageId: panelMsg.id });

    if (settings.logChannelId) {
      const logChannel = guild.channels.cache.get(settings.logChannelId);
      if (logChannel) {
        logChannel
          .send({ embeds: [baseEmbed().setDescription(`🎫 ${typeInfo.label} ticket #${number} opened by ${user.tag} — ${channel}`)] })
          .catch(() => {});
      }
    }

    await interaction.editReply({ embeds: [baseEmbed().setDescription(`Your ticket has been created: ${channel}`)] });
  } finally {
    creatingTickets.delete(user.id);
  }
}

async function claimTicket(interaction) {
  const ticket = getTicket(interaction.channel.id);
  if (!ticket) {
    return interaction.reply({ embeds: [error('This is not a ticket channel.')], ephemeral: true });
  }
  if (!isStaff(interaction.member)) {
    return interaction.reply({ embeds: [error('Only support staff can claim tickets.')], ephemeral: true });
  }
  if (ticket.claimedBy) {
    return interaction.reply({ embeds: [error('This ticket has already been claimed.')], ephemeral: true });
  }

  const updated = updateTicketRecord(interaction.channel.id, { claimedBy: interaction.user.id });
  await interaction.message.edit({ embeds: [buildTicketEmbed(updated)], components: [ticketControlRow(true)] });

  const typeInfo = TICKET_TYPES[updated.typeKey] || { slug: 'ticket' };
  const newName = `${typeInfo.slug}-${updated.number.toString().padStart(4, '0')}-${slugify(interaction.user.username)}`;
  interaction.channel.setName(newName).catch(() => {});

  await interaction.reply({ embeds: [baseEmbed().setDescription(`🙋 ${interaction.user} claimed this ticket.`)] });
}

async function callStaff(interaction) {
  const ticket = getTicket(interaction.channel.id);
  if (!ticket) {
    return interaction.reply({ embeds: [error('This is not a ticket channel.')], ephemeral: true });
  }
  const settings = getSettings(interaction.guild.id);
  const now = Date.now();
  if (ticket.lastCalledAt && now - ticket.lastCalledAt < TICKET_CALL_COOLDOWN_MS) {
    return interaction.reply({
      embeds: [error('Staff was already called recently. Please wait a moment before calling again.')],
      ephemeral: true,
    });
  }
  updateTicketRecord(interaction.channel.id, { lastCalledAt: now });
  await interaction.reply({
    content: settings.supportRoleId ? `<@&${settings.supportRoleId}>` : undefined,
    embeds: [baseEmbed().setDescription(`🔔 ${interaction.user} is calling for staff!`)],
  });
}

async function performTicketClose(channel, guild, closerUser, ticket) {
  const settings = getSettings(guild.id);
  try {
    const transcript = await buildTranscript(channel);
    if (settings.transcriptChannelId) {
      const transcriptChannel = guild.channels.cache.get(settings.transcriptChannelId);
      if (transcriptChannel) {
        await transcriptChannel.send({
          embeds: [
            baseEmbed().setDescription(
              `Transcript for ${ticket.type} ticket #${ticket.number} — opened by <@${ticket.userId}>, closed by ${closerUser}`,
            ),
          ],
          files: [transcript],
        });
      }
    }
  } catch (err) {
    console.error('Failed to build/send transcript:', err);
  }

  updateTicketRecord(channel.id, { status: 'closed', closedBy: closerUser.id, closedAt: Date.now() });

  if (settings.logChannelId) {
    const logChannel = guild.channels.cache.get(settings.logChannelId);
    if (logChannel) {
      logChannel
        .send({ embeds: [baseEmbed().setDescription(`🔒 ${ticket.type} ticket #${ticket.number} closed by ${closerUser.tag}`)] })
        .catch(() => {});
    }
  }

  if (ticket.claimedBy) {
    try {
      const opener = await guild.members.fetch(ticket.userId).catch(() => null);
      if (opener) {
        const row = new ActionRowBuilder().addComponents(
          [1, 2, 3, 4, 5].map((n) =>
            new ButtonBuilder().setCustomId(`rate_${n}`).setLabel('⭐'.repeat(n)).setStyle(ButtonStyle.Secondary),
          ),
        );
        const dm = await opener
          .send({
            embeds: [
              baseEmbed().setDescription(
                `Thanks for contacting **${guild.name}** support! How would you rate your experience on ticket #${ticket.number}?`,
              ),
            ],
            components: [row],
          })
          .catch(() => null);
        if (dm) addPendingRating(dm.id, { guildId: guild.id, staffId: ticket.claimedBy, ticketNumber: ticket.number });
      }
    } catch (err) {
      console.error('Failed to send rating request:', err);
    }
  }

  setTimeout(() => {
    channel.delete().catch(() => {});
    deleteTicketRecord(channel.id);
  }, 5000);
}

async function closeTicketButton(interaction) {
  const ticket = getTicket(interaction.channel.id);
  if (!ticket) {
    return interaction.reply({ embeds: [error('This is not a ticket channel.')], ephemeral: true });
  }
  const canClose = isStaff(interaction.member) || interaction.user.id === ticket.userId;
  if (!canClose) {
    return interaction.reply({ embeds: [error('You do not have permission to close this ticket.')], ephemeral: true });
  }

  await interaction.reply({ embeds: [baseEmbed().setDescription('🔒 Closing ticket and saving transcript...')] });
  await performTicketClose(interaction.channel, interaction.guild, interaction.user, ticket);
}

async function handleRating(interaction) {
  const value = parseInt(interaction.customId.split('_')[1], 10);
  const pending = popPendingRating(interaction.message.id);
  if (!pending) {
    return interaction.reply({ embeds: [error('This rating has already been submitted or has expired.')], ephemeral: true });
  }
  addRatingResult(pending.staffId, value);
  await interaction.update({
    embeds: [baseEmbed().setDescription(`Thanks for the ${'⭐'.repeat(value)} rating!`)],
    components: [],
  });
}

// ---------- prefix commands ----------

const commands = new Map();
function cmd(names, handler, meta = {}) {
  const list = Array.isArray(names) ? names : [names];
  for (const name of list) commands.set(name, { handler, ...meta });
}

// -- utility --

cmd('ping', async (message) => {
  const sent = await message.reply({ embeds: [baseEmbed().setDescription('Pinging...')] });
  const latency = sent.createdTimestamp - message.createdTimestamp;
  await sent.edit({
    embeds: [baseEmbed().setDescription(`🏓 Pong! Latency: **${latency}ms** | API: **${Math.round(client.ws.ping)}ms**`)],
  });
}, { category: 'Utility', description: 'Check the bot\'s latency.' });

cmd('help', async (message) => {
  const embed = baseEmbed().setTitle('📖 Donut Lava — Commands').setDescription(`Prefix: \`${PREFIX}\` • ${commands.size} commands`);
  const grouped = {};
  for (const [name, def] of commands) {
    const cat = def.category || 'Misc';
    grouped[cat] = grouped[cat] || [];
    grouped[cat].push(`\`${PREFIX}${name}\` — ${def.description || 'No description'}`);
  }
  for (const [cat, list] of Object.entries(grouped)) {
    const chunks = chunkLines(list, 1000);
    chunks.forEach((chunk, i) => {
      embed.addFields({ name: chunks.length > 1 ? `${cat} (${i + 1}/${chunks.length})` : cat, value: chunk });
    });
  }
  return message.reply({ embeds: [embed] });
}, { category: 'Utility', description: 'List all commands.' });

cmd('userinfo', async (message, args) => {
  const target = (await resolveUser(message, args[0])) || message.author;
  const member = await message.guild.members.fetch(target.id).catch(() => null);
  const embed = baseEmbed()
    .setTitle(target.tag)
    .setThumbnail(target.displayAvatarURL())
    .addFields(
      { name: 'ID', value: target.id, inline: true },
      { name: 'Account Created', value: `<t:${Math.floor(target.createdTimestamp / 1000)}:R>`, inline: true },
    );
  if (member) {
    embed.addFields(
      { name: 'Joined Server', value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true },
      { name: 'Roles', value: member.roles.cache.filter((r) => r.id !== message.guild.id).map((r) => `${r}`).join(', ') || 'None' },
    );
  }
  return message.reply({ embeds: [embed] });
}, { category: 'Utility', description: 'Show info about a user. Usage: `,userinfo [@user]`' });

cmd('serverinfo', async (message) => {
  const { guild } = message;
  const embed = baseEmbed()
    .setTitle(guild.name)
    .setThumbnail(guild.iconURL())
    .addFields(
      { name: 'Owner', value: `<@${guild.ownerId}>`, inline: true },
      { name: 'Members', value: `${guild.memberCount}`, inline: true },
      { name: 'Created', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:R>`, inline: true },
      { name: 'Channels', value: `${guild.channels.cache.size}`, inline: true },
      { name: 'Roles', value: `${guild.roles.cache.size}`, inline: true },
      { name: 'Boost Level', value: `${guild.premiumTier}`, inline: true },
    );
  return message.reply({ embeds: [embed] });
}, { category: 'Utility', description: 'Show info about this server.' });

cmd('avatar', async (message, args) => {
  const target = (await resolveUser(message, args[0])) || message.author;
  return message.reply({ embeds: [baseEmbed().setTitle(`${target.tag}'s avatar`).setImage(target.displayAvatarURL({ size: 512 }))] });
}, { category: 'Utility', description: 'Show a user\'s avatar. Usage: `,avatar [@user]`' });

cmd('rank', async (message, args) => {
  const target = (await resolveUser(message, args[0])) || message.author;
  const data = getLevel(message.guild.id, target.id);
  const needed = xpForLevel(data.level);
  const embed = baseEmbed()
    .setTitle(`${target.username}'s Rank`)
    .setThumbnail(target.displayAvatarURL())
    .addFields({ name: 'Level', value: `${data.level}`, inline: true }, { name: 'XP', value: `${data.xp} / ${needed}`, inline: true });
  return message.reply({ embeds: [embed] });
}, { category: 'Utility', description: 'Show your (or another user\'s) level and XP. Usage: `,rank [@user]`' });

cmd('leaderboard', async (message) => {
  const top = getLeaderboard(message.guild.id, 10);
  if (!top.length) return message.reply({ embeds: [baseEmbed().setDescription('No one has earned XP yet.')] });
  const description = top.map((entry, i) => `**${i + 1}.** <@${entry.userId}> — Level ${entry.level} (${entry.xp} XP)`).join('\n');
  return message.reply({ embeds: [baseEmbed().setTitle('🏆 XP Leaderboard').setDescription(description)] });
}, { category: 'Utility', description: 'Show the server XP leaderboard.' });

cmd('afk', async (message, args) => {
  const key = `${message.guild.id}_${message.author.id}`;
  const reason = args.join(' ') || 'AFK';
  afkUsers.set(key, { reason, since: Date.now() });
  return message.reply({ embeds: [success(`You are now AFK: ${reason}`)] });
}, { category: 'Utility', description: 'Set yourself as AFK. Usage: `,afk [reason]`' });

cmd('snipe', async (message) => {
  const sniped = snipes.get(message.channel.id);
  if (!sniped) return message.reply({ embeds: [info('Nothing to snipe here.')] });
  const embed = baseEmbed()
    .setDescription(sniped.content)
    .setAuthor({ name: sniped.authorTag, iconURL: sniped.avatarURL || undefined })
    .setFooter({ text: `Deleted ${formatDuration(Date.now() - sniped.timestamp)} ago` });
  return message.reply({ embeds: [embed] });
}, { category: 'Utility', description: 'Show the last deleted message in this channel.' });

cmd('poll', async (message, args) => {
  const raw = args.join(' ');
  if (!raw) return message.reply({ embeds: [error('Usage: `,poll <question> | <option1> | <option2> ...`')] });
  const parts = raw.split('|').map((s) => s.trim()).filter(Boolean);
  const question = parts[0];
  const options = parts.slice(1);
  if (options.length === 0) {
    const pollMsg = await message.channel.send({
      embeds: [baseEmbed().setTitle('📊 Poll').setDescription(question).setFooter({ text: `Started by ${message.author.tag}` })],
    });
    await pollMsg.react('👍');
    await pollMsg.react('👎');
    return;
  }
  if (options.length > 10) return message.reply({ embeds: [error('Max 10 options.')] });
  const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
  const description = options.map((opt, i) => `${NUMBER_EMOJIS[i]} ${opt}`).join('\n');
  const pollMsg = await message.channel.send({
    embeds: [baseEmbed().setTitle(`📊 ${question}`).setDescription(description).setFooter({ text: `Started by ${message.author.tag}` })],
  });
  for (let i = 0; i < options.length; i += 1) {
    await pollMsg.react(NUMBER_EMOJIS[i]);
  }
}, { category: 'Utility', description: 'Start a poll. Usage: `,poll <question> | <option1> | <option2> ...` (no options = yes/no)' });

cmd('suggest', async (message, args) => {
  const text = args.join(' ');
  if (!text) return message.reply({ embeds: [error('Usage: `,suggest <text>`')] });
  const embed = baseEmbed().setTitle('💡 New Suggestion').setDescription(text).setFooter({ text: `Suggested by ${message.author.tag}` });
  const sent = await message.channel.send({ embeds: [embed] });
  await sent.react('👍');
  await sent.react('👎');
  await message.delete().catch(() => {});
}, { category: 'Utility', description: 'Post a suggestion with vote reactions. Usage: `,suggest <text>`' });

cmd(['remindme', 'remind'], async (message, args) => {
  const ms = parseDuration(args[0]);
  if (!ms) return message.reply({ embeds: [error('Usage: `,remindme <10m|1h|1d> <text>`')] });
  if (ms > MAX_REMINDER_MS) return message.reply({ embeds: [error('Max reminder duration is 30 days.')] });
  const text = args.slice(1).join(' ');
  if (!text) return message.reply({ embeds: [error('Tell me what to remind you about. Usage: `,remindme 10m <text>`')] });
  await message.reply({ embeds: [success(`Okay, I'll remind you in ${formatDuration(ms)}.`)] });
  setTimeout(() => {
    message.author.send({ embeds: [baseEmbed().setDescription(`⏰ Reminder: ${text}`)] }).catch(() => {
      message.channel.send({ content: `${message.author}`, embeds: [baseEmbed().setDescription(`⏰ Reminder: ${text}`)] }).catch(() => {});
    });
  }, ms);
}, { category: 'Utility', description: 'Set a reminder. Usage: `,remindme <10m|1h|1d> <text>`' });

cmd('invite', async (message) => {
  const link = `https://discord.com/api/oauth2/authorize?client_id=${client.user.id}&permissions=1099780067382&scope=bot`;
  return message.reply({ embeds: [baseEmbed().setDescription(`[Click here to invite me to another server](${link})`)] });
}, { category: 'Utility', description: 'Get the bot\'s invite link.' });

cmd('uptime', async (message) => {
  return message.reply({ embeds: [baseEmbed().setDescription(`⏱️ I've been online for **${formatDuration(process.uptime() * 1000)}**.`)] });
}, { category: 'Utility', description: 'Show how long the bot has been running.' });

cmd('botinfo', async (message) => {
  const embed = baseEmbed()
    .setTitle('🍩 Donut Lava')
    .addFields(
      { name: 'Servers', value: `${client.guilds.cache.size}`, inline: true },
      { name: 'Ping', value: `${Math.round(client.ws.ping)}ms`, inline: true },
      { name: 'Uptime', value: formatDuration(process.uptime() * 1000), inline: true },
      { name: 'Memory', value: `${Math.round(process.memoryUsage().rss / 1024 / 1024)}MB`, inline: true },
      { name: 'Commands', value: `${commands.size}`, inline: true },
    );
  return message.reply({ embeds: [embed] });
}, { category: 'Utility', description: 'Show bot statistics.' });

// -- fun --

const EIGHTBALL_RESPONSES = [
  'It is certain.', 'Without a doubt.', 'Yes, definitely.', 'You may rely on it.',
  'As I see it, yes.', 'Most likely.', 'Outlook good.', 'Signs point to yes.',
  'Reply hazy, try again.', 'Ask again later.', 'Better not tell you now.', 'Cannot predict now.',
  'Don\'t count on it.', 'My reply is no.', 'My sources say no.', 'Outlook not so good.', 'Very doubtful.',
];

cmd('8ball', async (message, args) => {
  const question = args.join(' ');
  if (!question) return message.reply({ embeds: [error('Ask a question. Usage: `,8ball <question>`')] });
  const answer = EIGHTBALL_RESPONSES[Math.floor(Math.random() * EIGHTBALL_RESPONSES.length)];
  return message.reply({ embeds: [baseEmbed().addFields({ name: '❓ Question', value: question }, { name: '🎱 Answer', value: answer })] });
}, { category: 'Fun', description: 'Ask the magic 8-ball a question. Usage: `,8ball <question>`' });

cmd('coinflip', async (message) => {
  const result = Math.random() < 0.5 ? 'Heads' : 'Tails';
  return message.reply({ embeds: [baseEmbed().setDescription(`🪙 The coin landed on **${result}**!`)] });
}, { category: 'Fun', description: 'Flip a coin.' });

cmd(['dice', 'roll'], async (message, args) => {
  const sides = parseInt(args[0], 10) || 6;
  if (sides < 2 || sides > 1000) return message.reply({ embeds: [error('Sides must be between 2 and 1000.')] });
  const rollResult = Math.floor(Math.random() * sides) + 1;
  return message.reply({ embeds: [baseEmbed().setDescription(`🎲 You rolled a **${rollResult}** (out of ${sides}).`)] });
}, { category: 'Fun', description: 'Roll a die. Usage: `,dice [sides]`' });

cmd('rps', async (message, args) => {
  const choices = ['rock', 'paper', 'scissors'];
  const userChoice = (args[0] || '').toLowerCase();
  if (!choices.includes(userChoice)) return message.reply({ embeds: [error('Usage: `,rps <rock|paper|scissors>`')] });
  const botChoice = choices[Math.floor(Math.random() * 3)];
  let result;
  if (userChoice === botChoice) result = 'It\'s a tie!';
  else if (
    (userChoice === 'rock' && botChoice === 'scissors')
    || (userChoice === 'paper' && botChoice === 'rock')
    || (userChoice === 'scissors' && botChoice === 'paper')
  ) result = 'You win! 🎉';
  else result = 'I win! 🤖';
  return message.reply({ embeds: [baseEmbed().setDescription(`You chose **${userChoice}**, I chose **${botChoice}**.\n${result}`)] });
}, { category: 'Fun', description: 'Play rock-paper-scissors. Usage: `,rps <rock|paper|scissors>`' });

cmd('slap', async (message) => {
  const target = message.mentions.users.first();
  if (!target) return message.reply({ embeds: [error('Usage: `,slap @user`')] });
  return message.reply({ embeds: [baseEmbed().setDescription(`👋 ${message.author} slaps ${target} around a bit with a large trout!`)] });
}, { category: 'Fun', description: 'Slap someone. Usage: `,slap @user`' });

cmd('hug', async (message) => {
  const target = message.mentions.users.first();
  if (!target) return message.reply({ embeds: [error('Usage: `,hug @user`')] });
  return message.reply({ embeds: [baseEmbed().setDescription(`🤗 ${message.author} hugs ${target}!`)] });
}, { category: 'Fun', description: 'Hug someone. Usage: `,hug @user`' });

cmd('pat', async (message) => {
  const target = message.mentions.users.first();
  if (!target) return message.reply({ embeds: [error('Usage: `,pat @user`')] });
  return message.reply({ embeds: [baseEmbed().setDescription(`🖐️ ${message.author} pats ${target} on the head.`)] });
}, { category: 'Fun', description: 'Pat someone. Usage: `,pat @user`' });

cmd('ship', async (message) => {
  const userA = message.mentions.users.first() || message.author;
  const userB = message.mentions.users.at(1);
  if (!userB) return message.reply({ embeds: [error('Usage: `,ship @user1 @user2`')] });
  const seed = [...userA.id + userB.id].reduce((a, c) => a + c.charCodeAt(0), 0);
  const percent = seed % 101;
  return message.reply({ embeds: [baseEmbed().setTitle('💘 Ship Calculator').setDescription(`${userA} + ${userB} = **${percent}%** compatible`)] });
}, { category: 'Fun', description: 'Ship two users together. Usage: `,ship @user1 @user2`' });

cmd('rate', async (message, args) => {
  const thing = args.join(' ');
  if (!thing) return message.reply({ embeds: [error('Usage: `,rate <thing>`')] });
  const seed = [...thing].reduce((a, c) => a + c.charCodeAt(0), 0);
  const score = seed % 11;
  return message.reply({ embeds: [baseEmbed().setDescription(`I'd rate "${thing}" a **${score}/10**.`)] });
}, { category: 'Fun', description: 'Rate anything out of 10. Usage: `,rate <thing>`' });

cmd('reverse', async (message, args) => {
  const text = args.join(' ');
  if (!text) return message.reply({ embeds: [error('Usage: `,reverse <text>`')] });
  return message.reply({ embeds: [baseEmbed().setDescription([...text].reverse().join(''))] });
}, { category: 'Fun', description: 'Reverse some text. Usage: `,reverse <text>`' });

cmd('mock', async (message, args) => {
  const text = args.join(' ');
  if (!text) return message.reply({ embeds: [error('Usage: `,mock <text>`')] });
  const mocked = [...text].map((c, i) => (i % 2 === 0 ? c.toLowerCase() : c.toUpperCase())).join('');
  return message.reply({ embeds: [baseEmbed().setDescription(mocked)] });
}, { category: 'Fun', description: 'MoCk SoMe TeXt. Usage: `,mock <text>`' });

cmd('choose', async (message, args) => {
  const options = args.join(' ').split('|').map((s) => s.trim()).filter(Boolean);
  if (options.length < 2) return message.reply({ embeds: [error('Usage: `,choose option1 | option2 | option3`')] });
  const pick = options[Math.floor(Math.random() * options.length)];
  return message.reply({ embeds: [baseEmbed().setDescription(`I choose: **${pick}**`)] });
}, { category: 'Fun', description: 'Pick between options. Usage: `,choose option1 | option2 | ...`' });

const JOKES = [
  'Why did the donut go to therapy? It had a hole in its heart.',
  'What do you call a sad donut? A do-not.',
  'Why don\'t donuts trust stairs? They\'re always up to something.',
  'I told a joke about a donut. It was full of holes.',
];
cmd('joke', async (message) => {
  return message.reply({ embeds: [baseEmbed().setDescription(JOKES[Math.floor(Math.random() * JOKES.length)])] });
}, { category: 'Fun', description: 'Hear a joke.' });

const FACTS = [
  'The first donut hole was punched out in 1847 by a sea captain.',
  'Americans eat about 10 billion donuts a year.',
  'Honey never spoils.',
  'Octopuses have three hearts.',
];
cmd('fact', async (message) => {
  return message.reply({ embeds: [baseEmbed().setDescription(FACTS[Math.floor(Math.random() * FACTS.length)])] });
}, { category: 'Fun', description: 'Hear a random fact.' });

// -- moderation --

cmd('ban', async (message, args) => {
  const target = await resolveUser(message, args[0]);
  if (!target) return message.reply({ embeds: [error('Mention a user or provide their ID. Usage: `,ban @user [reason]`')] });
  const reason = args.slice(1).join(' ') || 'No reason provided';
  const member = await message.guild.members.fetch(target.id).catch(() => null);
  if (member && !member.bannable) {
    return message.reply({ embeds: [error('I cannot ban this member (role hierarchy or missing permissions).')] });
  }
  await message.guild.members.ban(target.id, { reason: `${reason} — by ${message.author.tag}` });
  return message.reply({ embeds: [success(`**${target.tag}** was banned. Reason: ${reason}`)] });
}, { permission: PermissionFlagsBits.BanMembers, category: 'Moderation', description: 'Ban a member. Usage: `,ban @user [reason]`' });

cmd('kick', async (message, args) => {
  const target = await resolveUser(message, args[0]);
  if (!target) return message.reply({ embeds: [error('Mention a user or provide their ID. Usage: `,kick @user [reason]`')] });
  const reason = args.slice(1).join(' ') || 'No reason provided';
  const member = await message.guild.members.fetch(target.id).catch(() => null);
  if (!member) return message.reply({ embeds: [error('That user is not in this server.')] });
  if (!member.kickable) {
    return message.reply({ embeds: [error('I cannot kick this member (role hierarchy or missing permissions).')] });
  }
  await member.kick(`${reason} — by ${message.author.tag}`);
  return message.reply({ embeds: [success(`**${target.tag}** was kicked. Reason: ${reason}`)] });
}, { permission: PermissionFlagsBits.KickMembers, category: 'Moderation', description: 'Kick a member. Usage: `,kick @user [reason]`' });

cmd('unban', async (message, args) => {
  const id = (args[0] || '').replace(/\D/g, '');
  if (!id) return message.reply({ embeds: [error('Provide a valid user ID. Usage: `,unban <userId>`')] });
  try {
    await message.guild.members.unban(id);
    return message.reply({ embeds: [success(`Unbanned user with ID \`${id}\`.`)] });
  } catch {
    return message.reply({ embeds: [error('Could not unban that user. Check the ID is correct and they are banned.')] });
  }
}, { permission: PermissionFlagsBits.BanMembers, category: 'Moderation', description: 'Unban a user by ID. Usage: `,unban <userId>`' });

cmd('timeout', async (message, args) => {
  const target = await resolveMember(message, args[0]);
  if (!target) return message.reply({ embeds: [error('Mention a member or provide their ID. Usage: `,timeout @user 10m [reason]`')] });
  const ms = parseDuration(args[1]);
  if (!ms || ms > MAX_TIMEOUT) {
    return message.reply({ embeds: [error('Invalid duration. Use formats like `10m`, `1h`, `1d` (max 28d).')] });
  }
  const reason = args.slice(2).join(' ') || 'No reason provided';
  if (!target.moderatable) {
    return message.reply({ embeds: [error('I cannot timeout this member (role hierarchy or missing permissions).')] });
  }
  await target.timeout(ms, `${reason} — by ${message.author.tag}`);
  return message.reply({ embeds: [success(`**${target.user.tag}** was timed out for ${formatDuration(ms)}. Reason: ${reason}`)] });
}, { permission: PermissionFlagsBits.ModerateMembers, category: 'Moderation', description: 'Timeout a member. Usage: `,timeout @user 10m [reason]`' });

cmd('warn', async (message, args) => {
  const target = await resolveUser(message, args[0]);
  if (!target) return message.reply({ embeds: [error('Mention a user or provide their ID.')] });
  const reason = args.slice(1).join(' ');
  if (!reason) return message.reply({ embeds: [error('Provide a reason. Usage: `,warn @user <reason>`')] });
  const warnings = addWarning(message.guild.id, target.id, { reason, moderatorId: message.author.id, timestamp: Date.now() });
  target.send({ embeds: [success(`You were warned in **${message.guild.name}**: ${reason}`)] }).catch(() => {});
  return message.reply({ embeds: [success(`**${target.tag}** has been warned (${warnings.length} total). Reason: ${reason}`)] });
}, { permission: PermissionFlagsBits.ModerateMembers, category: 'Moderation', description: 'Warn a member. Usage: `,warn @user <reason>`' });

cmd('warnings', async (message, args) => {
  const target = (await resolveUser(message, args[0])) || message.author;
  const warnings = getWarnings(message.guild.id, target.id);
  if (!warnings.length) return message.reply({ embeds: [info(`${target.tag} has no warnings.`)] });
  const embed = baseEmbed()
    .setTitle(`Warnings for ${target.tag}`)
    .setDescription(
      warnings.map((w, i) => `**${i + 1}.** ${w.reason} — <@${w.moderatorId}>, <t:${Math.floor(w.timestamp / 1000)}:R>`).join('\n'),
    );
  return message.reply({ embeds: [embed] });
}, { permission: PermissionFlagsBits.ModerateMembers, category: 'Moderation', description: 'View warnings for a member. Usage: `,warnings @user`' });

cmd(['clear', 'purge'], async (message, args) => {
  const amount = parseInt(args[0], 10);
  if (!amount || amount < 1 || amount > 100) {
    return message.reply({ embeds: [error('Provide a number between 1 and 100. Usage: `,clear 20 [@user]`')] });
  }
  const targetUser = message.mentions.users.first();
  const messages = await message.channel.messages.fetch({ limit: 100 });
  const filtered = targetUser ? messages.filter((m) => m.author.id === targetUser.id).first(amount) : messages.first(amount);
  try {
    const deleted = await message.channel.bulkDelete(filtered, true);
    const confirm = await message.channel.send({ embeds: [success(`Deleted ${deleted.size} message(s).`)] });
    setTimeout(() => confirm.delete().catch(() => {}), 4000);
  } catch {
    return message.reply({ embeds: [error('Failed to delete messages (they may be older than 14 days).')] });
  }
}, { permission: PermissionFlagsBits.ManageMessages, category: 'Moderation', description: 'Bulk delete messages. Usage: `,clear 20 [@user]`' });

cmd('slowmode', async (message, args) => {
  const seconds = parseInt(args[0], 10);
  if (Number.isNaN(seconds) || seconds < 0 || seconds > 21600) {
    return message.reply({ embeds: [error('Provide seconds between 0 and 21600. Usage: `,slowmode 10`')] });
  }
  await message.channel.setRateLimitPerUser(seconds);
  return message.reply({ embeds: [success(seconds === 0 ? 'Slowmode disabled.' : `Slowmode set to ${seconds}s.`)] });
}, { permission: PermissionFlagsBits.ManageChannels, category: 'Moderation', description: 'Set channel slowmode. Usage: `,slowmode <seconds>`' });

cmd('lock', async (message) => {
  await message.channel.permissionOverwrites.edit(message.guild.roles.everyone, { SendMessages: false });
  return message.reply({ embeds: [success('🔒 Channel locked.')] });
}, { permission: PermissionFlagsBits.ManageChannels, category: 'Moderation', description: 'Lock the current channel.' });

cmd('unlock', async (message) => {
  await message.channel.permissionOverwrites.edit(message.guild.roles.everyone, { SendMessages: null });
  return message.reply({ embeds: [success('🔓 Channel unlocked.')] });
}, { permission: PermissionFlagsBits.ManageChannels, category: 'Moderation', description: 'Unlock the current channel.' });

cmd('nick', async (message, args) => {
  const target = await resolveMember(message, args[0]);
  if (!target) return message.reply({ embeds: [error('Mention a member. Usage: `,nick @user <newname>`')] });
  const newNick = args.slice(1).join(' ') || null;
  try {
    await target.setNickname(newNick);
  } catch {
    return message.reply({ embeds: [error('I cannot change that member\'s nickname (role hierarchy or missing permissions).')] });
  }
  return message.reply({ embeds: [success(`Updated ${target.user.tag}'s nickname.`)] });
}, { permission: PermissionFlagsBits.ManageNicknames, category: 'Moderation', description: 'Change a member\'s nickname. Usage: `,nick @user <newname>`' });

cmd('softban', async (message, args) => {
  const target = await resolveUser(message, args[0]);
  if (!target) return message.reply({ embeds: [error('Mention a user. Usage: `,softban @user [reason]`')] });
  const reason = args.slice(1).join(' ') || 'No reason provided';
  const member = await message.guild.members.fetch(target.id).catch(() => null);
  if (member && !member.bannable) return message.reply({ embeds: [error('I cannot softban this member.')] });
  await message.guild.members.ban(target.id, { deleteMessageSeconds: 604800, reason: `Softban: ${reason} — by ${message.author.tag}` });
  await message.guild.members.unban(target.id).catch(() => {});
  return message.reply({ embeds: [success(`**${target.tag}** was softbanned (messages purged, not banned). Reason: ${reason}`)] });
}, { permission: PermissionFlagsBits.BanMembers, category: 'Moderation', description: 'Ban+unban to purge a member\'s messages. Usage: `,softban @user [reason]`' });

cmd('roleadd', async (message, args) => {
  const target = await resolveMember(message, args[0]);
  const role = message.mentions.roles.first() || resolveRole(message.guild, args[1]);
  if (!target || !role) return message.reply({ embeds: [error('Usage: `,roleadd @user @role`')] });
  await target.roles.add(role);
  return message.reply({ embeds: [success(`Added ${role} to ${target.user.tag}.`)] });
}, { permission: PermissionFlagsBits.ManageRoles, category: 'Moderation', description: 'Add a role to a member. Usage: `,roleadd @user @role`' });

cmd('roleremove', async (message, args) => {
  const target = await resolveMember(message, args[0]);
  const role = message.mentions.roles.first() || resolveRole(message.guild, args[1]);
  if (!target || !role) return message.reply({ embeds: [error('Usage: `,roleremove @user @role`')] });
  await target.roles.remove(role);
  return message.reply({ embeds: [success(`Removed ${role} from ${target.user.tag}.`)] });
}, { permission: PermissionFlagsBits.ManageRoles, category: 'Moderation', description: 'Remove a role from a member. Usage: `,roleremove @user @role`' });

// -- admin --

cmd('setwelcome', async (message, args) => {
  const channel = message.mentions.channels.first() || resolveChannel(message.guild, args[0]);
  if (!channel) return message.reply({ embeds: [error('Mention a channel or provide its ID. Usage: `,setwelcome #channel`')] });
  setSetting(message.guild.id, 'welcomeChannelId', channel.id);
  return message.reply({ embeds: [success(`Welcome messages will be sent to ${channel}.`)] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'Set the welcome channel. Usage: `,setwelcome #channel`' });

cmd('setleave', async (message, args) => {
  const channel = message.mentions.channels.first() || resolveChannel(message.guild, args[0]);
  if (!channel) return message.reply({ embeds: [error('Mention a channel or provide its ID. Usage: `,setleave #channel`')] });
  setSetting(message.guild.id, 'leaveChannelId', channel.id);
  return message.reply({ embeds: [success(`Leave messages will be sent to ${channel}.`)] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'Set the leave channel. Usage: `,setleave #channel`' });

cmd('setlog', async (message, args) => {
  const channel = message.mentions.channels.first() || resolveChannel(message.guild, args[0]);
  if (!channel) return message.reply({ embeds: [error('Mention a channel or provide its ID. Usage: `,setlog #channel`')] });
  setSetting(message.guild.id, 'logChannelId', channel.id);
  return message.reply({ embeds: [success(`Logs will be sent to ${channel}.`)] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'Set the mod/message log channel. Usage: `,setlog #channel`' });

cmd('setautorole', async (message, args) => {
  const role = message.mentions.roles.first() || resolveRole(message.guild, args[0]);
  if (!role) return message.reply({ embeds: [error('Mention a role or provide its ID. Usage: `,setautorole @role`')] });
  setSetting(message.guild.id, 'autoRoleId', role.id);
  return message.reply({ embeds: [success(`New members will automatically receive ${role}.`)] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'Set the auto-role for new members. Usage: `,setautorole @role`' });

cmd('say', async (message, args) => {
  const text = args.join(' ');
  if (!text) return message.reply({ embeds: [error('Usage: `,say <text>`')] });
  await message.delete().catch(() => {});
  return message.channel.send({ content: text });
}, { permission: PermissionFlagsBits.ManageMessages, category: 'Admin', description: 'Make the bot say something. Usage: `,say <text>`' });

cmd('embed', async (message, args) => {
  const text = args.join(' ');
  if (!text) return message.reply({ embeds: [error('Usage: `,embed <text>`')] });
  await message.delete().catch(() => {});
  return message.channel.send({ embeds: [baseEmbed().setDescription(text)] });
}, { permission: PermissionFlagsBits.ManageMessages, category: 'Admin', description: 'Make the bot post an embed. Usage: `,embed <text>`' });

cmd('addcommand', async (message, args) => {
  const name = (args[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const response = args.slice(1).join(' ');
  if (!name || !response) return message.reply({ embeds: [error('Usage: `,addcommand <name> <response text>`')] });
  if (commands.has(name)) return message.reply({ embeds: [error(`\`${PREFIX}${name}\` is already a built-in command — pick a different name.`)] });
  setCustomCommand(message.guild.id, name, response);
  return message.reply({ embeds: [success(`Custom command \`${PREFIX}${name}\` created.`)] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'Create a custom command. Usage: `,addcommand <name> <response text>`' });

cmd('removecommand', async (message, args) => {
  const name = (args[0] || '').toLowerCase();
  const existing = getCustomCommands(message.guild.id);
  if (!existing[name]) return message.reply({ embeds: [error('No custom command with that name.')] });
  deleteCustomCommand(message.guild.id, name);
  return message.reply({ embeds: [success(`Custom command \`${PREFIX}${name}\` removed.`)] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'Remove a custom command. Usage: `,removecommand <name>`' });

cmd('customcommands', async (message) => {
  const existing = getCustomCommands(message.guild.id);
  const names = Object.keys(existing);
  if (!names.length) return message.reply({ embeds: [info('No custom commands set up yet. Create one with `,addcommand <name> <response>`.')] });
  return message.reply({ embeds: [baseEmbed().setTitle('Custom Commands').setDescription(names.map((n) => `\`${PREFIX}${n}\``).join(', '))] });
}, { category: 'Utility', description: 'List this server\'s custom commands.' });

cmd('quicksetup', async (message, args) => {
  let role = message.mentions.roles.first() || resolveRole(message.guild, args[0]);
  const created = { role: false, category: false };

  if (!role) {
    role = await message.guild.roles
      .create({ name: 'Ticket Support', color: COLOR, reason: `Auto-created by ${message.author.tag} via ,quicksetup` })
      .catch(() => null);
    if (!role) {
      return message.reply({
        embeds: [error('I couldn\'t create a support role — check my **Manage Roles** permission, or mention an existing role: `,quicksetup @role`.')],
      });
    }
    created.role = true;
  }

  let category = message.guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === '🎫 Tickets');
  if (!category) {
    category = await message.guild.channels
      .create({
        name: '🎫 Tickets',
        type: ChannelType.GuildCategory,
        permissionOverwrites: [
          { id: message.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: role.id, allow: [PermissionFlagsBits.ViewChannel] },
          { id: message.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels] },
        ],
      })
      .catch(() => null);
    if (!category) {
      return message.reply({ embeds: [error('I couldn\'t create a ticket category — check my **Manage Channels** permission.')] });
    }
    created.category = true;
  }

  setSetting(message.guild.id, 'ticketCategoryId', category.id);
  setSetting(message.guild.id, 'supportRoleId', role.id);
  const settings = getSettings(message.guild.id);
  if (!settings.logChannelId) setSetting(message.guild.id, 'logChannelId', message.channel.id);

  await message.reply({
    embeds: [
      baseEmbed()
        .setTitle('🎫 Ticket System Ready')
        .setDescription(
          [
            `Category: ${category}${created.category ? ' (created)' : ''}`,
            `Support role: ${role}${created.role ? ' (created — assign it to your staff!)' : ''}`,
            `Logs: ${message.channel}`,
            '',
            'Posting the panel below...',
          ].join('\n'),
        ),
    ],
  });

  const panelEmbed = baseEmbed()
    .setTitle('🎫 Support Tickets')
    .setDescription(
      'Choose an option below to open a private ticket with our team.\n\n🛒 **Buy** — purchase something\n💰 **Sell** — sell something\n🛠️ **Support** — general help',
    );
  await message.channel.send({ embeds: [panelEmbed], components: [ticketPanelRow()] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'One-command ticket setup — creates a category/role if needed and posts the panel. Usage: `,quicksetup [@role]`' });

// -- tickets --

cmd('ticketsetup', async (message, args) => {
  const sub = (args[0] || '').toLowerCase();

  if (sub === 'category') {
    const id = (args[1] || '').replace(/\D/g, '');
    const category = message.guild.channels.cache.get(id);
    if (!category || category.type !== ChannelType.GuildCategory) {
      return message.reply({
        embeds: [error('Provide a valid category ID (categories cannot be @mentioned). Usage: `,ticketsetup category <categoryId>`')],
      });
    }
    setSetting(message.guild.id, 'ticketCategoryId', category.id);
    return message.reply({ embeds: [success(`Tickets will be created under **${category.name}**.`)] });
  }

  if (sub === 'role') {
    const role = message.mentions.roles.first() || resolveRole(message.guild, args[1]);
    if (!role) return message.reply({ embeds: [error('Mention a role or provide its ID. Usage: `,ticketsetup role @role`')] });
    setSetting(message.guild.id, 'supportRoleId', role.id);
    return message.reply({ embeds: [success(`${role} can now view and manage tickets.`)] });
  }

  if (sub === 'log') {
    const channel = message.mentions.channels.first() || resolveChannel(message.guild, args[1]);
    if (!channel) return message.reply({ embeds: [error('Mention a channel or provide its ID. Usage: `,ticketsetup log #channel`')] });
    setSetting(message.guild.id, 'logChannelId', channel.id);
    return message.reply({ embeds: [success(`Ticket logs will be sent to ${channel}.`)] });
  }

  if (sub === 'transcript') {
    const channel = message.mentions.channels.first() || resolveChannel(message.guild, args[1]);
    if (!channel) {
      return message.reply({ embeds: [error('Mention a channel or provide its ID. Usage: `,ticketsetup transcript #channel`')] });
    }
    setSetting(message.guild.id, 'transcriptChannelId', channel.id);
    return message.reply({ embeds: [success(`Transcripts will be sent to ${channel}.`)] });
  }

  return message.reply({ embeds: [error('Usage: `,ticketsetup <category|role|log|transcript> <value>`')] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'Configure the ticket system. Usage: `,ticketsetup <category|role|log|transcript> <value>`' });

cmd('ticketpanel', async (message, args) => {
  const settings = getSettings(message.guild.id);
  if (!settings.ticketCategoryId || !settings.supportRoleId) {
    return message.reply({ embeds: [error('Run `,ticketsetup category <id>` and `,ticketsetup role @role` first.')] });
  }
  const title = args.join(' ') || '🎫 Support Tickets';
  const embed = baseEmbed()
    .setTitle(title)
    .setDescription(
      'Choose an option below to open a private ticket with our team.\n\n🛒 **Buy** — purchase something\n💰 **Sell** — sell something\n🛠️ **Support** — general help',
    );
  await message.channel.send({ embeds: [embed], components: [ticketPanelRow()] });
  return message.reply({ embeds: [success('Panel posted.')] });
}, { permission: PermissionFlagsBits.ManageGuild, category: 'Admin', description: 'Post the ticket panel (Buy/Sell/Support). Usage: `,ticketpanel [title]`' });

cmd('ticketclose', async (message) => {
  const ticket = getTicket(message.channel.id);
  if (!ticket) return message.reply({ embeds: [error('This is not a ticket channel.')] });
  const canClose = isStaff(message.member) || message.author.id === ticket.userId;
  if (!canClose) return message.reply({ embeds: [error('You do not have permission to close this ticket.')] });
  await message.reply({ embeds: [baseEmbed().setDescription('🔒 Closing ticket and saving transcript...')] });
  await performTicketClose(message.channel, message.guild, message.author, ticket);
}, { category: 'Tickets', description: 'Close the current ticket.' });

cmd('ticketadd', async (message, args) => {
  const ticket = getTicket(message.channel.id);
  if (!ticket) return message.reply({ embeds: [error('This is not a ticket channel.')] });
  if (!isStaff(message.member)) return message.reply({ embeds: [error('Only support staff can add users.')] });
  const target = message.mentions.users.first() || (await resolveUser(message, args[0]));
  if (!target) return message.reply({ embeds: [error('Mention a user to add. Usage: `,ticketadd @user`')] });
  await message.channel.permissionOverwrites.edit(target.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
  return message.reply({ embeds: [success(`➕ Added ${target} to the ticket.`)] });
}, { category: 'Tickets', description: 'Add a user to the current ticket. Usage: `,ticketadd @user`' });

cmd('ticketremove', async (message, args) => {
  const ticket = getTicket(message.channel.id);
  if (!ticket) return message.reply({ embeds: [error('This is not a ticket channel.')] });
  if (!isStaff(message.member)) return message.reply({ embeds: [error('Only support staff can remove users.')] });
  const target = message.mentions.users.first() || (await resolveUser(message, args[0]));
  if (!target) return message.reply({ embeds: [error('Mention a user to remove. Usage: `,ticketremove @user`')] });
  await message.channel.permissionOverwrites.delete(target.id);
  return message.reply({ embeds: [success(`➖ Removed ${target} from the ticket.`)] });
}, { category: 'Tickets', description: 'Remove a user from the current ticket. Usage: `,ticketremove @user`' });

cmd('ticketpriority', async (message, args) => {
  const ticket = getTicket(message.channel.id);
  if (!ticket) return message.reply({ embeds: [error('This is not a ticket channel.')] });
  if (!isStaff(message.member)) return message.reply({ embeds: [error('Only support staff can set priority.')] });
  const level = (args[0] || '').toLowerCase();
  if (!PRIORITY_INFO[level]) return message.reply({ embeds: [error('Usage: `,ticketpriority <low|standard|high>`')] });
  const updated = updateTicketRecord(message.channel.id, { priority: level });
  if (ticket.messageId) {
    const panelMsg = await message.channel.messages.fetch(ticket.messageId).catch(() => null);
    if (panelMsg) panelMsg.edit({ embeds: [buildTicketEmbed(updated)] }).catch(() => {});
  }
  return message.reply({ embeds: [success(`Priority set to ${PRIORITY_INFO[level].emoji} ${PRIORITY_INFO[level].label}.`)] });
}, { category: 'Tickets', description: 'Set ticket priority. Usage: `,ticketpriority <low|standard|high>`' });

cmd('ticketstats', async (message) => {
  if (!isStaff(message.member)) return message.reply({ embeds: [error('Only support staff can view ticket stats.')] });
  const all = loadJSON('tickets');
  const guildTickets = Object.values(all).filter((t) => t.guildId === message.guild.id);
  const openCount = guildTickets.filter((t) => t.status === 'open').length;
  const closedCount = guildTickets.filter((t) => t.status === 'closed').length;
  const byType = {};
  for (const t of guildTickets) byType[t.type] = (byType[t.type] || 0) + 1;
  const embed = baseEmbed()
    .setTitle('🎫 Ticket Stats')
    .addFields(
      { name: 'Total', value: `${guildTickets.length}`, inline: true },
      { name: 'Open', value: `${openCount}`, inline: true },
      { name: 'Closed', value: `${closedCount}`, inline: true },
      { name: 'By Type', value: Object.entries(byType).map(([k, v]) => `${k}: ${v}`).join('\n') || 'None' },
    );
  return message.reply({ embeds: [embed] });
}, { category: 'Tickets', description: 'View ticket statistics for this server.' });

cmd('staffrating', async (message, args) => {
  const target = (await resolveUser(message, args[0])) || message.author;
  const { count, average } = getStaffRating(target.id);
  if (!count) return message.reply({ embeds: [info(`${target.tag} has no ratings yet.`)] });
  return message.reply({
    embeds: [
      baseEmbed()
        .setTitle(`${target.tag}'s Support Rating`)
        .setDescription(`${'⭐'.repeat(Math.round(average))} ${average.toFixed(1)} / 5 (${count} rating${count === 1 ? '' : 's'})`),
    ],
  });
}, { category: 'Tickets', description: 'View a staff member\'s support rating. Usage: `,staffrating [@user]`' });

// ---------- events ----------

client.once('ready', () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  client.user.setPresence({ status: 'dnd', activities: [{ name: 'donutlava', type: ActivityType.Watching }] });
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;
  try {
    if (interaction.customId in TICKET_TYPES) return await createTicket(interaction, interaction.customId);
    if (interaction.customId === 'ticket_claim') return await claimTicket(interaction);
    if (interaction.customId === 'ticket_close') return await closeTicketButton(interaction);
    if (interaction.customId === 'ticket_call') return await callStaff(interaction);
    if (interaction.customId.startsWith('rate_')) return await handleRating(interaction);
  } catch (err) {
    console.error('Error handling button interaction:', err);
    const payload = { embeds: [error('Something went wrong.')], ephemeral: true };
    if (interaction.replied || interaction.deferred) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  }
});

function handleLeveling(message) {
  const current = getLevel(message.guild.id, message.author.id);
  const now = Date.now();
  if (now - (current.lastMessage || 0) < LEVEL_COOLDOWN_MS) return;
  const gained = Math.floor(Math.random() * 11) + 15;
  const result = addXp(current, gained);
  setLevel(message.guild.id, message.author.id, { xp: result.xp, level: result.level, lastMessage: now });
  if (result.leveledUp) {
    message.channel
      .send({ embeds: [baseEmbed().setDescription(`🎉 ${message.author} leveled up to **level ${result.level}**!`)] })
      .catch(() => {});
  }
}

function handleAfk(message) {
  const key = `${message.guild.id}_${message.author.id}`;
  if (afkUsers.has(key)) {
    afkUsers.delete(key);
    message.reply({ embeds: [info(`Welcome back, ${message.author}! I removed your AFK status.`)] }).catch(() => {});
  }
  for (const [, user] of message.mentions.users) {
    const mentionKey = `${message.guild.id}_${user.id}`;
    const afk = afkUsers.get(mentionKey);
    if (afk) {
      message.reply({ embeds: [info(`${user.username} is AFK: ${afk.reason}`)] }).catch(() => {});
    }
  }
}

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  handleLeveling(message);
  handleAfk(message);

  if (!message.content.startsWith(PREFIX)) return;
  const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const commandName = args.shift()?.toLowerCase();
  if (!commandName) return;
  const command = commands.get(commandName);
  if (!command) {
    const customResponse = getCustomCommands(message.guild.id)[commandName];
    if (customResponse) message.channel.send({ embeds: [baseEmbed().setDescription(customResponse)] }).catch(() => {});
    return;
  }

  if (command.permission && !message.member.permissions.has(command.permission)) {
    return message.reply({ embeds: [error('You do not have permission to use this command.')] }).catch(() => {});
  }

  try {
    await command.handler(message, args);
  } catch (err) {
    console.error(`Error executing ${PREFIX}${commandName}:`, err);
    message.reply({ embeds: [error('Something went wrong while running that command.')] }).catch(() => {});
  }
});

client.on('guildMemberAdd', async (member) => {
  const settings = getSettings(member.guild.id);

  if (settings.autoRoleId) {
    const role = member.guild.roles.cache.get(settings.autoRoleId);
    if (role) member.roles.add(role).catch((err) => console.error('Failed to add auto-role:', err));
  }

  if (settings.welcomeChannelId) {
    const channel = member.guild.channels.cache.get(settings.welcomeChannelId);
    if (channel) {
      const embed = baseEmbed()
        .setTitle('Welcome! 🎉')
        .setDescription(`${member} just joined **${member.guild.name}**. You're member #${member.guild.memberCount}.`)
        .setThumbnail(member.user.displayAvatarURL());
      channel.send({ embeds: [embed] }).catch(() => {});
    }
  }
});

client.on('guildMemberRemove', async (member) => {
  const settings = getSettings(member.guild.id);
  if (settings.leaveChannelId) {
    const channel = member.guild.channels.cache.get(settings.leaveChannelId);
    if (channel) {
      const embed = baseEmbed()
        .setTitle('Goodbye 👋')
        .setDescription(`**${member.user.tag}** has left the server.`)
        .setThumbnail(member.user.displayAvatarURL());
      channel.send({ embeds: [embed] }).catch(() => {});
    }
  }
});

client.on('messageDelete', async (message) => {
  if (!message.guild || message.author?.bot) return;

  snipes.set(message.channel.id, {
    content: message.content || '[no content/embed]',
    authorTag: message.author ? message.author.tag : 'Unknown',
    avatarURL: message.author?.displayAvatarURL ? message.author.displayAvatarURL() : null,
    timestamp: Date.now(),
  });

  const settings = getSettings(message.guild.id);
  if (!settings.logChannelId) return;
  const logChannel = message.guild.channels.cache.get(settings.logChannelId);
  if (!logChannel) return;

  const embed = baseEmbed()
    .setTitle('🗑️ Message Deleted')
    .setDescription(message.content || '*[no cached content]*')
    .addFields(
      { name: 'Author', value: message.author ? message.author.tag : 'Unknown', inline: true },
      { name: 'Channel', value: `${message.channel}`, inline: true },
    );
  logChannel.send({ embeds: [embed] }).catch(() => {});
});

process.on('unhandledRejection', (err) => console.error('Unhandled promise rejection:', err));

client.login(TOKEN);
