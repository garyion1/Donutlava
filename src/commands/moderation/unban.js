const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unban')
    .setDescription('Unban a user by ID.')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .setDMPermission(false)
    .addStringOption((o) => o.setName('user-id').setDescription('The ID of the user to unban').setRequired(true)),
  async execute(interaction) {
    const userId = interaction.options.getString('user-id');
    try {
      await interaction.guild.members.unban(userId);
      return interaction.reply({ embeds: [successEmbed(`Unbanned user with ID \`${userId}\`.`)] });
    } catch {
      return interaction.reply({
        embeds: [errorEmbed('Could not unban that user. Check the ID is correct and they are banned.')],
        ephemeral: true,
      });
    }
  },
};
