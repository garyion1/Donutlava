const fs = require('fs');
const path = require('path');

function loadCommands() {
  const commands = new Map();
  const commandsPath = path.join(__dirname, '..', 'commands');
  const categories = fs
    .readdirSync(commandsPath)
    .filter((f) => fs.statSync(path.join(commandsPath, f)).isDirectory());

  for (const category of categories) {
    const categoryPath = path.join(commandsPath, category);
    const files = fs.readdirSync(categoryPath).filter((f) => f.endsWith('.js'));
    for (const file of files) {
      const command = require(path.join(categoryPath, file));
      if (!command.data || !command.execute) {
        console.warn(`Skipping invalid command file: ${category}/${file}`);
        continue;
      }
      command.category = category;
      commands.set(command.data.name, command);
    }
  }

  return commands;
}

module.exports = { loadCommands };
