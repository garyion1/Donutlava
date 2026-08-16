const { EmbedBuilder } = require('discord.js');
const config = require('../config');

function baseEmbed() {
  return new EmbedBuilder().setColor(config.color).setTimestamp();
}

function successEmbed(description) {
  return baseEmbed().setDescription(`✅ ${description}`);
}

function errorEmbed(description) {
  return baseEmbed().setColor(0xe74c3c).setDescription(`❌ ${description}`);
}

function infoEmbed(description) {
  return baseEmbed().setDescription(description);
}

module.exports = { baseEmbed, successEmbed, errorEmbed, infoEmbed };
