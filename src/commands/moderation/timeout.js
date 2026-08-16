const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { parseDuration, formatDuration } = require('../../utils/time');

const MAX_TIMEOUT = 28 * 24 * 60 * 60 * 1000;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('Timeout (mute) a member.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('User to timeout').setRequired(true))
    .addStringOption((o) => o.setName('duration').setDescription('e.g. 10m, 1h, 1d (max 28d)').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false)),
  async execute(interaction) {
    const target = interaction.options.getUser('user');
    const durationStr = interaction.options.getString('duration');
    const reason = interaction.options.getString('reason') || 'No reason provided';

    const ms = parseDuration(durationStr);
    if (!ms || ms > MAX_TIMEOUT) {
      return interaction.reply({
        embeds: [errorEmbed('Invalid duration. Use formats like `10m`, `1h`, `1d` (max 28d).')],
        ephemeral: true,
      });
    }

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member || !member.moderatable) {
      return interaction.reply({
        embeds: [errorEmbed('I cannot timeout this member (role hierarchy or missing permissions).')],
        ephemeral: true,
      });
    }

    await member.timeout(ms, `${reason} — by ${interaction.user.tag}`);
    return interaction.reply({
      embeds: [successEmbed(`**${target.tag}** was timed out for ${formatDuration(ms)}. Reason: ${reason}`)],
    });
  },
};
