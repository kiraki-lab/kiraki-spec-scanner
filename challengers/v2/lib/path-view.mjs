import { BOSS_MISSIONS } from "./challengers-s5-data.mjs";
import { expUnits } from "./challengers-score.mjs";
import { canEnter, entryLevel } from "./boss-entry.mjs";
import { bossLabel, bossNames, difficulties, tiers } from "./build-extra.mjs";
import { BOSS_GROUP_ORDER, BOSS_ORDER, bossRank, byRank, clearedUpTo } from "./boss-order.mjs";
import { bossArt, checkMark, difficultyMark, faceArt } from "./icons.mjs";
import { number as n, PAIR } from "./view-model.mjs";
import { LAST_LEVEL, usualLevel } from "./path.mjs";

const MAX_FACES = 7;
const shortNames = { ...bossNames, slime: "가엔슬", blackMage: "검마", brilliantOmen: "흉성" };
const shortDifficulties = { ...difficulties, extreme: "익스" };
const split = id => id.split(".");
const goals = tiers.slice(1);
const tierName = tier => tier.name.replace(/\(.*\)/, "");
export const levelName = row => row.level + (Number(row.exp) ? ` ${row.exp}%` : "");
// 긴 경험치에 보스 수가 가려지지 않게 목록에서만 계산에 쓰는 세 자리까지 보인다.
const optionLevel = row => String(row.exp).length > 6
  ? levelName({ ...row, exp: expUnits(row.exp) / 1000 }) : levelName(row);
const hot = text => `<span class="hot">${text}</span>`;

// 받침이 있으면 이에요, 없으면 예요.
export function be(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code < 11172 && code % 28 ? "이에요" : "예요");
}

function blockedText({ blockedReason, needsLevel, shortBy }, boss) {
  switch (blockedReason) {
    case "needsLevel": return `${bossLabel(boss)}는 ${needsLevel}레벨부터 잡을 수 있어요.`;
    case "difficultyCapBlocked": return "추천 조건에서 보스 제한을 높여야 해요.";
    case "requiredBossExcluded": return "빼 둔 힐데를 다시 넣어야 해요.";
    default: return `지금 조건으로는 보스를 다 잡아도 ${n(shortBy)}점 모자라요.`;
  }
}

function bossLine(picks, pair) {
  if (picks.length > 6) {
    const hardest = picks.map(item => item.id).toSorted((a, b) => bossRank(a) - bossRank(b)).at(-1);
    return `${bossLabel(hardest)}까지 보스 ${picks.length}종 잡으면`;
  }
  const groups = ["easy", "normal", "chaos", "hard", "extreme"].map(difficulty => {
    const names = picks.filter(item => split(item.id)[1] === difficulty).map(item => {
      const name = shortNames[split(item.id)[0]];
      return pair?.chosen === item.id ? `${name}(또는 ${shortNames[split(pair.other)[0]]})` : name;
    });
    return names.length ? difficulties[difficulty] + " " + names.join("·") : "";
  });
  return groups.filter(Boolean).join(", ") + " 잡으면";
}

export function headline({ score, goal, current }, { row, picks, pair, route }) {
  const name = tierName(goal);
  if (score.status === "reached") {
    const next = goals[goals.findIndex(tier => tier.id === current.id) + 1];
    return { title: `${hot(name)} 달성!`, line: next
      ? `${current.id === goal.id ? "" : `지금 ${tierName(current)}까지 왔어요. `}다음은 ${be(tierName(next))}. 아래에서 티어를 누르면 길이 바뀌어요.` : "마지막 티어까지 다 왔어요." };
  }
  if (!row.feasible) return { title: `${levelName(row)}레벨로는 아직 못 가요`, line: blockedText(row, route.needsLevel?.id) };
  const level = row.now ? "지금 레벨이면" : `${hot(levelName(row))}까지 올리면`;
  if (!picks.length) return { title: `${level} 끝!`, line: `레벨만 올려도 ${be(name)}.` };
  return { title: `${level} 보스 ${hot(picks.length + "종")}`, line: `${bossLine(picks, pair)} ${be(name)}.` };
}

export function tierBand({ score, current, goal }, { row, route }) {
  const after = score.status === "reached" || !row.feasible ? score.total : route.projected.total;
  const legend = `<div class="in legend"><span class="is-now">지금 ${n(score.total)}점</span>
    ${after > score.total ? `<span class="is-after">다 하면 ${n(after)}점</span>` : ""}</div>`;
  return legend + `<div class="in tiers">${goals.map((tier, i) => {
    const from = i ? goals[i - 1].points : 0;
    const fill = points => Math.max(0, Math.min(100, (points - from) / (tier.points - from) * 100)).toFixed(1) + "%";
    const target = tier.id === goal.id;
    const tag = target ? "목표" : tier.id === current.id ? "지금" : "";
    return `<button data-action="goal" data-value="${tier.id}" aria-pressed="${target}">
      <span class="emblem" style="--i:${i}"></span><i style="--a:${fill(score.total)};--b:${fill(after)}"></i>
      ${tierName(tier)}<small>${tag ? `<s>${tag}</s>` : ""}${n(tier.points)}</small></button>`;
  }).join("")}</div>`;
}

export function columnsView({ columns, rows, row, picks, pair, suggested }, reached, typing = false) {
  if (reached) return "";
  const cells = columns.map(col => {
    // 아래로 갈수록 쉬운 보스가 오게 쌓는다.
    const ids = col.recommendedBossIds.toSorted((a, b) => bossRank(b) - bossRank(a));
    const shown = ids.length > MAX_FACES ? ids.slice(0, MAX_FACES - 1) : ids;
    const body = !col.feasible ? '<span class="stop">아직<br>안 돼요</span>'
      : !ids.length ? '<span class="stop">바로<br>달성</span>'
      : shown.map(id => faceArt(id)).join("") + (ids.length > shown.length ? `<span class="more">외 ${ids.length - shown.length}종</span>` : "");
    return `<button data-action="position" data-value="${col.index}" aria-pressed="${col.selected}"
      aria-label="${levelName(col)}레벨, ${col.feasible ? `보스 ${ids.length}종` : "아직 안 돼요"}">${body}
      <b>${col.level}</b><small class="exp">${Number(col.exp) ? Math.floor(expUnits(col.exp) / 1000) + "%" : ""}</small>
      <small>${col.now ? "지금 " : ""}${col.feasible ? ids.length + "종" : "—"}</small></button>`;
  }).join("");
  const now = rows.findIndex(item => item.now);
  const listed = item => item.now || item.selected || item.index === suggested || usualLevel(item.level);
  const options = rows.slice(now).filter(listed).map(item => `<option value="${item.index}" ${item.selected ? "selected" : ""}>${
    optionLevel(item)} · ${item.feasible ? item.bossCount ? `보스 ${item.bossCount}종` : "바로 달성" : "아직 안 돼요"}</option>`).join("");
  const sum = key => picks.reduce((total, item) => total + item[key], 0);
  const choose = pair ? `<div class="choose" role="group" aria-label="잡을 보스 고르기">하드 스우·데미안은 하나만 잡아도 돼요.
    ${PAIR.map(id => `<button data-action="pair" data-value="${id}" aria-pressed="${id === pair.chosen}">${bossNames[split(id)[0]]}</button>`).join("")}</div>` : "";
  const burning = !row.now && row.index === suggested && row.level < LAST_LEVEL && usualLevel(rows[now].level);
  return `<div class="head2"><h2>레벨마다 남은 보스</h2>
      ${typing ? `<label class="other"><input id="position-level" type="text" inputmode="numeric" placeholder="예: 273" aria-label="견줄 레벨">레벨</label>`
        : `<label class="other">다른 레벨<select id="position">${options}<option value="type">직접 입력</option></select></label>`}</div>
    <p class="sub">${burning ? "버닝은 2레벨씩 올라서 그 칸으로 골랐어요. " : ""}눌러서 다른 레벨과 견줘 보세요.</p>
    <div class="cols${columns.some(col => Number(col.exp)) ? " has-exp" : ""}">${cells}</div>${choose}
    ${row.feasible ? `<div class="reward">${picks.length ? `<span>보스 ${picks.length}종 보상</span>
      <span><img src="./art/point.png" alt="">${n(sum("points"))}점</span>
      <span><img src="./art/coin.png" alt="">${n(sum("coins"))}코인</span>` : ""}
      ${picks.length || !row.now ? '<button data-action="apply">다 했으면 체크하기</button>' : ""}</div>` : ""}`;
}

function menu(build, boss, { picks }, completed) {
  const missions = BOSS_MISSIONS.filter(row => row.boss === boss);
  const pick = picks.find(item => split(item.id)[0] === boss);
  const skipped = missions.filter(row => build.bossSkips.includes(row.id));
  return `<div class="pop" role="group" aria-label="${bossNames[boss]} 난이도"><b>${bossNames[boss]}</b>
    ${missions.map(row => {
      const locked = !canEnter(row.id, build.character.level);
      const done = completed.includes(row.id);
      return `<button data-action="boss" data-value="${row.id}" aria-pressed="${done}"
        aria-label="${bossLabel(row.id)}, ${locked ? entryLevel(row.id) + "레벨부터" : `${n(row.points)}점, ${n(row.coins)}코인`}${done ? ", 잡음" : ""}" ${locked ? "disabled" : ""}>${difficultyMark(row.id)}
        ${locked ? `<span class="wide">${entryLevel(row.id)}레벨부터</span>`
          : `<span><img src="./art/point.png" alt="점수 ">${n(row.points)}</span><span><img src="./art/coin.png" alt="코인 ">${n(row.coins)}</span>`}
        <em>${done ? "✓" : ""}</em></button>`;
    }).join("")}
    <p>${missions.length > 1 ? "높은 난이도를 누르면 아래도 같이 체크돼요."
      : "한 번 더 누르면 체크가 풀려요."}</p>
    ${pick ? `<button class="line" data-action="skip" data-value="${pick.id}">${bossLabel(pick.id)} 못 잡아요</button>` : ""}
    ${skipped.map(row => `<button class="line" data-action="skip" data-value="${row.id}">${bossLabel(row.id)} 다시 넣기</button>`).join("")}</div>`;
}

// 보스 그림 아래에 늘 보이는 난이도 단추.
function difficultyButtons(build, missions, next, completed) {
  return missions.map(({ id, difficulty }) => {
    const locked = !canEnter(id, build.character.level);
    const done = completed.includes(id);
    return `<button data-action="boss" data-value="${id}" aria-pressed="${done}"${id === next ? ' class="aim"' : ""}
      aria-label="${bossLabel(id)}${locked ? `, ${entryLevel(id)}레벨부터` : ""}${done ? ", 잡음" : ""}"${locked ? " disabled" : ""}>${shortDifficulties[difficulty]}</button>`;
  }).join("");
}

function bulk(build) {
  const now = clearedUpTo(build);
  const options = BOSS_ORDER.map(id => {
    const open = canEnter(id, build.character.level);
    return `<option value="${id}"${id === now ? " selected" : ""}${open ? "" : " disabled"}>${bossLabel(id)}${open ? "까지" : ` (${entryLevel(id)}레벨부터)`}</option>`;
  }).join("");
  return `<div class="bulk"><label>한 번에 체크<select id="up-to"><option value=""${now ? "" : " selected"} disabled>어디까지 잡았나요?</option>${options}</select></label>
    <button data-action="clear"${build.bossClears.length ? "" : " disabled"}>모두 지우기</button></div>`;
}

export function boardView(build, { score }, path, { open = null, undoText = "" } = {}) {
  const { picks, row } = path;
  const completed = score.boss.completedIds;
  const steps = row.feasible && score.status !== "reached" ? byRank(picks) : [];
  const tiles = BOSS_GROUP_ORDER.map(boss => {
    const missions = BOSS_MISSIONS.filter(item => item.boss === boss);
    const count = missions.filter(item => completed.includes(item.id)).length;
    const step = steps.findIndex(item => split(item.id)[0] === boss);
    const next = steps[step]?.id;
    const skipped = !next && missions.some(item => build.bossSkips.includes(item.id));
    const locked = missions.find(item => !canEnter(item.id, build.character.level));
    const label = [bossNames[boss], count ? `${difficulties[missions[count - 1].difficulty]}까지 잡음` : "",
      next ? `${step + 1}번째로 ${difficulties[split(next)[1]]}` : "", skipped ? "뺀 보스" : ""].filter(Boolean).join(", ");
    return `<div class="tile${next ? " next" : ""}${skipped ? " skipped" : ""}"><button class="who" data-action="open" data-value="${boss}"
      aria-expanded="${open === boss}" aria-label="${label}"><span class="pic">${bossArt(boss)}${checkMark(count, missions.length)}
      ${next ? `<u>${step + 1}</u>` : skipped ? "<u>뺌</u>" : ""}</span><span>${shortNames[boss]}${
      locked ? `<small>${locked === missions[0] ? "" : shortDifficulties[locked.difficulty] + " "}${entryLevel(locked.id)}부터</small>` : ""}</span></button>
      <div class="diffs" role="group" aria-label="${bossNames[boss]} 잡은 난이도">${difficultyButtons(build, missions, next, completed)}</div></div>${
      open === boss ? menu(build, boss, { picks: steps }, completed) : ""}`;
  }).join("");
  return `<div class="head2"><h2>잡은 보스, 다음 보스</h2></div>
    <p class="sub"><b>혼자 잡은 보스만 체크하세요.</b> 연습 모드로 끝까지 잡아도 돼요.${steps.length ? "<br>번호는 다음에 잡을 순서예요." : ""}</p>
    ${bulk(build)}
    ${undoText ? `<p class="undo"><span>${undoText}</span><button data-action="undo">되돌리기</button><button class="back-answer" data-action="tab" data-value="path">결과 보기</button></p>` : ""}
    <div class="board">${tiles}</div>`;
}
