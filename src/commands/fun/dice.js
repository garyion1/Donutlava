const { SlashCommandBuilder } = require('discord.js');
const { baseEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('dice')
    .setDescription('Roll a die.')
    .addIntegerOption((o) =>
      o.setName('sides').setDescription('Number of sides (default 6)').setMinValue(2).setMaxValue(1000).setRequired(false),
    ),
  async execute(interaction) {
    const sides = interaction.options.getInteger('sides') || 6;
    const roll = Math.floor(Math.random() * sides) + 1;
    return interaction.reply({ embeds: [baseEmbed().setDescription(`🎲 You rolled a **${roll}** (out of ${sides}).`)] });
  },
};
