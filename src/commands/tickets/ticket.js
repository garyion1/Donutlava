const { SlashCommandBuilder } = require('discord.js');
const ticketHandler = require('../../handlers/ticketHandler');
const { errorEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Manage the current ticket.')
    .setDMPermission(false)
    .addSubcommand((sub) => sub.setName('close').setDescription('Close this ticket.'))
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('Add a user to this ticket.')
        .addUserOption((o) => o.setName('user').setDescription('User to add').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('Remove a user from this ticket.')
        .addUserOption((o) => o.setName('user').setDescription('User to remove').setRequired(true)),
    ),
  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'close') return ticketHandler.closeTicket(interaction);
    if (sub === 'add') return ticketHandler.addUser(interaction, interaction.options.getUser('user'));
    if (sub === 'remove') return ticketHandler.removeUser(interaction, interaction.options.getUser('user'));
    return interaction.reply({ embeds: [errorEmbed('Unknown subcommand.')], ephemeral: true });
  },
};
