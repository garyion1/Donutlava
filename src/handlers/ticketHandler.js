const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const { settingsStore, ticketStore } = require('../database/store');
const { baseEmbed, errorEmbed } = require('../utils/embeds');
const { isStaff } = require('../utils/permissions');
const { buildTranscript } = require('../utils/transcript');

function panelRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket_create')
      .setLabel('Open Ticket')
      .setEmoji('🎫')
      .setStyle(ButtonStyle.Primary),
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

async function createTicket(interaction) {
  const { guild, user } = interaction;
  const settings = settingsStore.get(guild.id);

  if (!settings.ticketCategoryId || !settings.supportRoleId) {
    return interaction.reply({
      embeds: [errorEmbed('Tickets are not configured yet. Ask an admin to run `/ticket-setup`.')],
      ephemeral: true,
    });
  }

  const existing = ticketStore.findOpenByUser(guild.id, user.id);
  if (existing) {
    return interaction.reply({
      embeds: [errorEmbed(`You already have an open ticket: <#${existing[0]}>`)],
      ephemeral: true,
    });
  }

  await interaction.deferReply({ ephemeral: true });

  const number = settingsStore.nextTicketNumber(guild.id);
  const channelName = `ticket-${number.toString().padStart(4, '0')}`;

  const channel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: settings.ticketCategoryId,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      },
      {
        id: settings.supportRoleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      },
      {
        id: interaction.client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
        ],
      },
    ],
  });

  ticketStore.create(channel.id, { guildId: guild.id, userId: user.id, number, claimedBy: null });

  const embed = baseEmbed()
    .setTitle(`Ticket #${number}`)
    .setDescription(
      `Hey ${user}, thanks for reaching out. Support will be with you shortly.\n\nDescribe your issue in as much detail as possible.`,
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
        .send({ embeds: [baseEmbed().setDescription(`🎫 Ticket #${number} opened by ${user.tag} — ${channel}`)] })
        .catch(() => {});
    }
  }

  await interaction.editReply({ embeds: [baseEmbed().setDescription(`Your ticket has been created: ${channel}`)] });
}

async function claimTicket(interaction) {
  const ticket = ticketStore.get(interaction.channel.id);
  if (!ticket) {
    return interaction.reply({ embeds: [errorEmbed('This is not a ticket channel.')], ephemeral: true });
  }
  if (!isStaff(interaction.member)) {
    return interaction.reply({
      embeds: [errorEmbed('Only support staff can claim tickets.')],
      ephemeral: true,
    });
  }
  if (ticket.claimedBy) {
    return interaction.reply({
      embeds: [errorEmbed('This ticket has already been claimed.')],
      ephemeral: true,
    });
  }

  ticketStore.update(interaction.channel.id, { claimedBy: interaction.user.id });

  await interaction.message.edit({ components: [ticketControlRow(true)] });
  await interaction.reply({ embeds: [baseEmbed().setDescription(`🙋 ${interaction.user} claimed this ticket.`)] });
}

async function closeTicket(interaction) {
  const ticket = ticketStore.get(interaction.channel.id);
  if (!ticket) {
    return interaction.reply({ embeds: [errorEmbed('This is not a ticket channel.')], ephemeral: true });
  }

  const canClose = isStaff(interaction.member) || interaction.user.id === ticket.userId;
  if (!canClose) {
    return interaction.reply({
      embeds: [errorEmbed('You do not have permission to close this ticket.')],
      ephemeral: true,
    });
  }

  await interaction.reply({ embeds: [baseEmbed().setDescription('🔒 Closing ticket and saving transcript...')] });

  const settings = settingsStore.get(interaction.guild.id);
  try {
    const transcript = await buildTranscript(interaction.channel);
    if (settings.transcriptChannelId) {
      const transcriptChannel = interaction.guild.channels.cache.get(settings.transcriptChannelId);
      if (transcriptChannel) {
        await transcriptChannel.send({
          embeds: [
            baseEmbed().setDescription(
              `Transcript for ticket #${ticket.number} — opened by <@${ticket.userId}>, closed by ${interaction.user}`,
            ),
          ],
          files: [transcript],
        });
      }
    }
  } catch (err) {
    console.error('Failed to build/send transcript:', err);
  }

  ticketStore.update(interaction.channel.id, {
    status: 'closed',
    closedBy: interaction.user.id,
    closedAt: Date.now(),
  });

  if (settings.logChannelId) {
    const logChannel = interaction.guild.channels.cache.get(settings.logChannelId);
    if (logChannel) {
      logChannel
        .send({ embeds: [baseEmbed().setDescription(`🔒 Ticket #${ticket.number} closed by ${interaction.user.tag}`)] })
        .catch(() => {});
    }
  }

  setTimeout(() => {
    interaction.channel.delete().catch(() => {});
    ticketStore.delete(interaction.channel.id);
  }, 5000);
}

async function addUser(interaction, targetUser) {
  const ticket = ticketStore.get(interaction.channel.id);
  if (!ticket) {
    return interaction.reply({ embeds: [errorEmbed('This is not a ticket channel.')], ephemeral: true });
  }
  if (!isStaff(interaction.member)) {
    return interaction.reply({ embeds: [errorEmbed('Only support staff can add users.')], ephemeral: true });
  }

  await interaction.channel.permissionOverwrites.edit(targetUser.id, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
  });
  await interaction.reply({ embeds: [baseEmbed().setDescription(`➕ Added ${targetUser} to the ticket.`)] });
}

async function removeUser(interaction, targetUser) {
  const ticket = ticketStore.get(interaction.channel.id);
  if (!ticket) {
    return interaction.reply({ embeds: [errorEmbed('This is not a ticket channel.')], ephemeral: true });
  }
  if (!isStaff(interaction.member)) {
    return interaction.reply({ embeds: [errorEmbed('Only support staff can remove users.')], ephemeral: true });
  }

  await interaction.channel.permissionOverwrites.delete(targetUser.id);
  await interaction.reply({ embeds: [baseEmbed().setDescription(`➖ Removed ${targetUser} from the ticket.`)] });
}

module.exports = { panelRow, ticketControlRow, createTicket, claimTicket, closeTicket, addUser, removeUser };
