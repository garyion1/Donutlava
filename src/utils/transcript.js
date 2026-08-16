const { AttachmentBuilder } = require('discord.js');

async function buildTranscript(channel) {
  const messages = await channel.messages.fetch({ limit: 100 });
  const sorted = [...messages.values()].reverse();
  const lines = sorted.map((m) => {
    const time = new Date(m.createdTimestamp).toISOString();
    const content = m.content || (m.attachments.size ? '[attachment]' : '[no content]');
    return `[${time}] ${m.author.tag}: ${content}`;
  });
  const text = lines.join('\n') || 'No messages.';
  return new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `${channel.name}-transcript.txt` });
}

module.exports = { buildTranscript };
