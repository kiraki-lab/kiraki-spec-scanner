const bosses = {
  zakum: 0, magnus: 4, vellum: 5, papulatus: 6, lotus: 7, damien: 8, slime: 9,
  lucid: 10, will: 11, bellona: 12, dusk: 13, verusHilla: 14, darknell: 15, blackMage: 16,
  seren: 17, kalos: 18, adversary: 19, kaling: 20, mayrin: 21, brilliantOmen: 22, hilde: 23,
};
const badges = {
  bronze: 0, silver: 1, gold: 2, platinum: 3, emerald: 4, sapphire: 5,
  diamond: 6, master: 7, grandmaster: 8, ranking: 9, coin: 10, crest: 11,
};

function sprite(name, index, cols, rows) {
  if (index === undefined) return "";
  const x = index % cols / (cols - 1) * 100;
  const y = Math.floor(index / cols) / (rows - 1) * 100;
  return `<span class="${name}" aria-hidden="true" style="background-position:${x}% ${y}%"></span>`;
}

export function icon(id) {
  return sprite("icon", bosses[id.split(".")[0]], 6, 4);
}

export function badge(id) {
  return sprite("badge", badges[id], 4, 3);
}
