const { levelStore } = require('../database/store');
const { addXp } = require('../utils/leveling');
const { baseEmbed } = require('../utils/embeds');

const COOLDOWN_MS = 60000;

module.exports = {
  name: 'messageCreate',
  async execute(message) {
    if (message.author.bot || !message.guild) return;

    const current = levelStore.get(message.guild.id, message.author.id);
    const now = Date.now();
    if (now - (current.lastMessage || 0) < COOLDOWN_MS) return;

    const gained = Math.floor(Math.random() * 11) + 15; // 15-25 xp
    const result = addXp(current, gained);
    levelStore.set(message.guild.id, message.author.id, { xp: result.xp, level: result.level, lastMessage: now });

    if (result.leveledUp) {
      message.channel
        .send({ embeds: [baseEmbed().setDescription(`🎉 ${message.author} leveled up to **level ${result.level}**!`)] })
        .catch(() => {});
    }
  },
};
