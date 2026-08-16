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
  return `${ms}ms`;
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

// ---------- ticket system ----------

const TICKET_TYPES = {
  ticket_buy: { label: 'Buy', emoji: '🛒', slug: 'buy' },
  ticket_sell: { label: 'Sell', emoji: '💰', slug: 'sell' },
  ticket_support: { label: 'Support', emoji: '🛠️', slug: 'support' },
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
  );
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

  await interaction.deferReply({ ephemeral: true });

  const number = nextTicketNumber(guild.id);
  const channelName = `${typeInfo.slug}-${number.toString().padStart(4, '0')}`;

  const channel = await guild.channels.create({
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

  createTicketRecord(channel.id, { guildId: guild.id, userId: user.id, type: typeInfo.label, number, claimedBy: null });

  const embed = baseEmbed()
    .setTitle(`${typeInfo.emoji} ${typeInfo.label} Ticket #${number}`)
    .setDescription(
      `Hey ${user}, thanks for reaching out about **${typeInfo.label.toLowerCase()}**. Support will be with you shortly.\n\nPlease describe what you need in as much detail as possible.`,
    )
    .setFooter({ text: `Opened by ${user.tag}` });

  await channel.send({
    content: `${user} <@&${settings.supportRoleId}>`,
    embeds: [embed],
    components: [ticketControlRow(false)],
  });

  if (settings.logChannelId) {
    const logChannel = guild.channels.cache.get(settings.logChannelId);
    if (logChannel) {
      logChannel
        .send({ embeds: [baseEmbed().setDescription(`🎫 ${typeInfo.label} ticket #${number} opened by ${user.tag} — ${channel}`)] })
        .catch(() => {});
    }
  }

  await interaction.editReply({ embeds: [baseEmbed().setDescription(`Your ticket has been created: ${channel}`)] });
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

  updateTicketRecord(interaction.channel.id, { claimedBy: interaction.user.id });
  await interaction.message.edit({ components: [ticketControlRow(true)] });
  await interaction.reply({ embeds: [baseEmbed().setDescription(`🙋 ${interaction.user} claimed this ticket.`)] });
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

// ---------- prefix commands ----------

const commands = new Map();
function cmd(names, handler, meta = {}) {
  const list = Array.isArray(names) ? names : [names];
  for (const name of list) commands.set(name, { handler, ...meta });
}

cmd('ping', async (message) => {
  const sent = await message.reply({ embeds: [baseEmbed().setDescription('Pinging...')] });
  const latency = sent.createdTimestamp - message.createdTimestamp;
  await sent.edit({
    embeds: [baseEmbed().setDescription(`🏓 Pong! Latency: **${latency}ms** | API: **${Math.round(client.ws.ping)}ms**`)],
  });
}, { category: 'Utility', description: 'Check the bot\'s latency.' });

cmd('help', async (message) => {
  const embed = baseEmbed().setTitle('📖 Donut Lava — Commands').setDescription(`Prefix: \`${PREFIX}\``);
  const grouped = {};
  for (const [name, def] of commands) {
    const cat = def.category || 'Misc';
    grouped[cat] = grouped[cat] || [];
    grouped[cat].push(`\`${PREFIX}${name}\` — ${def.description || 'No description'}`);
  }
  for (const [cat, list] of Object.entries(grouped)) embed.addFields({ name: cat, value: list.join('\n') });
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

cmd('dice', async (message, args) => {
  const sides = parseInt(args[0], 10) || 6;
  if (sides < 2 || sides > 1000) return message.reply({ embeds: [error('Sides must be between 2 and 1000.')] });
  const roll = Math.floor(Math.random() * sides) + 1;
  return message.reply({ embeds: [baseEmbed().setDescription(`🎲 You rolled a **${roll}** (out of ${sides}).`)] });
}, { category: 'Fun', description: 'Roll a die. Usage: `,dice [sides]`' });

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

cmd('clear', async (message, args) => {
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

// ---------- events ----------

client.once('ready', () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  client.user.setActivity(`${PREFIX}help`, { type: ActivityType.Watching });
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;
  try {
    if (interaction.customId in TICKET_TYPES) return await createTicket(interaction, interaction.customId);
    if (interaction.customId === 'ticket_claim') return await claimTicket(interaction);
    if (interaction.customId === 'ticket_close') return await closeTicketButton(interaction);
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

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  handleLeveling(message);

  if (!message.content.startsWith(PREFIX)) return;
  const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const commandName = args.shift()?.toLowerCase();
  if (!commandName) return;
  const command = commands.get(commandName);
  if (!command) return;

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
