const ticketHandler = require('../handlers/ticketHandler');
const { errorEmbed } = require('../utils/embeds');

async function replyError(interaction, message) {
  const payload = { embeds: [errorEmbed(message)], ephemeral: true };
  if (interaction.replied || interaction.deferred) {
    await interaction.followUp(payload).catch(() => {});
  } else {
    await interaction.reply(payload).catch(() => {});
  }
}

module.exports = {
  name: 'interactionCreate',
  async execute(interaction, client) {
    if (interaction.isChatInputCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (!command) return;
      try {
        await command.execute(interaction, client);
      } catch (err) {
        console.error(`Error executing /${interaction.commandName}:`, err);
        await replyError(interaction, 'Something went wrong while running that command.');
      }
      return;
    }

    if (interaction.isButton()) {
      try {
        if (interaction.customId === 'ticket_create') return await ticketHandler.createTicket(interaction);
        if (interaction.customId === 'ticket_claim') return await ticketHandler.claimTicket(interaction);
        if (interaction.customId === 'ticket_close') return await ticketHandler.closeTicket(interaction);
      } catch (err) {
        console.error('Error handling button interaction:', err);
        await replyError(interaction, 'Something went wrong.');
      }
    }
  },
};
