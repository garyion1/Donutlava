const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Kick a member from the server.')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('User to kick').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for the kick').setRequired(false)),
  async execute(interaction) {
    const target = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) {
      return interaction.reply({ embeds: [errorEmbed('That user is not in this server.')], ephemeral: true });
    }
    if (!member.kickable) {
      return interaction.reply({
        embeds: [errorEmbed('I cannot kick this member (role hierarchy or missing permissions).')],
        ephemeral: true,
      });
    }

    await member.kick(`${reason} — by ${interaction.user.tag}`);
    return interaction.reply({ embeds: [successEmbed(`**${target.tag}** was kicked. Reason: ${reason}`)] });
  },
};
