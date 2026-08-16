const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { baseEmbed, errorEmbed } = require('../../utils/embeds');
const { panelRow } = require('../../handlers/ticketHandler');
const { settingsStore } = require('../../database/store');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket-panel')
    .setDescription('Post the ticket creation panel in this channel.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addStringOption((o) => o.setName('title').setDescription('Panel title').setRequired(false))
    .addStringOption((o) => o.setName('description').setDescription('Panel description').setRequired(false)),
  async execute(interaction) {
    const settings = settingsStore.get(interaction.guild.id);
    if (!settings.ticketCategoryId || !settings.supportRoleId) {
      return interaction.reply({
        embeds: [errorEmbed('Run `/ticket-setup category` and `/ticket-setup support-role` first.')],
        ephemeral: true,
      });
    }

    const title = interaction.options.getString('title') || '🎫 Support Tickets';
    const description =
      interaction.options.getString('description') ||
      'Need help? Click the button below to open a private ticket with our support team.';

    const embed = baseEmbed().setTitle(title).setDescription(description);
    await interaction.channel.send({ embeds: [embed], components: [panelRow()] });
    await interaction.reply({ embeds: [baseEmbed().setDescription('Panel posted.')], ephemeral: true });
  },
};
