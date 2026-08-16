function parseDuration(input) {
  const match = /^(\d+)\s*(s|m|h|d|w)$/i.exec(String(input).trim());
  if (!match) return null;
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
  return value * multipliers[unit];
}

function formatDuration(ms) {
  const units = [
    ['w', 604800000],
    ['d', 86400000],
    ['h', 3600000],
    ['m', 60000],
    ['s', 1000],
  ];
  for (const [label, size] of units) {
    if (ms >= size) return `${Math.floor(ms / size)}${label}`;
  }
  return `${ms}ms`;
}

module.exports = { parseDuration, formatDuration };
