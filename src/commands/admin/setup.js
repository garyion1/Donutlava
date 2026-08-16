const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { settingsStore } = require('../../database/store');
const { successEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Configure server settings for Donut Lava.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('welcome-channel')
        .setDescription('Set the welcome message channel.')
        .addChannelOption((o) =>
          o.setName('channel').setDescription('Channel').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('leave-channel')
        .setDescription('Set the leave message channel.')
        .addChannelOption((o) =>
          o.setName('channel').setDescription('Channel').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('log-channel')
        .setDescription('Set the moderation/log channel.')
        .addChannelOption((o) =>
          o.setName('channel').setDescription('Channel').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('auto-role')
        .setDescription('Set the role given to new members.')
        .addRoleOption((o) => o.setName('role').setDescription('Role').setRequired(true)),
    ),
  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === 'welcome-channel') {
      const channel = interaction.options.getChannel('channel');
      settingsStore.set(guildId, 'welcomeChannelId', channel.id);
      return interaction.reply({ embeds: [successEmbed(`Welcome messages will be sent to ${channel}.`)], ephemeral: true });
    }
    if (sub === 'leave-channel') {
      const channel = interaction.options.getChannel('channel');
      settingsStore.set(guildId, 'leaveChannelId', channel.id);
      return interaction.reply({ embeds: [successEmbed(`Leave messages will be sent to ${channel}.`)], ephemeral: true });
    }
    if (sub === 'log-channel') {
      const channel = interaction.options.getChannel('channel');
      settingsStore.set(guildId, 'logChannelId', channel.id);
      return interaction.reply({ embeds: [successEmbed(`Logs will be sent to ${channel}.`)], ephemeral: true });
    }
    if (sub === 'auto-role') {
      const role = interaction.options.getRole('role');
      settingsStore.set(guildId, 'autoRoleId', role.id);
      return interaction.reply({
        embeds: [successEmbed(`New members will automatically receive ${role}.`)],
        ephemeral: true,
      });
    }
  },
};
