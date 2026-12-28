import { BOSS_MISSIONS, SEASON_MISSIONS, WEEKLY, WEEKLY_GROWTH } from "./challengers-s5-data.mjs";
import { bossLabel, buffLabels } from "./build-extra.mjs";
import { currentWeekText, emblemResult, FIRST_BOSSES, HUNT, TARGET, WEEKLY_BOSSES } from "./emblem.mjs";
import { badge, icon } from "./icons.mjs";
import { ladder, levelText, number as n } from "./view-model.mjs";
import { bossRank } from "./boss-order.mjs";

const bossCell = id => `<span class="boss-name">${icon(id)}${bossLabel(id)}</span>`;
const options = (rows, id) => rows.map(row =>
  `<option value="${row.id}" ${id === row.id ? "selected" : ""}>${row.name} · ${n(row.points)}점</option>`).join("");
const caps = BOSS_MISSIONS.toSorted((a, b) => bossRank(a.id) - bossRank(b.id))
  .map(row => ({ ...row, name: bossLabel(row.id) }));

export const capOptions = cap => `<option value="">제한 없음</option>${options(caps, cap)}`;

export function applyQuestion({ character, picks }, removing, current = null) {
  const note = removing ? "입장할 수 없는 보스 체크를 풀고 " : "";
  const bosses = `보스 ${picks.length}종을 더 체크할까요?`;
  if (current && current.level === character.level && current.exp === character.exp) return note + bosses;
  return `${note}${levelText(character)}에 ${picks.length ? "맞추고 " + bosses : "맞출까요?"}`;
}

function deltaText(key, value) {
  const unit = ["attack", "stat", "hp"].includes(key) ? "" : "%";
  return `<div class="${value > 0 ? "gain" : value < 0 ? "loss" : ""}"><dt>${buffLabels[key]}</dt>
    <dd>${value ? (value > 0 ? "+" : "") + n(value) + unit : "—"}</dd></div>`;
}

export function rewards(info) {
  return `<p class="hint">${info.current.name}에서 달라지는 버프예요. 넘친 아티팩트 명예는 사라지니 상한 앞에서는 티어부터 올리세요.</p>
    <div class="ladder">${ladder(info).map(tier => `<article class="${tier.now ? "current" : ""} ${tier.target ? "target" : ""}">
      <h3>${badge(tier.id)}${tier.name}</h3><small>${n(tier.points)}점 ${tier.now ? "· 지금" : ""} ${tier.target ? "· 목표" : ""}</small>
      ${tier.requirement ? `<small>${tier.requirement} 솔격</small>` : ""}
      <span class="tag">아티팩트 최대 ${tier.cap}레벨</span>
      <dl>${Object.entries(tier.delta).map(([key, value]) => deltaText(key, value)).join("")}</dl>
    </article>`).join("")}</div>`;
}

function weeklySelect(id, label, count, max) {
  return `<label>${label}<select id="${id}">${Array.from({ length: max + 1 }, (_, i) =>
    `<option ${i === count ? "selected" : ""}>${i}</option>`).join("")}</select></label>`;
}
export function coinView(build, { coins }) {
  const { weeklyDone, passUsed } = build.weeks;
  const categories = [...new Set(SEASON_MISSIONS.map(row => row.category))];
  return `<div class="card">
    <h2>${badge("coin")}지금까지 모은 코인</h2>
    <div class="breakdown">${[["레벨", coins.level], ["보스", coins.boss], ["주간 성장", coins.weekly], ["시즌", coins.season]]
      .map(([key, value]) => `<div>${key}<b>${n(value)}개</b></div>`).join("")}</div>
    <h3>주간 성장 미션 · 주마다 ${n(WEEKLY.coins)}개</h3>
    <p class="hint">${WEEKLY_GROWTH.choices.map(row => row.name + " " + n(row.count) + row.unit).join(", ")} 중 하나를 마치면 돼요.</p>
    <div class="actions">
      ${weeklySelect("weeklyDone", `직접 완료한 주 (총 ${WEEKLY.maxWeeks}주)`, weeklyDone, WEEKLY.maxWeeks - passUsed)}
      ${weeklySelect("passUsed", "패스 사용 수", passUsed, Math.min(WEEKLY.maxPasses, WEEKLY.maxWeeks - weeklyDone))}
    </div></div>
    <div class="card"><h2>시즌 미션 · ${build.seasonDone.length} / ${SEASON_MISSIONS.length}</h2>
    <div class="missions">${categories.map(category => `<div><h3>${category}</h3>
      ${SEASON_MISSIONS.filter(row => row.category === category).map(({ id, mission, coins }) =>
        `<label><input type="checkbox" data-mission="${id}" ${build.seasonDone.includes(id) ? "checked" : ""}>
        <span>${mission.replaceAll("· ", "<br>· ")}</span><b>+${n(coins)}</b></label>`).join("")}</div>`).join("")}</div></div>`;
}

function emblemChecks(key, rows, checked, completed = checked) {
  const chip = ({ id }) => {
    const done = completed.includes(id);
    const auto = done && !checked.includes(id);
    const name = bossLabel(id).replace("가디언 엔젤 슬라임", "가엔슬");
    return `<label><input type="checkbox" id="emblem-${key}-${id}" data-emblem="${key}" value="${id}"
      ${done ? "checked" : ""} ${auto ? "disabled" : ""}>
      <span>${icon(id)}${name}${auto ? ' <span class="tag">자동</span>' : ""}</span></label>`;
  };
  const rowButton = (amount, ids) => {
    const open = ids.filter(id => !(completed.includes(id) && !checked.includes(id)));
    if (open.length < 2) return "";
    const all = open.every(id => checked.includes(id));
    return `<button class="row-all" id="emblem-${key}-all-${amount}" data-action="emblem-row" data-key="${key}" data-value="${open.join(",")}"
      aria-label="${key === "weekly" ? "매주" : "최초"} +${amount} 줄 ${all ? "모두 해제" : "전부 체크"}">${all ? "모두 해제" : "전부 체크"}</button>`;
  };
  return [...new Set(rows.map(row => row.amount))].map(amount => {
    const group = rows.filter(row => row.amount === amount);
    return `<div class="emblem-group" role="group" aria-labelledby="${key}-${amount}">
      <b id="${key}-${amount}">+${amount}</b>
      <div class="emblem-checks">${group.map(chip).join("")}${rowButton(amount, group.map(row => row.id))}</div>
    </div>`;
  }).join("");
}

function nextStageText(row) {
  if (!row) return "도전자의 장비를 10단계까지 성장시킬 수 있어요.";
  const needs = [];
  if (row.missing) needs.push(`문장 ${n(row.missing)}개`);
  if (row.levels) needs.push(`레벨 +${row.levels} (Lv.${row.level})`);
  if (row.missingBoss) needs.push(bossLabel(row.missingBoss) + " 솔격");
  return `${row.stage}단계까지 ${needs.join(" · ")} 필요`;
}

export function emblemView({ emblem, character }, now) {
  const { selected, forecast, stages, firstIds, next, possible, targetWeek } =
    emblemResult(emblem, character.level, now);
  const { week, hunt, weekly, first, total, stage, bought, mp } = selected;
  const option = (value, label, active) =>
    `<option value="${value}" ${active ? "selected" : ""}>${label}</option>`;
  const huntOptions = Array.from({ length: HUNT.max / HUNT.unit + 1 }, (_, i) => i * HUNT.unit);
  return `<div class="hero emblem-result" aria-live="polite">
    <div class="card"><span>문장으로 닿는 단계</span><b>${stage}단계</b>
      <small>레벨과 보스 조건은 제외했어요.</small></div>
    <div class="card target"><span>지금 할 수 있는 단계</span><b>${possible ? possible + "단계" : "없음"}</b>
      <small>${nextStageText(next)}</small></div>
    <div class="card">${badge("crest")}<span>${week}주차까지 모은 문장</span><b>${n(total)}개</b>
      <small>사냥 ${n(hunt)}개 · 주간 ${n(weekly)}개 · 최초 ${n(first)}개</small></div>
  </div>
  <div class="card">
    <h2>${badge("crest")}도전의 문장 · 아이템 버닝 PLUS</h2>
    <div class="emblem-settings">
      <label>주차<select id="emblem-week">
        ${option("", `자동(${currentWeekText(now)})`, emblem.week === null)}
        ${forecast.map(row => option(row.week, row.week + "주차", row.week === emblem.week)).join("")}
      </select></label>
      <label>주당 사냥 문장<select id="emblem-hunt">
        ${huntOptions.map(count => option(count, count + "개", count === emblem.hunt)).join("")}
      </select></label>
      <label class="emblem-mp"><input type="checkbox" id="emblem-top-up" ${emblem.topUp ? "checked" : ""}>
        <span>지난주 못 채운 사냥 문장을 메이플포인트로 채움</span></label>
    </div>
    <p class="hint">레벨 범위 몬스터 ${n(HUNT.monsters)}마리마다 ${HUNT.unit}개씩 주 ${HUNT.max}개까지 모을 수 있어요.</p>
    ${emblem.topUp ? `<small>${week}주차에 지난주까지 못 채운 ${n(bought)}개 구매 · ${n(mp)} MP (${HUNT.unit}개당 ${n(HUNT.price)} MP, 총 ${n(TARGET)}개까지)</small>` : ""}
    <h3>매주 잡는 보스</h3>
    ${emblemChecks("weekly", WEEKLY_BOSSES, emblem.weekly)}
    <div class="actions emblem-import">
      <h3>최초 1회 솔격 · ${firstIds.length} / ${FIRST_BOSSES.length}</h3>
      <button id="import-first" data-action="import-first">보스 체크에서 가져오기</button>
    </div>
    <p class="hint">가져온 뒤 혼자 잡은 보스만 남겨 주세요.</p>
    ${emblemChecks("first", FIRST_BOSSES, emblem.first, firstIds)}
    <small>더 높은 난이도를 혼자 깨면 낮은 난이도 문장도 받고, 연습 모드도 전체 페이즈를 깨면 인정돼요.</small>
  </div>
  <div class="columns">
    <div class="card">
      <h2>도전자의 장비 · 지금 Lv.${character.level}</h2>
      <p class="hint">보스는 미리 잡아도 되지만 장비는 1단계부터 차례로 성장해요.</p>
      <table class="emblem-stages" aria-label="도전자의 장비 성장 조건">
        <thead><tr><th>단계</th><th>레벨</th><th>보스</th><th>필요 문장</th><th>성장 내용</th><th>상태</th></tr></thead>
        <tbody>${stages.map(row => `<tr${row.stage === possible ? ' class="now" aria-current="step"' : ""}>
          <td>${row.stage}단계</td><td>Lv.${row.level}</td><td>${bossCell(row.id)}</td>
          <td>${row.required ? n(row.required) + "개" : "—"}</td>
          <td>${row.growth.replace(/(\S+)\( (\S+)/, '<span class="growth-term">$1($2</span>')}</td>
          <td class="${row.status === "가능" ? "gain" : "reason"}">${row.status}</td>
        </tr>`).join("")}</tbody>
      </table>
    </div>
    <div class="card">
      <h2>주차별 예상 문장</h2>
      <p class="hint">${targetWeek ? `${targetWeek}주차에 처음으로 ${n(TARGET)}개를 모을 수 있어요.`
        : `${WEEKLY.maxWeeks}주차까지 모아도 ${n(TARGET)}개에 닿지 않아요.`}</p>
      ${emblem.topUp ? '<p class="hint">각 주차에 지난주까지 못 채운 사냥 문장을 산 경우예요.</p>' : ""}
      <table class="emblem-weeks" aria-label="주차별 도전의 문장 예측">
        <thead><tr><th>주차</th><th>누적 문장</th><th>문장으로 닿는 단계</th></tr></thead>
        <tbody>${forecast.map(row => `<tr${row === selected ? ' class="now" aria-current="true"' : ""}>
          <td>${row.week}주차</td><td>${n(row.total)}개</td><td>${row.stage}단계</td>
        </tr>`).join("")}</tbody>
      </table>
    </div>
  </div>`;
}
