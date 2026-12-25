import { HILDE_ENTRY } from "./challengers-s5-data.mjs";

// 넥슨 게임정보 「보스별 주요 보상」의 입장 레벨. 여기 없는 보스는 260레벨이면 모두 들어간다.
const ENTRY = Object.freeze({ kalos: 265, adversary: 270, kaling: 275, bellona: 280, brilliantOmen: 280 });

export function entryLevel(id) {
  const [boss, difficulty] = id.split(".");
  return boss === "hilde" ? HILDE_ENTRY[difficulty] : ENTRY[boss] ?? 0;
}

export const canEnter = (id, level) => level >= entryLevel(id);
