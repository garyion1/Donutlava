const { settingsStore } = require('../database/store');
const { baseEmbed } = require('../utils/embeds');

module.exports = {
  name: 'guildMemberAdd',
  async execute(member) {
    const settings = settingsStore.get(member.guild.id);

    if (settings.autoRoleId) {
      const role = member.guild.roles.cache.get(settings.autoRoleId);
      if (role) member.roles.add(role).catch((err) => console.error('Failed to add auto-role:', err));
    }

    if (settings.welcomeChannelId) {
      const channel = member.guild.channels.cache.get(settings.welcomeChannelId);
      if (channel) {
        const embed = baseEmbed()
          .setTitle('Welcome! 🎉')
          .setDescription(`${member} just joined **${member.guild.name}**. You're member #${member.guild.memberCount}.`)
          .setThumbnail(member.user.displayAvatarURL());
        channel.send({ embeds: [embed] }).catch(() => {});
      }
    }
  },
};
