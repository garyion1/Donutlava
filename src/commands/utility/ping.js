const { SlashCommandBuilder } = require('discord.js');
const { baseEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder().setName('ping').setDescription("Check the bot's latency."),
  async execute(interaction) {
    const sent = await interaction.reply({ embeds: [baseEmbed().setDescription('Pinging...')], fetchReply: true });
    const latency = sent.createdTimestamp - interaction.createdTimestamp;
    await interaction.editReply({
      embeds: [baseEmbed().setDescription(`🏓 Pong! Latency: **${latency}ms** | API: **${Math.round(interaction.client.ws.ping)}ms**`)],
    });
  },
};
