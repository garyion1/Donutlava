const { SlashCommandBuilder } = require('discord.js');
const { levelStore } = require('../../database/store');
const { xpForLevel } = require('../../utils/leveling');
const { baseEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rank')
    .setDescription("Show your (or another user's) level and XP.")
    .addUserOption((o) => o.setName('user').setDescription('User').setRequired(false)),
  async execute(interaction) {
    const target = interaction.options.getUser('user') || interaction.user;
    const data = levelStore.get(interaction.guild.id, target.id);
    const needed = xpForLevel(data.level);

    const embed = baseEmbed()
      .setTitle(`${target.username}'s Rank`)
      .setThumbnail(target.displayAvatarURL())
      .addFields({ name: 'Level', value: `${data.level}`, inline: true }, { name: 'XP', value: `${data.xp} / ${needed}`, inline: true });
    return interaction.reply({ embeds: [embed] });
  },
};
