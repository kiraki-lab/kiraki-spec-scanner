import { BOSS_MISSIONS } from "./challengers-s5-data.mjs";

// art/bosses.webp 와 art/faces.webp 안의 순서.
const bosses = ["zakum", "magnus", "vellum", "papulatus", "lotus", "damien", "slime", "lucid", "will", "mayrin", "dusk",
  "darknell", "verusHilla", "blackMage", "seren", "kalos", "adversary", "kaling", "bellona", "brilliantOmen", "hilde"];
const marks = ["easy", "normal", "hard", "chaos", "extreme"];
const badges = {
  bronze: 0, silver: 1, gold: 2, platinum: 3, emerald: 4, sapphire: 5,
  diamond: 6, master: 7, grandmaster: 8, ranking: 9, coin: 10, crest: 11,
};

function sprite(name, index, cols, rows) {
  if (index === undefined || index < 0) return "";
  const x = index % cols / (cols - 1) * 100;
  const y = Math.floor(index / cols) / (rows - 1) * 100;
  return `<span class="${name}" aria-hidden="true" style="background-position:${x}% ${y}%"></span>`;
}

const bossIndex = id => bosses.indexOf(id.split(".")[0]);
export const icon = id => sprite("icon", bossIndex(id), 5, 5);
export const bossArt = id => sprite("art", bossIndex(id), 5, 5);
export const badge = id => sprite("badge", badges[id], 4, 3);

// 게임 화면처럼 다 잡으면 체크, 일부만 잡으면 마름모를 덮는다.
export function checkMark(done, total) {
  if (!done) return "";
  return sprite("art", bosses.length + (done === total ? 0 : total === 2 ? 1 : done + 1), 5, 5);
}

const y = (index, count) => index / (count - 1) * 100 + "%";
export const difficultyMark = id =>
  `<span class="mark" aria-hidden="true" style="background-position-y:${y(marks.indexOf(id.split(".")[1]), marks.length)}"></span>`;

// 기둥에 쌓는 보스 그림. 노멀·이지는 이름표 없이, 어려운 난이도와 그란디스 보스는 이름표를 붙인다.
const grandis = new Set(["hilde", "seren", "kalos", "adversary", "kaling", "bellona", "brilliantOmen"]);
const plain = new Set(BOSS_MISSIONS.filter(row => ["easy", "normal"].includes(row.difficulty) && !grandis.has(row.boss)).map(row => row.id));
export const faceArt = id =>
  `<span class="face"><i style="background-position-y:${y(bossIndex(id), bosses.length)}"></i>${plain.has(id) ? "" : difficultyMark(id)}</span>`;
