import { expStart, minLevel, maxLevel } from "./lib/build-extra.mjs";
import { canEnterBoss, expUnits } from "./lib/challengers-score.mjs";
import {
  active, addProfile, decodeBuild, encodeBuild, loadStore, newStore, removeActive,
  saveStore, toggle, toggleBoss, validateStore, validName,
} from "./lib/state.mjs";
import { applyPlan, burden, plan, seasonInfo, summary } from "./lib/view-model.mjs";
import { applyQuestion, bossList, clearUpToLadder, coinView, emblemView, goalOptions, quickGoals, results, rewards, routeView, tableRows } from "./lib/render.mjs";
import { currentWeek, importFirstBosses } from "./lib/emblem.mjs";
import { badge, icon } from "./lib/icons.mjs";
import { clearUpTo } from "./lib/boss-order.mjs";
import { drawCard } from "./lib/build-image.mjs";
import { matchGoal, selection } from "./lib/recommend.mjs";
import { recommendView } from "./lib/recommend-view.mjs";

const byId = id => document.getElementById(id);
let store;
let shared = null;
let tab = "build";
let recKey = null;
let undo = null;
// 되돌리기가 어느 동작에서 왔는지. 빌드 적용은 위쪽 알림줄, 보스 한 번에 체크는 그 칸에 보인다.
let undoKind = null;
let dirty = false;
let protectOriginal = false;
let pendingSave, messageTimer, pendingRender = null;
// 하드 스우·데미안 중 고른 쪽. 저장하지 않고 화면에서만 기억한다.
let pairPick = null;
const build = () => shared ?? active(store).build;

function warn(message) {
  byId("warning").hidden = !message;
  byId("warning").textContent = message;
}

function notify(message, ms = 3500) {
  const box = byId("notice");
  clearTimeout(messageTimer);
  if (box.contains(document.activeElement)) document.querySelector('[data-action="copy"]').focus({ preventScroll: true });
  box.textContent = message;
  const clear = () => {
    // 링크 칸을 쓰는 동안에는 알림을 지우지 않는다.
    if (box.contains(document.activeElement)) messageTimer = setTimeout(clear, 1000);
    else box.textContent = "";
  };
  messageTimer = setTimeout(clear, ms);
}

function flush() {
  clearTimeout(pendingSave);
  if (!dirty || protectOriginal) return;
  try {
    saveStore(localStorage, store);
    dirty = false;
    warn("");
  } catch {
    warn("자동 저장을 못 했어요. 백업 내보내기로 진행도를 보관해 주세요.");
  }
}

function scheduleSave() {
  dirty = true;
  clearTimeout(pendingSave);
  pendingSave = setTimeout(flush, 180);
}

function renderEmblem(now) {
  const panel = byId("emblem");
  const focused = panel.contains(document.activeElement) ? document.activeElement.id : null;
  panel.innerHTML = emblemView(build(), now);
  if (focused) byId(focused)?.focus({ preventScroll: true });
}

function renderRecommend(now, info) {
  const panel = byId("recommend");
  const scrollTop = panel.querySelector(".rec-list")?.scrollTop ?? 0;
  panel.innerHTML = recommendView(build(), recKey, now, info);
  const list = panel.querySelector(".rec-list");
  if (!list) return;
  const selected = list.querySelector('[aria-pressed="true"]');
  list.scrollTop = scrollTop;
  if (selected.offsetTop < list.scrollTop) list.scrollTop = selected.offsetTop;
  const bottom = selected.offsetTop + selected.offsetHeight;
  if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}

let lastWeek;
function updateSeason() {
  const now = new Date();
  const week = currentWeek(now);
  if (tab === "emblem" && week !== lastWeek) renderEmblem(now);
  if (tab === "recommend" && week !== lastWeek) renderRecommend(now);
  lastWeek = week;
  byId("season").innerHTML = seasonInfo(now).map(text => `<span>${text}</span>`).join("");
}

function setTheme(pink) {
  document.documentElement.classList.toggle("pink", pink);
  byId("theme").textContent = pink ? "하얀 모드" : "핑크 모드";
}

function filterBosses() {
  const key = byId("search").value.replace(/\s/g, "");
  const groups = [...document.querySelectorAll(".boss-group")];
  for (const group of groups) group.hidden = !group.dataset.name.replace(/\s/g, "").includes(key);
  byId("empty").hidden = groups.some(group => !group.hidden);
}

function renderTable(data, info, center) {
  const box = byId("table-box");
  const scrollTop = box.scrollTop;
  const rows = burden(data);
  byId("quick").innerHTML = quickGoals(data.goal);
  const route = plan(data, rows, pairPick);
  // 스데미 중 고른 보스가 표의 선택한 줄에도 보이게 한다.
  byId("burden").innerHTML = tableRows(rows.map(row => row.selected ? route.row : row));
  byId("route").innerHTML = routeView(data, info, route);
  const selected = box.querySelector(".selected");
  box.scrollTop = center ? selected.offsetTop - box.querySelector("thead").offsetHeight : scrollTop;
}

function render(center = false) {
  const data = build();
  if (pendingRender !== null) {
    cancelAnimationFrame(pendingRender);
    pendingRender = null;
    center ||= data.position === null;
  }
  const focused = document.activeElement;
  const info = summary(data);
  byId("shared").hidden = !shared;
  byId("manage").hidden = !!shared;
  for (const id of ["profile", "import", "export"]) byId(id).disabled = !!shared;
  byId("profile").replaceChildren(...(shared ? [new Option("공유받은 빌드")] :
    store.profiles.map(profile => new Option(profile.name, profile.id, false, profile.id === store.activeProfileId))));
  byId("level").value = data.character.level;
  byId("exp").value = data.character.exp;
  byId("goal").value = data.goal;
  byId("goal-icon").innerHTML = badge(data.goal);
  byId("lower").checked = data.lowerDifficulty === "include";
  byId("requirement").textContent = info.goal.requirement
    ? info.goal.requirement + (info.score.hildeMet ? " 솔격 완료" : " 솔격 필요") : "";
  byId("count").textContent = info.count + "종 체크됨";
  byId("summary").innerHTML = results(info);
  byId("undo").hidden = !undo || undoKind !== "apply";
  for (const panel of document.querySelectorAll(".panel")) panel.hidden = panel.id !== tab;
  for (const button of document.querySelectorAll("nav button")) {
    button.setAttribute("aria-pressed", String(button.dataset.value === tab));
  }
  if (tab === "build") renderTable(data, info, center);
  if (tab === "boss") {
    byId("boss-list").innerHTML = bossList(data, info);
    byId("up-to").innerHTML = clearUpToLadder(data, !!undo && undoKind === "up-to");
    filterBosses();
  }
  if (tab === "tiers") byId("tiers").innerHTML = rewards(info);
  if (tab === "emblem") renderEmblem(new Date());
  if (tab === "coins") byId("coins").innerHTML = coinView(data, info);
  if (tab === "recommend") renderRecommend(new Date(), info);
  if (focused instanceof HTMLSelectElement && !focused.isConnected) {
    byId(focused.id)?.focus({ preventScroll: true });
  }
}

function setBuild(next, previous = null, kind = "apply") {
  undo = previous;
  undoKind = previous ? kind : null;
  if (shared) shared = next;
  else {
    active(store).build = next;
    scheduleSave();
  }
}

function change(next, center = false, previous = null, kind = "apply") {
  setBuild(next, previous, kind);
  render(center);
}

function changeEmblem(key, value) {
  const data = build();
  change({ ...data, emblem: { ...data.emblem, [key]: value } });
}

// 입력칸의 change는 다음 버튼의 mousedown과 click 사이에 온다.
// 누른 요소나 열린 목록은 클릭이 처리되거나 취소될 때까지 유지한다.
function renderAfterEdit() {
  // 직접 부를 때 앞서 걸어 둔 예약이 남지 않게 먼저 지운다.
  if (pendingRender !== null) cancelAnimationFrame(pendingRender);
  pendingRender = null;
  let busy = false;
  try { busy = !!document.querySelector(".panel :is([data-action], label, input, select):is(:active, :open)"); }
  catch { busy = false; }
  if (busy) {
    pendingRender = requestAnimationFrame(renderAfterEdit);
  } else {
    pendingRender = null;
    render(true);
  }
}

function setCharacter(level, exp) {
  const data = build();
  if (!Number.isInteger(level) || level < minLevel || level > maxLevel || expUnits(exp) === null) {
    notify(`레벨은 ${minLevel}~${maxLevel}, 경험치는 0% 이상 100% 미만으로 넣어 주세요.`);
    byId("level").value = data.character.level;
    byId("exp").value = data.character.exp;
    return;
  }
  const bossClears = data.bossClears.filter(id => canEnterBoss(id, level));
  if (bossClears.length !== data.bossClears.length && !confirm("입장 레벨이 모자란 힐데 체크를 풀까요?")) {
    byId("level").value = data.character.level;
    return;
  }
  setBuild({ ...data, character: { level, exp }, bossClears, position: null });
  renderAfterEdit();
}

function resetView(save = false) {
  tab = "build";
  recKey = null;
  undo = null;
  pairPick = null;
  byId("search").value = "";
  if (save) scheduleSave();
  render(true);
}

function openHash() {
  shared = null;
  if (location.hash) {
    try { shared = decodeBuild(location.hash); }
    catch { notify("공유 링크를 읽을 수 없어요."); }
  }
  resetView();
}

function closeHash(save) {
  history.replaceState(null, "", location.pathname + location.search);
  shared = null;
  resetView(save);
}

function profileAction(action) {
  if (action === "delete") {
    const message = store.profiles.length === 1 ? "마지막 캐릭터의 진행도를 초기화할까요?" : "이 캐릭터를 삭제할까요?";
    if (!confirm(message)) return;
    store = removeActive(store);
  } else {
    const name = prompt("캐릭터 이름을 적어 주세요.", action === "rename" ? active(store).name : "")?.trim();
    if (name === undefined) return;
    if (!validName(name)) return notify("이름은 1~24자로 적어 주세요.");
    if (action === "rename") active(store).name = name;
    else addProfile(store, name, shared ?? undefined);
    if (action === "keep") return closeHash(true);
  }
  resetView(true);
}

function download(blob, name) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

async function importBackup(file) {
  byId("file").value = "";
  if (!file || shared) return;
  let backup;
  try { backup = validateStore(JSON.parse(await file.text())); }
  catch { return notify("시즌5 백업 파일을 읽을 수 없어요."); }
  if (shared || !confirm(`지금 캐릭터 목록을 백업한 캐릭터 ${backup.profiles.length}개로 바꿀까요?`)) return;
  try { saveStore(localStorage, backup); }
  catch { return notify("백업을 저장할 수 없어 기존 진행도를 유지했어요."); }
  store = backup;
  dirty = protectOriginal = false;
  warn("");
  resetView();
  notify("백업을 불러왔어요.");
}

document.addEventListener("change", event => {
  const el = event.target;
  const data = build();
  if (el.dataset.emblem) {
    const key = el.dataset.emblem;
    return changeEmblem(key, toggle(data.emblem[key], el.value));
  }
  if (el.dataset.mission) {
    change({ ...data, seasonDone: toggle(data.seasonDone, el.dataset.mission) });
    document.querySelector(`[data-mission="${el.dataset.mission}"]`).focus({ preventScroll: true });
    return;
  }
  switch (el.id) {
    case "emblem-week": return changeEmblem("week", el.value ? Number(el.value) : null);
    case "emblem-hunt": return changeEmblem("hunt", Number(el.value));
    case "emblem-top-up": return changeEmblem("topUp", el.checked);
    case "level": case "exp":
      return setCharacter(Number(byId("level").value), byId("exp").value.trim());
    case "profile":
      if (shared) return;
      store.activeProfileId = Number(el.value);
      return resetView(true);
    case "goal": return change({ ...data, goal: el.value });
    case "lower": return change({ ...data, lowerDifficulty: el.checked ? "include" : "highestOnly" });
    case "cap": return change({ ...data, difficultyCap: el.value || null });
    case "weeklyDone": case "passUsed":
      return change({ ...data, weeks: { ...data.weeks, [el.id]: Number(el.value) } });
    case "file": return importBackup(el.files[0]);
  }
});

document.addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, value } = button.dataset;
  const data = build();
  switch (action) {
    case "theme": {
      const pink = !document.documentElement.classList.contains("pink");
      setTheme(pink);
      try { localStorage.setItem("kiraki-challengers-theme", pink ? "kiraki" : "clean"); }
      catch { notify("이번에만 색상을 바꿨어요."); }
      break;
    }
    case "new": case "rename": case "delete": case "keep": return profileAction(action);
    case "close": return closeHash(false);
    case "minus": case "plus":
      return setCharacter(data.character.level + (action === "plus" ? 1 : -1), data.character.exp);
    case "tab":
      tab = value;
      render(true);
      if (button.classList.contains("edit")) byId("search").focus();
      break;
    case "goal": change({ ...data, goal: value }); break;
    case "rec-tier": case "rec-pick":
      recKey = action === "rec-tier" ? selection(value).plan.key : value;
      renderRecommend(new Date());
      break;
    case "rec-goal": change(matchGoal(data, selection(data.goal, value).plan)); break;
    case "position":
      change({ ...data, position: Number(value) });
      if (matchMedia("(max-width: 900px)").matches) byId("route").scrollIntoView({ block: "start" });
      break;
    case "order": change({ ...data, order: value }); break;
    case "skip": change({ ...data, bossSkips: toggle(data.bossSkips, value) }); break;
    case "pair": pairPick = value; render(); break;
    case "import-first": return changeEmblem("first", importFirstBosses(data.bossClears));
    case "emblem-row": {
      const key = button.dataset.key;
      const ids = value.split(",");
      const now = data.emblem[key];
      const all = ids.every(id => now.includes(id));
      return changeEmblem(key, all ? now.filter(id => !ids.includes(id)) : [...now, ...ids.filter(id => !now.includes(id))]);
    }
    case "boss":
      // 레벨을 내리는 동안 누른 힐데는 새 레벨로 입장할 수 있어야 한다.
      if (canEnterBoss(value, data.character.level)) change(toggleBoss(data, value));
      break;
    case "clear":
      if (confirm("잡은 보스 체크를 모두 지울까요?")) change({ ...data, bossClears: [] });
      break;
    case "apply": {
      // 방금 입력한 레벨로 계산한 목록을 보여 주기 전에 적용하지 않는다.
      if (pendingRender !== null) {
        render(true);
        return notify("레벨과 경험치에 맞춰 바뀐 빌드를 확인해 주세요.");
      }
      const route = plan(data, undefined, pairPick);
      const next = applyPlan(data, route);
      const removing = data.bossClears.some(id => !next.bossClears.includes(id));
      if (route.row.feasible && confirm(applyQuestion(route, removing, data.character))) {
        change(next, true, data);
        byId("undo").scrollIntoView({ block: "nearest" });
      }
      break;
    }
    case "undo": if (undo) change(undo, true); break;
    case "up-to": {
      // 방금 바꾼 레벨로 버튼을 다시 그리기 전에는 체크하지 않는다.
      if (pendingRender !== null) {
        render();
        notify("바뀐 레벨에 맞춰 다시 그렸으니 한 번 더 눌러 주세요.");
        break;
      }
      const { build: next, added } = clearUpTo(data, value);
      if (!added.length) notify("이미 모두 체크돼 있어요.");
      else {
        change(next, false, data, "up-to");
        notify(`보스 ${added.length}종을 더 체크했어요.`);
      }
      break;
    }
    case "copy": {
      const link = new URL(location.href);
      link.hash = encodeBuild(data);
      try {
        await navigator.clipboard.writeText(link.href);
        notify("빌드 링크를 복사했어요.");
      } catch {
        try { if (prompt("이 링크를 복사해 주세요.", link.href) === null) throw new Error("blocked"); }
        catch {
          notify("아래 링크를 직접 복사해 주세요.", 20000);
          const input = document.createElement("input");
          input.readOnly = true;
          input.value = link.href;
          input.setAttribute("aria-label", "내 빌드 링크");
          // 이미 선택된 주소를 클릭하면 기본 동작이 끝난 뒤 선택이 풀린다.
          input.addEventListener("click", () => requestAnimationFrame(() => {
            if (document.activeElement === input) input.select();
          }));
          byId("notice").append(input);
          input.focus({ preventScroll: true });
          input.select();
        }
      }
      break;
    }
    case "image": {
      const canvas = document.createElement("canvas");
      drawCard(canvas, data, summary(data), plan(data, undefined, pairPick));
      canvas.toBlob(blob => blob ? download(blob, "챌린저스-빌드.png") : notify("이미지를 저장할 수 없어요."), "image/png");
      break;
    }
    case "export":
      download(new Blob([JSON.stringify(store, null, 2)], { type: "application/json" }), "챌린저스-시즌5.json");
      break;
    case "import": byId("file").click(); break;
  }
  if (event.detail === 0 && !button.isConnected && value) {
    const replacement = document.querySelector(`[data-action="${action}"][data-value="${value}"]`);
    (replacement?.querySelector("button") ?? replacement)?.focus({ preventScroll: true });
  }
});

try { store = loadStore(localStorage); }
catch {
  protectOriginal = true;
  store = newStore();
  warn("저장한 진행도를 읽지 못해 자동 저장을 멈췄어요. 새 진행도는 백업으로 보관해 주세요.");
}
try { setTheme(localStorage.getItem("kiraki-challengers-theme") === "kiraki"); }
catch { setTheme(false); }

byId("goal").innerHTML = goalOptions;
const navPaths = {
  route: "M3 13a1.5 1.5 0 1 0 0-.01M13 3a1.5 1.5 0 1 0 0-.01M4.5 13H10a2.5 2.5 0 0 0 0-5H6a2.5 2.5 0 0 1 0-5h5.5",
  star: "M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z",
};
for (const button of document.querySelectorAll("nav [data-item], nav [data-boss], nav [data-svg]")) {
  const { item, boss: face, svg } = button.dataset;
  const mark = item ? badge(item) : face ? icon(face)
    : `<svg class="nav-svg" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${navPaths[svg]}"/></svg>`;
  button.insertAdjacentHTML("afterbegin", mark);
}
byId("exp-hint").textContent = expStart + "레벨부터 경험치도 점수에 들어가요.";
byId("planner").textContent = expStart + "까지 며칠 ↗";
byId("search").addEventListener("input", filterBosses);
for (const id of ["level", "exp"]) byId(id).addEventListener("keydown", event => {
  if (event.key === "Enter") event.target.blur();
});
window.addEventListener("hashchange", openHash);
window.addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => document.hidden ? flush() : updateSeason());
updateSeason();
setInterval(updateSeason, 30000);
openHash();
