const { SlashCommandBuilder } = require('discord.js');
const { baseEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription("Show a user's avatar.")
    .addUserOption((o) => o.setName('user').setDescription('User').setRequired(false)),
  async execute(interaction) {
    const target = interaction.options.getUser('user') || interaction.user;
    const embed = baseEmbed().setTitle(`${target.tag}'s avatar`).setImage(target.displayAvatarURL({ size: 512 }));
    return interaction.reply({ embeds: [embed] });
  },
};
