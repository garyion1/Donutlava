const { settingsStore } = require('../database/store');
const { baseEmbed } = require('../utils/embeds');

module.exports = {
  name: 'messageDelete',
  async execute(message) {
    if (!message.guild || message.author?.bot) return;
    const settings = settingsStore.get(message.guild.id);
    if (!settings.logChannelId) return;
    const logChannel = message.guild.channels.cache.get(settings.logChannelId);
    if (!logChannel) return;

    const embed = baseEmbed()
      .setTitle('🗑️ Message Deleted')
      .setDescription(message.content || '*[no cached content]*')
      .addFields(
        { name: 'Author', value: message.author ? message.author.tag : 'Unknown', inline: true },
        { name: 'Channel', value: `${message.channel}`, inline: true },
      );
    logChannel.send({ embeds: [embed] }).catch(() => {});
  },
};
