import { bossLabel } from "./build-extra.mjs";
import { badge, icon } from "./icons.mjs";
import { compareBuild, groups, selection } from "./recommend.mjs";
import { number } from "./view-model.mjs";

const tagPaths = {
  무과금: "M2 8a6 6 0 1 0 12 0a6 6 0 1 0-12 0M4 4l8 8",
  패스: "M1.5 4h13v2a2 2 0 0 0 0 4v2h-13v-2a2 2 0 0 0 0-4zM9 6v1m0 2v1",
  저자본: "M2 5a6 2.5 0 1 0 12 0a6 2.5 0 1 0-12 0v6a6 2.5 0 0 0 12 0V5M2 8a6 2.5 0 0 0 12 0",
  초보: "M8 14v-4Q2 10 2 5q6 0 6 5Q8 2 14 2q0 7-6 7",
  MVP: "M3 11 1.5 4 5 7l3-5 3 5 3.5-3L13 11zM4 14h8",
};

function tagIcon(tag) {
  return `<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none"
    stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="${tagPaths[tag]}"/></svg>`;
}

function card(plan, selected) {
  const first = plan.weeks.find(w => w.week === 1);
  const firstLevel = first?.level == null ? "—" : "Lv." + first.level;
  let detail;
  if (plan.weeks.length === 1) detail = `1주차 목표 · ${firstLevel}`;
  else if (plan.weeks.length) detail = `${plan.weeks.at(-1).week}주 계획 · 1주차 ${firstLevel}`;
  else detail = `목표 묶음 · 보스 ${plan.goal.bosses.length}종 · ${plan.goal.level == null ? "레벨 —" : "Lv." + plan.goal.level}`;
  const tags = plan.tags.map(tag =>
    `<span class="tag${tag === "무과금" ? " free" : ""}">${tagIcon(tag)}${tag}</span>`).join(" ");
  return `<button class="rec-card" data-action="rec-pick" data-value="${plan.key}" aria-pressed="${selected}">
    <b>${plan.name}</b>
    <small>${detail} ${tags}</small>
  </button>`;
}

function levelGap(delta) {
  if (delta === null) return "—";
  if (delta === 0) return "같아요";
  return Math.abs(delta) + "레벨 " + (delta > 0 ? "앞서요" : "뒤처져요");
}

function targetRow(row, week, myLevel) {
  const isGoal = row.week == null;
  const due = isGoal || row.week <= week;
  const bosses = row.bosses.map(({ id, done }) =>
    `<span class="rec-boss${done ? " cleared" : ""}">${icon(id)}${done ? "✓ " : ""}${bossLabel(id)}</span>`);
  const left = row.bosses.filter(b => !b.done).length;
  let status = "—";
  if (due && bosses.length) status = left ? left + "종 남음" : "모두 잡음";
  else if (row.level != null && myLevel >= row.level) status = "레벨 달성";
  const exp = row.level == null || row.expPct == null ? "" : `<small>${row.expPct}%</small>`;
  return `<tr${row.week === week ? ' class="now" aria-current="true"' : ""}>
    <td><b>${isGoal ? "목표 묶음" : row.week + "주차"}</b></td><td>${row.level ?? "—"}${exp}</td>
    <td>${bosses.join(" ") || "—"}</td><td class="${due && left ? "loss" : ""}">${status}</td>
  </tr>`;
}

export function recommendView(build, key, now, info) {
  if (!groups.length) return '<p class="card">아직 추천 빌드가 없어요.</p>';
  const { group, plan } = selection(build.goal, key);
  const { week, level, levelWeek, delta, bossCount, remaining, rows, goal } = compareBuild(build, plan, now, info);
  const weekly = rows.length > 0;
  const myLevel = build.character.level;
  const chips = groups.map(g =>
    `<button data-action="rec-tier" data-value="${g.id}" aria-pressed="${g === group}">${badge(g.id)}${g.name}</button>`);
  const levelTitle = !weekly ? "목표 레벨" : levelWeek && levelWeek < week ? levelWeek + "주차 레벨" : "레벨";
  const bossStatus = bossCount ? remaining.length + "종 남았어요"
    : rows.some(r => r.bosses.length) ? "—" : "영상에 보스 목표가 없어요";
  const names = weekly ? remaining : remaining.slice(0, 3);
  const faces = names.length ? `<span class="faces" aria-hidden="true">${names.slice(0, 3).map(icon).join("")}</span>` : "";
  const extra = remaining.length - names.length;
  const targets = goal ? [...rows, goal] : rows;
  const list = (heading, plans) => plans.length
    ? `<h3>${heading}</h3>${plans.map(p => card(p, p === plan)).join("")}` : "";
  return `<div class="actions rec-chips" aria-label="추천 빌드 티어">${chips.join("")}</div>
    <div class="hero rec-summary" aria-live="polite">
      <div class="card">${levelTitle}<b class="${delta == null ? "" : delta < 0 ? "loss" : "gain"}">${levelGap(delta)}</b>
        ${weekly ? "빌드" : "목표"} ${level ?? "—"} · 나 ${myLevel}</div>
      <div class="card rec-remaining"><span>${weekly ? week + "주차까지 보스" : "목표까지 보스"}</span>${faces}<b class="${remaining.length ? "loss" : bossCount ? "gain" : ""}">${bossStatus}</b>
        ${names.map(bossLabel).join(" · ")}${extra ? " 외 " + extra + "종" : ""}</div>
      <div class="card target">${badge(group.id)}목표 티어<b>${group.name}</b>${number(group.points)}점${weekly ? " · " + rows.at(-1).week + "주차" : ""}</div>
    </div>
    <div class="columns rec-grid">
      <div class="card">
        <h2>${group.name} 빌드 ${group.builds.length}개</h2>
        <p class="hint">빌드를 고르면 목표와 내 진행도를 비교할 수 있어요.</p>
        <div class="rec-list">
          ${list("주차 목표", group.builds.filter(p => p.weeks.length))}
          ${list("목표 묶음", group.builds.filter(p => !p.weeks.length))}
        </div>
      </div>
      <div class="card">
        <h2>${plan.name} · 내 진행 비교${weekly ? " · 지금 " + week + "주차" : ""}</h2>
        <p class="hint">내가 잡은 보스에는 ✓가 붙어요.</p>
        <table aria-label="빌드 목표와 내 진행">
          <thead><tr><th>${goal ? "구분" : "주차"}</th><th>빌드 레벨</th><th>빌드가 잡는 보스</th><th>나</th></tr></thead>
          <tbody>${targets.map(row => targetRow(row, week, myLevel)).join("")}</tbody>
        </table>
        <button class="primary" data-action="rec-goal" data-value="${plan.key}"${build.goal === group.id ? " disabled" : ""}>이 빌드 목표 티어로 맞추기</button>
      </div>
    </div>`;
}
