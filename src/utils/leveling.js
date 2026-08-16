function xpForLevel(level) {
  return 5 * level ** 2 + 50 * level + 100;
}

function addXp(current, gained) {
  let { xp, level } = current;
  xp += gained;
  let leveledUp = false;
  while (xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
    leveledUp = true;
  }
  return { xp, level, leveledUp };
}

module.exports = { xpForLevel, addXp };
