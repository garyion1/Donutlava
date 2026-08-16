const { REST, Routes } = require('discord.js');
const config = require('./config');
const { loadCommands } = require('./handlers/commandHandler');

async function main() {
  if (!config.token || !config.clientId) {
    console.error('Missing DISCORD_TOKEN or CLIENT_ID in .env.');
    process.exit(1);
  }

  const commands = loadCommands();
  const body = [...commands.values()].map((c) => c.data.toJSON());

  const rest = new REST({ version: '10' }).setToken(config.token);

  try {
    if (config.guildId) {
      await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body });
      console.log(`✅ Registered ${body.length} commands to guild ${config.guildId} (instant).`);
    } else {
      await rest.put(Routes.applicationCommands(config.clientId), { body });
      console.log(`✅ Registered ${body.length} global commands (may take up to 1 hour to propagate).`);
    }
  } catch (err) {
    console.error('Failed to register commands:', err);
    process.exit(1);
  }
}

main();
