const { SlashCommandBuilder } = require('discord.js');
const { baseEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder().setName('help').setDescription('List all available commands.'),
  async execute(interaction) {
    const { commands } = interaction.client;
    const categories = {};

    for (const command of commands.values()) {
      const cat = command.category || 'misc';
      categories[cat] = categories[cat] || [];
      categories[cat].push(`\`/${command.data.name}\` — ${command.data.description}`);
    }

    const embed = baseEmbed().setTitle('📖 Donut Lava — Commands');
    for (const [cat, list] of Object.entries(categories)) {
      embed.addFields({ name: cat.charAt(0).toUpperCase() + cat.slice(1), value: list.join('\n') });
    }

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
