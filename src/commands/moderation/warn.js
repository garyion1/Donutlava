const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { warningStore } = require('../../database/store');
const { successEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Warn a member.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('User to warn').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true)),
  async execute(interaction) {
    const target = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason');

    const warnings = warningStore.add(interaction.guild.id, target.id, {
      reason,
      moderatorId: interaction.user.id,
      timestamp: Date.now(),
    });

    target.send({ embeds: [successEmbed(`You were warned in **${interaction.guild.name}**: ${reason}`)] }).catch(() => {});

    return interaction.reply({
      embeds: [successEmbed(`**${target.tag}** has been warned (${warnings.length} total). Reason: ${reason}`)],
    });
  },
};
