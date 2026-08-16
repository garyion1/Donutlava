const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { warningStore } = require('../../database/store');
const { baseEmbed, infoEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('warnings')
    .setDescription('View warnings for a member.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)),
  async execute(interaction) {
    const target = interaction.options.getUser('user');
    const warnings = warningStore.get(interaction.guild.id, target.id);

    if (!warnings.length) {
      return interaction.reply({ embeds: [infoEmbed(`${target.tag} has no warnings.`)], ephemeral: true });
    }

    const embed = baseEmbed()
      .setTitle(`Warnings for ${target.tag}`)
      .setDescription(
        warnings
          .map((w, i) => `**${i + 1}.** ${w.reason} — <@${w.moderatorId}>, <t:${Math.floor(w.timestamp / 1000)}:R>`)
          .join('\n'),
      );

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
