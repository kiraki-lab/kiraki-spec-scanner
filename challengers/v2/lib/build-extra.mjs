import { LEVEL_MISSIONS, TIERS } from "./challengers-s5-data.mjs";

export const minLevel = LEVEL_MISSIONS[0].level;
export const maxLevel = LEVEL_MISSIONS.at(-1).level;
export const expStart = LEVEL_MISSIONS.find(row => row.exp > 0).level;

export const bossNames = {
  zakum: "자쿰", magnus: "매그너스", vellum: "벨룸", papulatus: "파풀라투스",
  lotus: "스우", damien: "데미안", slime: "가디언 엔젤 슬라임", lucid: "루시드",
  will: "윌", dusk: "더스크", verusHilla: "진 힐라", darknell: "듄켈",
  blackMage: "검은 마법사", seren: "세렌", kalos: "칼로스", adversary: "대적자",
  kaling: "카링", bellona: "벨로나", brilliantOmen: "찬란한 흉성", mayrin: "메이린", hilde: "힐데",
};
export const difficulties = { normal: "노멀", hard: "하드", chaos: "카오스", easy: "이지", extreme: "익스트림" };
export function bossLabel(id) {
  const [boss, difficulty] = id.split(".");
  return difficulties[difficulty] + " " + bossNames[boss];
}

export const tierNames = {
  beginner: "비기너", bronze: "브론즈", silver: "실버", gold: "골드", platinum: "플래티넘",
  emerald: "에메랄드", sapphire: "사파이어", diamond: "다이아몬드", master: "마스터",
  grandmaster: "그랜드마스터", ranking: "챌린저(랭킹)",
};
export const artifactCaps = {
  beginner: 12, bronze: 15, silver: 18, gold: 21, platinum: 24, emerald: 26,
  sapphire: 28, diamond: 30, master: 33, grandmaster: 36, ranking: 36,
};

export const commonBuffs = {
  expMultiplier: 1.5, stance: 100, summonDuration: 10, cooldownReduction: 5,
  guildContributionMultiplier: 2, runeDuration: 50,
};
export const buffLabels = {
  attack: "공/마", normal: "일몹뎀", boss: "보공", ignore: "방무", crit: "크확", damage: "크뎀",
  duration: "벞지", stat: "올스탯", hp: "HP/MP", meso: "메획", drop: "드롭",
};
function stats(attack, normal, boss, ignore, crit, damage, duration, stat, hp, meso = 0, drop = 0) {
  return { attack, normal, boss, ignore, crit, damage, duration, stat, hp, meso, drop };
}
const sapphire = stats(80, 150, 70, 70, 60, 40, 60, 100, 5000, 20, 20);
export const buffs = {
  beginner: stats(50, 100, 30, 30, 30, 30, 30, 50, 2500),
  bronze: stats(50, 150, 30, 30, 30, 30, 30, 50, 2500),
  silver: stats(55, 150, 40, 40, 30, 30, 30, 60, 3000),
  gold: stats(60, 150, 50, 50, 30, 30, 30, 70, 3500),
  platinum: stats(70, 150, 60, 60, 40, 35, 30, 90, 4500),
  emerald: stats(80, 150, 70, 70, 50, 40, 60, 100, 5000),
  sapphire, diamond: sapphire, master: sapphire, grandmaster: sapphire, ranking: sapphire,
};

export const tiers = [{ id: "beginner", points: 0, hilde: null }, ...TIERS].map(tier => ({
  ...tier, name: tierNames[tier.id], cap: artifactCaps[tier.id],
  requirement: tier.hilde ? bossLabel("hilde." + tier.hilde) : "",
}));
