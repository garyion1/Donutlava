const { PermissionFlagsBits } = require('discord.js');
const { settingsStore } = require('../database/store');

function isStaff(member) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.ManageChannels)) return true;
  const settings = settingsStore.get(member.guild.id);
  if (settings.supportRoleId && member.roles.cache.has(settings.supportRoleId)) return true;
  return false;
}

module.exports = { isStaff };
