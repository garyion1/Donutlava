const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function filePath(name) {
  return path.join(DATA_DIR, `${name}.json`);
}

function load(name) {
  const p = filePath(name);
  if (!fs.existsSync(p)) return {};
  try {
    const raw = fs.readFileSync(p, 'utf8');
    return raw ? JSON.parse(raw) : {};
  } catch (err) {
    console.error(`Failed to parse ${name}.json, treating as empty.`, err);
    return {};
  }
}

function save(name, data) {
  fs.writeFileSync(filePath(name), JSON.stringify(data, null, 2));
}

const DEFAULT_SETTINGS = {
  welcomeChannelId: null,
  leaveChannelId: null,
  logChannelId: null,
  autoRoleId: null,
  supportRoleId: null,
  ticketCategoryId: null,
  transcriptChannelId: null,
  ticketCounter: 0,
};

const settingsStore = {
  get(guildId) {
    const all = load('settings');
    return { ...DEFAULT_SETTINGS, ...(all[guildId] || {}) };
  },
  set(guildId, key, value) {
    const all = load('settings');
    all[guildId] = { ...DEFAULT_SETTINGS, ...(all[guildId] || {}), [key]: value };
    save('settings', all);
    return all[guildId];
  },
  nextTicketNumber(guildId) {
    const all = load('settings');
    const current = { ...DEFAULT_SETTINGS, ...(all[guildId] || {}) };
    current.ticketCounter += 1;
    all[guildId] = current;
    save('settings', all);
    return current.ticketCounter;
  },
};

const ticketStore = {
  get(channelId) {
    return load('tickets')[channelId] || null;
  },
  create(channelId, data) {
    const all = load('tickets');
    all[channelId] = { ...data, status: 'open', createdAt: Date.now() };
    save('tickets', all);
    return all[channelId];
  },
  update(channelId, patch) {
    const all = load('tickets');
    if (!all[channelId]) return null;
    all[channelId] = { ...all[channelId], ...patch };
    save('tickets', all);
    return all[channelId];
  },
  delete(channelId) {
    const all = load('tickets');
    delete all[channelId];
    save('tickets', all);
  },
  findOpenByUser(guildId, userId) {
    const all = load('tickets');
    return Object.entries(all).find(
      ([, t]) => t.guildId === guildId && t.userId === userId && t.status === 'open',
    );
  },
};

const warningStore = {
  add(guildId, userId, warning) {
    const all = load('warnings');
    all[guildId] = all[guildId] || {};
    all[guildId][userId] = all[guildId][userId] || [];
    all[guildId][userId].push(warning);
    save('warnings', all);
    return all[guildId][userId];
  },
  get(guildId, userId) {
    const all = load('warnings');
    return (all[guildId] && all[guildId][userId]) || [];
  },
  clear(guildId, userId) {
    const all = load('warnings');
    if (all[guildId]) delete all[guildId][userId];
    save('warnings', all);
  },
};

const levelStore = {
  get(guildId, userId) {
    const all = load('levels');
    return (all[guildId] && all[guildId][userId]) || { xp: 0, level: 0, lastMessage: 0 };
  },
  set(guildId, userId, data) {
    const all = load('levels');
    all[guildId] = all[guildId] || {};
    all[guildId][userId] = data;
    save('levels', all);
  },
  leaderboard(guildId, limit = 10) {
    const all = load('levels');
    const guildData = all[guildId] || {};
    return Object.entries(guildData)
      .map(([userId, data]) => ({ userId, ...data }))
      .sort((a, b) => b.xp - a.xp)
      .slice(0, limit);
  },
};

module.exports = { settingsStore, ticketStore, warningStore, levelStore };
