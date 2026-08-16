const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { settingsStore } = require('../../database/store');
const { successEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket-setup')
    .setDescription('Configure the ticket system.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('category')
        .setDescription('Category tickets are created under.')
        .addChannelOption((o) =>
          o
            .setName('category')
            .setDescription('Category')
            .addChannelTypes(ChannelType.GuildCategory)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('support-role')
        .setDescription('Role that can see and manage tickets.')
        .addRoleOption((o) => o.setName('role').setDescription('Role').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('log-channel')
        .setDescription('Channel for ticket open/close logs.')
        .addChannelOption((o) =>
          o.setName('channel').setDescription('Channel').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('transcript-channel')
        .setDescription('Channel where closed ticket transcripts are sent.')
        .addChannelOption((o) =>
          o.setName('channel').setDescription('Channel').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    ),
  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === 'category') {
      const category = interaction.options.getChannel('category');
      settingsStore.set(guildId, 'ticketCategoryId', category.id);
      return interaction.reply({
        embeds: [successEmbed(`Tickets will be created under **${category.name}**.`)],
        ephemeral: true,
      });
    }
    if (sub === 'support-role') {
      const role = interaction.options.getRole('role');
      settingsStore.set(guildId, 'supportRoleId', role.id);
      return interaction.reply({ embeds: [successEmbed(`${role} can now view and manage tickets.`)], ephemeral: true });
    }
    if (sub === 'log-channel') {
      const channel = interaction.options.getChannel('channel');
      settingsStore.set(guildId, 'logChannelId', channel.id);
      return interaction.reply({ embeds: [successEmbed(`Ticket logs will be sent to ${channel}.`)], ephemeral: true });
    }
    if (sub === 'transcript-channel') {
      const channel = interaction.options.getChannel('channel');
      settingsStore.set(guildId, 'transcriptChannelId', channel.id);
      return interaction.reply({ embeds: [successEmbed(`Transcripts will be sent to ${channel}.`)], ephemeral: true });
    }
  },
};
