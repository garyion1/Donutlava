const { SlashCommandBuilder } = require('discord.js');
const { levelStore } = require('../../database/store');
const { baseEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder().setName('leaderboard').setDescription('Show the server XP leaderboard.'),
  async execute(interaction) {
    const top = levelStore.leaderboard(interaction.guild.id, 10);
    if (!top.length) {
      return interaction.reply({ embeds: [baseEmbed().setDescription('No one has earned XP yet.')] });
    }
    const description = top.map((entry, i) => `**${i + 1}.** <@${entry.userId}> — Level ${entry.level} (${entry.xp} XP)`).join('\n');
    return interaction.reply({ embeds: [baseEmbed().setTitle('🏆 XP Leaderboard').setDescription(description)] });
  },
};
