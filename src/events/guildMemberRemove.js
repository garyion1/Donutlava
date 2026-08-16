const { settingsStore } = require('../database/store');
const { baseEmbed } = require('../utils/embeds');

module.exports = {
  name: 'guildMemberRemove',
  async execute(member) {
    const settings = settingsStore.get(member.guild.id);

    if (settings.leaveChannelId) {
      const channel = member.guild.channels.cache.get(settings.leaveChannelId);
      if (channel) {
        const embed = baseEmbed()
          .setTitle('Goodbye 👋')
          .setDescription(`**${member.user.tag}** has left the server.`)
          .setThumbnail(member.user.displayAvatarURL());
        channel.send({ embeds: [embed] }).catch(() => {});
      }
    }
  },
};
