import { expStart, minLevel, maxLevel } from "./lib/build-extra.mjs";
import { expUnits } from "./lib/challengers-score.mjs";
import { canEnter, entryLevel } from "./lib/boss-entry.mjs";
import {
  active, addProfile, adoptStore, decodeBuild, encodeBuild, loadStore, newStore, releaseLocked, removeActive,
  saveStore, storageKey, toggle, validateStore, validName,
} from "./lib/state.mjs";
import { applyPlan, number, seasonInfo, summary } from "./lib/view-model.mjs";
import { applyQuestion, capOptions, coinView, emblemView, rewards } from "./lib/render.mjs";
import { clearsAt, nextLevel, pathOf, setBossClear, toggleSkip, usualLevels } from "./lib/path.mjs";
import { boardView, columnsView, headline, tierBand } from "./lib/path-view.mjs";
import { currentWeekText, importFirstBosses } from "./lib/emblem.mjs";
import {
  emptyShop, fillFirst, forecast, loadCoinChoice, maxCount, readCoinAmount, readCount,
  saveCoinChoice, setCount, shopFunds,
} from "./lib/coin-shop.mjs";
import { earnSummary, seasonText, shopSummary, shopView, syncCoinChoices } from "./lib/shop-view.mjs";
import { bossLabel, tiers } from "./lib/build-extra.mjs";
import { checkUpTo, clearUpTo } from "./lib/boss-order.mjs";
import { drawCard } from "./lib/build-image.mjs";
import { followGoal } from "./lib/next-goal.mjs";
import { matchGoal, selection } from "./lib/recommend.mjs";
import { recommendView } from "./lib/recommend-view.mjs";

const byId = id => document.getElementById(id);
let store;
let shared = null;
let tab = "path";
let recKey = null;
let undo = null;
let undoText = "";
// 보스 판에서 점수를 펼친 보스.
let openBoss = null;
// 목록에 없는 레벨을 직접 적는 칸: "level"은 지금 레벨, "position"은 견줄 레벨.
let typing = null;
// 다른 탭의 저장값으로 다시 그리는 중인가. 그때 사라지는 입력칸은 다 적은 것으로 치지 않는다.
let restoring = false;
// 저장할 것이 있는가, 그중 이 탭에서 고친 캐릭터는 누구인가.
let dirty = false;
const edited = new Set();
let protectOriginal = false;
let splitProfile = false;
let editedInput = null;
// 이 탭이 마지막으로 읽거나 쓴 저장값. 지금 저장값과 다르면 다른 탭이 고친 것이다.
let seen = null;
// 저장 직전에 읽은 값과 이 탭에서 고친 캐릭터. 다른 탭의 저장 알림이 뒤늦게 올 수 있다.
let lastWrite = null;
// 못 들어가는 보스 체크를 풀어서 보여 주는 빌드 → 저장돼 있던 원래 빌드.
const originals = new WeakMap();
let pendingSave, messageTimer, pendingRender = null;
let notifiedGoal = null;
// 하드 스우·데미안 중 고른 쪽. 저장하지 않고 화면에서만 기억한다.
let pairPick = null;
// 코인 탭에서 보는 쪽.
let coinPage = "shop";
let coinChoice = loadCoinChoice();
let coinForecast;
const build = () => shared ?? active(store).build;

function warn(message) {
  byId("warning").hidden = !message;
  byId("warning").textContent = message;
}

function notify(message, ms = 3500) {
  notifiedGoal = null;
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

function protect() {
  protectOriginal = true;
  warn("저장한 진행도를 읽지 못해 자동 저장을 멈췄어요. 새 진행도는 백업으로 보관해 주세요.");
}

const lockedNames = ids => ids.map(id => `${bossLabel(id)}(${entryLevel(id)}레벨부터)`).join(", ");

// 못 들어가는 보스 체크만 풀고 알린다. 그 캐릭터를 고치기 전까지 저장된 원본은 그대로 둔다.
function openStore(loaded) {
  const released = [];
  for (const profile of loaded.profiles) {
    const { build, locked } = releaseLocked(profile.build);
    if (!locked.length) continue;
    originals.set(build, profile.build);
    profile.build = build;
    released.push(profile.name + " " + lockedNames(locked));
  }
  if (released.length) warn("입장 레벨이 모자란 보스 체크를 풀었어요: " + released.join(" / "));
  return loaded;
}

const stored = () => ({ ...store, profiles: store.profiles.map(profile =>
  ({ ...profile, build: originals.get(profile.build) ?? profile.build })) });

function syncAfterTyping() {
  // change와 focusout이 끝나면, 버린 입력에도 상대 탭의 최신 값을 보여 준다.
  // 확정한 입력은 flush에서 편집을 시작했던 원본과 비교한다.
  setTimeout(() => { if (!dirty) pull(); }, 0);
}

// 다른 탭이 저장한 진행도가 있으면 먼저 읽어 온다. 옛 값으로 덮어쓰지 않게 저장하기 전에도 부른다.
function pull(event) {
  if (protectOriginal) return;
  const before = active(store);
  let text;
  try { text = localStorage.getItem(storageKey); } catch {
    if (dirty) warn("기존 진행도를 읽을 수 없으니 백업을 내보내 주세요.");
    return false;
  }
  // 두 탭이 같은 원본에서 시작해 이 탭이 먼저 쓴 값을 읽지 못한 채 덮을 수도 있다.
  // 이때는 저장소에 남은 내 값과 storage 알림에만 남은 상대 값을 함께 보존한다.
  const late = lastWrite && event?.key === storageKey && text === seen &&
    event.oldValue === lastWrite.before && event.newValue !== null && event.newValue !== seen;
  if (!late && (text === null || text === seen)) return;
  // 입력 도중 원본을 바꾸면 두 탭에서 같은 칸을 고친 사실을 놓치게 된다.
  if (!late && !dirty && !shared && editedInput?.isConnected &&
      editedInput === document.activeElement && editedInput.id !== "coin-amount") {
    editedInput.addEventListener("focusout", syncAfterTyping, { once: true });
    return;
  }
  try {
    const previous = late ? lastWrite.before : seen;
    const base = previous === null ? newStore() : validateStore(JSON.parse(previous));
    const remote = openStore(validateStore(JSON.parse(late ? event.newValue : text)));
    if (late) for (const id of lastWrite.ids) edited.add(id);
    const previousIds = new Set(edited);
    store = adoptStore(store, remote, edited, base);
    if ([...edited].some(id => !previousIds.has(id))) splitProfile = true;
  } catch { return protect(); }
  seen = text;
  lastWrite = null;
  if (late) scheduleSave();
  if (shared) return;
  // 되돌리기는 이 탭의 옛 기록이라 다른 탭에서 고친 것을 지울 수 있다.
  undo = null;
  // 레벨을 적는 중이면 적던 값을 지우지 않는다. 다른 캐릭터로 바뀌었으면 적던 값을 버린다.
  const now = active(store);
  const input = ["level", "exp", "position-level"].map(byId).find(input => input && input === document.activeElement);
  const keptAsCopy = now.build === before.build && edited.has(now.id);
  if (!input || (!keptAsCopy && (now.id !== before.id || now.name !== before.name))) {
    typing = null;
    return render();
  }
  const { id, value } = input;
  // 칸을 눌러만 두고 고치지 않았으면 다른 탭에서 저장한 값을 그대로 보여 준다.
  const edits = id === "position-level" || value !== String(before.build.character[id]);
  restoring = true;
  render();
  restoring = false;
  const kept = byId(id);
  if (!kept) {
    typing = null;
    return;
  }
  if (edits) kept.value = value;
  kept.focus({ preventScroll: true });
}

function flush() {
  clearTimeout(pendingSave);
  if (!dirty || pull() === false || protectOriginal) return;
  try {
    const before = seen;
    seen = saveStore(localStorage, stored());
    lastWrite = seen === before ? null : { before, ids: new Set(edited) };
    dirty = false;
    edited.clear();
    warn(splitProfile ? "두 탭에서 고친 진행도를 캐릭터 목록에 따로 저장했어요." : "");
    splitProfile = false;
  } catch {
    warn("자동 저장을 못 했어요. 백업 내보내기로 진행도를 보관해 주세요.");
  }
}

// 두 탭 모두 같은 값을 읽은 직후에 쓰는 경우까지 막는다.
// 페이지를 떠날 때는 잠금 대기 중에도 마지막 편집이 남도록 동기 저장한다.
function saveInOrder() {
  if (!navigator.locks) return flush();
  navigator.locks.request(storageKey, flush).catch(() => flush());
}

function scheduleSave() {
  dirty = true;
  clearTimeout(pendingSave);
  pendingSave = setTimeout(saveInOrder, 180);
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

const laterCoins = (data, info) => forecast(data, pathOf(data, pairPick), info.score.status === "reached", new Date());

function renderShopFunds(data, info, choice = coinChoice) {
  syncCoinChoices(byId("coin-choice"), choice);
  byId("coin-sum").innerHTML = shopSummary(data, shopFunds(choice, info.coins, coinForecast));
}

function chooseCoins(choice) {
  if (coinChoice !== choice) {
    coinChoice = choice;
    if (!saveCoinChoice(choice)) notify("가진 코인 수를 저장하지 못했어요.");
  }
  const data = build();
  renderShopFunds(data, summary(data));
}

// 상점 목록은 한 번만 만들고 바뀐 곳만 고친다. 개수를 적다가 옆 단추를 눌러도 단추가 사라지지 않는다.
function renderCoins(data, info) {
  const later = laterCoins(data, info);
  byId("coin-sum").classList.toggle("shop-sum", coinPage === "shop");
  byId("coin-choice").hidden = coinPage !== "shop";
  if (coinPage === "shop") {
    // 숫자를 적을 때마다 내 길을 다시 계산하지 않고, 빌드나 주차가 바뀔 때 갱신한다.
    coinForecast = later;
    renderShopFunds(data, info);
  } else {
    byId("coin-sum").innerHTML = earnSummary(data, { coins: info.coins.total, advCoins: info.coins.advCoins }, later, info.goal.name);
  }
  for (const button of document.querySelectorAll('[data-action="coin-page"]')) {
    button.setAttribute("aria-pressed", String(button.dataset.value === coinPage));
  }
  byId("shop").hidden = coinPage !== "shop";
  byId("earn").hidden = coinPage !== "earn";
  byId("earn").innerHTML = coinView(data, info);
  const next = document.createElement("template");
  next.innerHTML = shopView(data, seasonText(later, info.goal.name));
  const shop = byId("shop");
  if (!shop.childElementCount) return shop.replaceChildren(next.content);
  for (const el of next.content.querySelectorAll("[data-live]")) {
    const old = shop.querySelector(`[data-live="${el.dataset.live}"]`);
    if (el.matches("button")) old.disabled = el.disabled;
    else if (el.matches("li")) old.className = el.className;
    else old.innerHTML = el.innerHTML;
  }
  for (const input of next.content.querySelectorAll("[data-shop]")) {
    const old = shop.querySelector(`[data-shop="${input.dataset.shop}"]`);
    if (old !== document.activeElement && old.value !== input.value) old.value = input.value;
  }
}

let lastPeriod;
function updateSeason() {
  const now = new Date();
  const info = seasonInfo(now);
  // 문장 표의 주차는 종료 후에도 13이다. 마감 시점은 진행 기간이 바뀔 때 따로 갱신한다.
  const period = currentWeekText(now);
  if (period !== lastPeriod) {
    if (tab === "emblem") renderEmblem(now);
    if (tab === "recommend") renderRecommend(now);
    if (tab === "coins") renderCoins(build(), summary(build()));
    lastPeriod = period;
  }
  byId("season").textContent = info[0].split(" · ")[0] + " · 미션 마감 " + info[1].split(" · ").at(-1).replace("미션 마감 ", "");
  byId("season-full").textContent = info.join(" · ");
}

function setTheme(pink) {
  document.documentElement.classList.toggle("pink", pink);
  byId("theme").textContent = pink ? "하얀 모드" : "핑크 모드";
}

// 난이도 칸을 누른 보스 아래에 두고, 판 밖으로 나가지 않게 민다.
function placeMenu() {
  const menu = byId("board").querySelector(".pop");
  if (!menu) return;
  const tile = menu.previousElementSibling;
  const board = menu.parentElement;
  menu.style.left = Math.max(0, Math.min(tile.offsetLeft, board.offsetWidth - menu.offsetWidth)) + "px";
  menu.style.top = tile.offsetTop + tile.offsetHeight + 6 + "px";
}

function renderBoard(data, info, path) {
  byId("board").innerHTML = boardView(data, info, path, { open: openBoss, undoText: undo ? undoText : "" });
  placeMenu();
}

function closeMenu() {
  if (openBoss === null) return;
  openBoss = null;
  renderBoard(build(), summary(build()), pathOf(build(), pairPick));
}

function renderPath(data, info) {
  const path = pathOf(data, pairPick);
  byId("tier-band").innerHTML = tierBand(info, path);
  byId("columns").innerHTML = columnsView(path, info.score.status === "reached", typing === "position");
  renderBoard(data, info, path);
  byId("cap").innerHTML = capOptions(data.difficultyCap);
  byId("lower").checked = data.lowerDifficulty === "include";
  for (const button of byId("options").querySelectorAll('[data-action="order"]')) {
    button.setAttribute("aria-pressed", String(button.dataset.value === data.order));
  }
  byId("option-text").textContent = [data.order === "easy" ? "쉬운 보스부터" : "적은 횟수로",
    data.difficultyCap ? bossLabel(data.difficultyCap) + "까지" : "", data.lowerDifficulty === "include" ? "" : "가장 높은 난이도 점수만"]
    .filter(Boolean).join(" · ");
  byId("tiers").innerHTML = rewards(info);
  return headline(info, path);
}

const tabTitles = {
  emblem: () => ({ title: "도전의 문장", line: "매주 모은 문장으로 도전자의 장비를 몇 단계까지 키울 수 있는지 봐요." }),
  coins: ({ coins }) => ({ title: coinPage === "shop" ? "코인" : `코인 <span class="hot">${number(coins.total)}개</span>`, line: "살 물건을 담으면 코인이 남는지 바로 보여요." }),
  recommend: () => ({ title: "추천 빌드", line: "다른 빌드와 내 진행을 주차마다 견줘 봐요." }),
};

// 흔히 멈추는 레벨만 목록에 두고, 직접 적은 다른 레벨은 그 레벨일 때만 끼워 보여 준다.
function renderLevel(level) {
  byId("level").value = level;
  byId("level").hidden = typing !== "level";
  byId("level-pick").hidden = typing === "level";
  const levels = [...new Set([...usualLevels, level])].sort((a, b) => a - b);
  byId("level-pick").replaceChildren(...levels.map(value => new Option(value, value, false, value === level)),
    new Option("직접 입력", "type"));
}

// 직접 적는 칸을 열고 바로 적을 수 있게 한다.
function openTyping(kind) {
  typing = kind;
  render();
  const input = byId(kind === "level" ? "level" : "position-level");
  input.focus({ preventScroll: true });
  input.select();
}

function render() {
  const data = build();
  if (notifiedGoal && (data.goal !== notifiedGoal || tab !== "path")) notify("");
  if (pendingRender !== null) {
    cancelAnimationFrame(pendingRender);
    pendingRender = null;
  }
  const focused = document.activeElement;
  const info = summary(data);
  byId("shared").hidden = !shared;
  for (const id of ["import", "export"]) byId(id).disabled = !!shared;
  byId("profile-name").textContent = shared ? "공유받은 빌드" : active(store).name;
  byId("profile-menu").classList.toggle("off", !!shared);
  if (shared) byId("profile-menu").open = false;
  byId("profile-name").setAttribute("aria-label", "캐릭터 " + byId("profile-name").textContent);
  // 공유받은 빌드를 보는 동안에는 내 캐릭터를 바꾸거나 지울 수 없다.
  byId("profiles").replaceChildren(...(shared ? [] : [...store.profiles.map(profile => {
    const button = document.createElement("button");
    button.dataset.action = "profile";
    button.dataset.value = profile.id;
    button.setAttribute("aria-pressed", String(profile.id === store.activeProfileId));
    button.textContent = profile.name;
    return button;
  }), ...[["new", "+ 새 캐릭터"], ["rename", "이름 바꾸기"], ["delete", "지금 캐릭터 삭제"]].map(([action, text]) => {
    const button = document.createElement("button");
    button.className = "link";
    button.dataset.action = action;
    button.textContent = text;
    return button;
  })]));
  renderLevel(data.character.level);
  byId("exp").value = data.character.exp;
  // 경험치는 점수에 들어가는 레벨부터 묻되, 이미 적어 둔 값은 숨기지 않는다.
  byId("exp-box").hidden = data.character.level < expStart && !Number(data.character.exp);
  // 플래너가 같은 레벨에서 바로 시작하게 붙인다. 경험치는 적었을 때만 보낸다.
  byId("planner").hash = "level=" + data.character.level + (Number(data.character.exp) ? "&exp=" + data.character.exp : "");
  document.querySelector(".jump").textContent = `혼자 잡은 ${info.count}종`;
  for (const panel of document.querySelectorAll(".panel")) panel.hidden = panel.id !== tab;
  for (const button of document.querySelectorAll("nav button")) {
    button.setAttribute("aria-pressed", String(button.dataset.value === tab));
  }
  const { title, line } = tab === "path" ? renderPath(data, info) : tabTitles[tab](info);
  byId("title").innerHTML = title;
  byId("line").textContent = line;
  if (tab === "emblem") renderEmblem(new Date());
  if (tab === "coins") renderCoins(data, info);
  if (tab === "recommend") renderRecommend(new Date(), info);
  if (focused instanceof HTMLSelectElement && !focused.isConnected) {
    byId(focused.id)?.focus({ preventScroll: true });
  }
}

const tierName = id => tiers.find(tier => tier.id === id).name.replace(/\(.*\)/, "");
// 받침이 있으면 「으로」, 없거나 ㄹ이면 「로」.
const toTier = id => {
  const name = tierName(id);
  const final = (name.charCodeAt(name.length - 1) - 0xAC00) % 28;
  return name + (final === 0 || final === 8 ? "로" : "으로");
};

// 점수로 목표가 바뀌면 추천 탭에서 골라 둔 다른 티어의 빌드도 놓는다.
function setBuild(changed, previous = null, text = "") {
  const next = changed === undo ? changed : followGoal(build(), changed);
  if (next.goal !== changed.goal) {
    recKey = null;
    const { score, current } = summary({ ...next, goal: changed.goal });
    // 마지막 티어까지 다 채웠으면 더 옮길 목표가 없다.
    const moved = current.id === next.goal ? "" : ` 목표를 ${toTier(next.goal)} 옮겼어요.`;
    notify(score.status === "reached" ? `${tierName(current.id)} 달성!${moved}` : `목표를 ${toTier(next.goal)} 되돌렸어요.`);
    notifiedGoal = next.goal;
  }
  undo = previous;
  undoText = text;
  if (shared) shared = next;
  else {
    active(store).build = next;
    edited.add(store.activeProfileId);
    scheduleSave();
  }
}

function change(next, previous = null, text = "") {
  setBuild(next, previous, text);
  render();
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
  try { busy = !!document.querySelector(":is(.panel, .me) :is([data-action], label, input, select):is(:active, :open)"); }
  catch { busy = false; }
  if (busy) {
    pendingRender = requestAnimationFrame(renderAfterEdit);
  } else {
    pendingRender = null;
    render();
  }
}

const typedLevel = text => /^\d{3}$/.test(text.trim()) ? Number(text) : NaN;

function setCharacter(level, exp) {
  const data = build();
  if (!Number.isInteger(level) || level < minLevel || level > maxLevel || expUnits(exp) === null) {
    notify(`레벨은 ${minLevel}~${maxLevel}, 경험치는 0% 이상 100% 미만으로 넣어 주세요.`);
    renderLevel(data.character.level);
    byId("exp").value = data.character.exp;
    return;
  }
  const { bossClears, bossSkips } = clearsAt(data, level);
  const locked = data.bossClears.filter(id => !bossClears.includes(id));
  if (locked.length && !confirm(`입장 레벨이 모자란 보스 체크를 풀까요?\n${lockedNames(locked)}`)) {
    renderLevel(data.character.level);
    return;
  }
  setBuild({ ...data, character: { level, exp }, bossClears, bossSkips, position: null });
  renderAfterEdit();
}

// 레벨을 바꾸는 동안 누른 옛 기둥이 지금보다 앞이면 저장하지 않는다.
function pickPosition(index) {
  const data = build();
  if (index < pathOf(data).rows.findIndex(row => row.now)) return render();
  change({ ...data, position: index });
}

// 적은 레벨이 견줄 수 있는 레벨이면 고른다.
function pickLevel(text) {
  const rows = pathOf(build()).rows;
  const now = rows.findIndex(row => row.now);
  const level = typedLevel(text);
  const row = rows.slice(now).find(item => item.level === level);
  if (row) setBuild({ ...build(), position: row.index });
  // 옆 단추를 누르던 중이면 그 클릭이 끝난 뒤에 목록으로 되돌린다.
  renderAfterEdit();
  if (!row && text.trim()) notify(`견줄 레벨은 ${rows[now].level}~${maxLevel}로 적어 주세요.`);
}

// 한 번에 체크한 결과와 레벨이 모자라 빠진 보스를 같이 알려 준다.
function checkBosses(id) {
  const data = build();
  const { build: next, locked, kept } = checkUpTo(data, id);
  openBoss = null;
  change(next, data, [`${bossLabel(id)}까지 체크했어요.`,
    locked.length ? `레벨이 모자라 뺀 보스: ${lockedNames(locked)}` : "",
    kept.length ? `더 어려운 ${kept.length > 2 ? `보스 ${kept.length}종` : kept.map(bossLabel).join(", ")} 체크는 그대로 뒀어요.
      <button data-action="trim" data-value="${id}">그 위는 지우기</button>` : ""].filter(Boolean).join("<br>"));
}

function resetView(save = false) {
  tab = "path";
  recKey = null;
  undo = null;
  pairPick = null;
  openBoss = null;
  typing = null;
  editedInput = null;
  byId("profile-menu").open = false;
  // 캐릭터 목록을 바꾼 것은 다른 탭과 섞이지 않게 바로 저장한다.
  if (save) {
    dirty = true;
    saveInOrder();
  }
  render();
}

function openHash() {
  shared = null;
  if (location.hash) {
    try {
      const { build: received, locked } = releaseLocked(decodeBuild(location.hash));
      shared = received;
      if (locked.length) notify("입장 레벨이 모자란 보스 체크를 풀었어요: " + lockedNames(locked), 8000);
    } catch { notify("공유 링크를 읽을 수 없어요."); }
  }
  resetView();
}

function closeHash(save) {
  history.replaceState(null, "", location.pathname + location.search);
  shared = null;
  resetView(save);
}

function profileAction(action) {
  if (shared && action !== "keep") return;
  const { id, name: before } = active(store);
  // 창이 떠 있는 동안 다른 탭에서 목록이 바뀌었으면 엉뚱한 캐릭터를 지우거나 고치지 않는다.
  const same = () => {
    pull();
    const now = active(store);
    if (now.id === id && now.name === before) return true;
    notify("다른 탭에서 캐릭터 목록이 바뀌었어요. 다시 골라 주세요.");
    return false;
  };
  if (action === "delete") {
    const message = store.profiles.length === 1 ? "마지막 캐릭터의 진행도를 초기화할까요?" : "이 캐릭터를 삭제할까요?";
    if (!confirm(message) || !same()) return;
    store = removeActive(store);
    edited.delete(id);
  } else {
    const name = prompt("캐릭터 이름을 적어 주세요.", action === "rename" ? before : "")?.trim();
    if (name === undefined) return;
    if (!validName(name)) return notify("이름은 1~24자로 적어 주세요.");
    if (action === "rename") {
      if (!same()) return;
      active(store).name = name;
    } else {
      pull();
      addProfile(store, name, shared ?? undefined);
    }
    edited.add(store.activeProfileId);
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
  try {
    seen = saveStore(localStorage, backup);
  } catch { return notify("백업을 저장할 수 없어 기존 진행도를 유지했어요."); }
  dirty = protectOriginal = false;
  lastWrite = null;
  splitProfile = false;
  edited.clear();
  warn("");
  store = openStore(backup);
  resetView();
  notify("백업을 불러왔어요.");
}

document.addEventListener("input", event => {
  if (event.target.type === "text") editedInput = event.target;
  if (event.target.id !== "coin-amount") return;
  // 입력 중에는 잔액만 미리 보여 준다. 잘못 적은 수로 직전 선택을 덮지 않는다.
  const value = event.target.value.trim();
  const preview = value ? readCoinAmount(value) ?? coinChoice : "season";
  renderShopFunds(build(), summary(build()), preview);
});

document.addEventListener("change", event => {
  const el = event.target;
  if (el === editedInput) editedInput = null;
  const data = build();
  if (el.dataset.emblem) {
    const key = el.dataset.emblem;
    return changeEmblem(key, toggle(data.emblem[key], el.value));
  }
  if (el.dataset.shop) return change(setCount(data, el.dataset.shop, readCount(el.value)));
  if (el.dataset.mission) {
    change({ ...data, seasonDone: toggle(data.seasonDone, el.dataset.mission) });
    document.querySelector(`[data-mission="${el.dataset.mission}"]`).focus({ preventScroll: true });
    return;
  }
  switch (el.id) {
    case "coin-amount": {
      const amount = readCoinAmount(el.value);
      if (amount === null && el.value.trim()) {
        notify("가진 코인은 0~200,000개로 적어 주세요.");
        el.value = "";
        return renderShopFunds(data, summary(data));
      }
      return chooseCoins(amount ?? "season");
    }
    case "emblem-week": return changeEmblem("week", el.value ? Number(el.value) : null);
    case "emblem-hunt": return changeEmblem("hunt", Number(el.value));
    case "emblem-top-up": return changeEmblem("topUp", el.checked);
    case "level-pick":
      if (el.value === "type") return openTyping("level");
      return setCharacter(Number(el.value), byId("exp").value.trim());
    case "level": case "exp":
      return setCharacter(typedLevel(byId("level").value), byId("exp").value.trim());
    case "position":
      return el.value === "type" ? openTyping("position") : pickPosition(Number(el.value));
    case "up-to": return checkBosses(el.value);
    case "lower": return change({ ...data, lowerDifficulty: el.checked ? "include" : "highestOnly" });
    case "cap": return change({ ...data, difficultyCap: el.value || null });
    case "weeklyDone": case "passUsed":
      return change({ ...data, weeks: { ...data.weeks, [el.id]: Number(el.value) } });
    case "file": return importBackup(el.files[0]);
  }
});

// 직접 적는 칸을 벗어나면 목록으로 돌아간다. 옆 단추를 누르던 중이면 그 클릭이 끝난 뒤에 그린다.
document.addEventListener("focusout", event => {
  const { id, value } = event.target;
  if (restoring || !["level", "exp", "position-level"].includes(id) || !document.hasFocus()) return;
  const wasTyping = typing;
  typing = null;
  if (id === "position-level") {
    if (wasTyping) pickLevel(value);
    return;
  }
  // 다른 탭의 저장값을 읽고 되살린 값에는 change 가 오지 않는다.
  const { level, exp } = build().character;
  const typed = typedLevel(byId("level").value);
  if (typed !== level || byId("exp").value.trim() !== exp) {
    setCharacter(typed, byId("exp").value.trim());
  }
  if (wasTyping) renderAfterEdit();
});

document.addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!event.target.closest("#profile-menu")) byId("profile-menu").open = false;
  if (openBoss !== null && !event.target.closest(".pop, .tile, .bulk, [data-action]")) closeMenu();
  if (!button) return;
  const { action, value } = button.dataset;
  const inMenu = !!button.closest(".pop");
  if (!["open", "skip"].includes(action) && !(action === "boss" && inMenu)) closeMenu();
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
      return setCharacter(nextLevel(data.character.level, action === "plus" ? 1 : -1), data.character.exp);
    case "profile":
      if (shared) return;
      pull();
      // 지금 캐릭터를 다시 눌렀거나 다른 탭에서 지운 캐릭터면 저장할 것이 없다.
      if (store.activeProfileId === Number(value) || !store.profiles.some(profile => profile.id === Number(value))) return resetView();
      store.activeProfileId = Number(value);
      return resetView(true);
    case "tab":
      tab = value;
      openBoss = null;
      typing = null;
      render();
      scrollTo({ top: 0 });
      break;
    case "jump":
      if (tab !== "path") {
        tab = "path";
        render();
      }
      byId("board").scrollIntoView({ block: "start" });
      break;
    case "open":
      openBoss = openBoss === value ? null : value;
      render();
      byId("board").querySelector(".pop")?.scrollIntoView({ block: "nearest" });
      break;
    // 목표가 바뀌면 보여 줄 레벨도 새로 고른다.
    case "goal":
      // 추천 탭에서 골라 둔 다른 티어의 빌드가 새 목표 대신 나오지 않게 한다.
      recKey = null;
      change({ ...data, goal: value, position: null });
      break;
    case "rec-tier": case "rec-pick":
      recKey = action === "rec-tier" ? selection(value).plan.key : value;
      renderRecommend(new Date());
      break;
    case "rec-goal": change({ ...matchGoal(data, selection(data.goal, value).plan), position: null }); break;
    case "position": pickPosition(Number(value)); break;
    case "order": change({ ...data, order: value }); break;
    case "skip": change(toggleSkip(data, value)); break;
    case "pair": pairPick = value; render(); break;
    case "coin-page": coinPage = value; render(); break;
    case "coin-choice": chooseCoins(readCoinAmount(value) ?? value); break;
    case "buy": {
      const [id, by] = value.split(":");
      change(setCount(data, id, by === "max" ? maxCount(id) : (data.shop?.[id] ?? 0) + Number(by)));
      break;
    }
    case "fill": {
      const info = summary(data);
      const next = fillFirst(data, shopFunds(coinChoice, info.coins, laterCoins(data, info)));
      if (JSON.stringify(next.shop) === JSON.stringify(data.shop)) notify("더 담을 코인이 없거나 이미 다 담았어요.");
      else change(next);
      break;
    }
    case "empty":
      if (data.shop && confirm("담은 물건을 모두 비울까요?")) change(emptyShop(data));
      break;
    case "import-first": return changeEmblem("first", importFirstBosses(data.bossClears));
    case "emblem-row": {
      const key = button.dataset.key;
      const ids = value.split(",");
      const now = data.emblem[key];
      const all = ids.every(id => now.includes(id));
      return changeEmblem(key, all ? now.filter(id => !ids.includes(id)) : [...now, ...ids.filter(id => !now.includes(id))]);
    }
    case "boss":
      // 레벨을 내리는 동안 누른 보스는 새 레벨로 입장할 수 있어야 한다.
      if (canEnter(value, data.character.level)) change(setBossClear(data, value));
      break;
    case "clear":
      change({ ...data, bossClears: [] }, data, "체크를 모두 지웠어요.");
      break;
    case "apply": {
      // 방금 입력한 레벨로 계산한 목록을 보여 주기 전에 적용하지 않는다.
      if (pendingRender !== null) {
        render();
        return notify("레벨과 경험치에 맞춰 바뀐 빌드를 확인해 주세요.");
      }
      const route = pathOf(data, pairPick);
      const next = applyPlan(data, route);
      const removing = data.bossClears.some(id => !next.bossClears.includes(id));
      if (route.row.feasible && confirm(applyQuestion(route, removing, data.character))) {
        change(next, data, "여기까지 체크했어요.");
        byId("board").scrollIntoView({ block: "nearest" });
      }
      break;
    }
    case "undo":
      if (!undo) break;
      // 목표를 옮겼다는 알림이 되돌린 뒤에 남지 않게 한다.
      if (undo.goal !== data.goal) notify(`목표도 ${toTier(undo.goal)} 되돌렸어요.`);
      recKey = null;
      change(undo);
      break;
    // 되돌리면 한 번에 체크하기 전으로 돌아간다.
    case "trim":
      // 그사이 레벨이나 체크가 바뀌었으면 되돌릴 기록이 없으니 다시 고르게 한다.
      if (!undo) return render();
      change(clearUpTo({ ...data, bossClears: [] }, value).build, undo, `${bossLabel(value)}까지만 남겼어요.`);
      break;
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
      const info = summary(data);
      let path = pathOf(data, pairPick);
      // 목표에 닿았으면 전에 고른 높은 레벨이 아니라 지금 레벨로 그린다.
      if (info.score.status === "reached") path = pathOf({ ...data, position: path.rows.findIndex(row => row.now) });
      drawCard(canvas, data, info, path);
      canvas.toBlob(blob => blob ? download(blob, "챌린저스-빌드.png") : notify("이미지를 저장할 수 없어요."), "image/png");
      break;
    }
    case "export":
      download(new Blob([JSON.stringify(stored(), null, 2)], { type: "application/json" }), "챌린저스-시즌5.json");
      break;
    case "import": byId("file").click(); break;
  }
  // 키보드로 눌러 단추가 사라졌으면 이어서 누를 단추로 옮긴다.
  if (event.detail === 0 && !button.isConnected && ["clear", "apply", "trim", "undo"].includes(action)) {
    byId("board").querySelector(undo ? '[data-action="undo"]' : "#up-to")?.focus({ preventScroll: true });
  } else if (event.detail === 0 && !button.isConnected && value) {
    const replacement = document.querySelector(`${inMenu ? ".pop " : ""}[data-action="${action}"][data-value="${value}"]`)
      ?? (openBoss && byId("board").querySelector(`[data-action="open"][data-value="${openBoss}"]`));
    (replacement?.querySelector("button") ?? replacement)?.focus({ preventScroll: true });
  }
});

try {
  seen = localStorage.getItem(storageKey);
  store = openStore(loadStore(localStorage));
} catch {
  store = newStore();
  protect();
}
try { setTheme(localStorage.getItem("kiraki-challengers-theme") === "kiraki"); }
catch { setTheme(false); }

byId("planner").textContent = expStart + "까지 며칠 걸릴까 ↗";
for (const id of ["level", "exp"]) byId(id).addEventListener("keydown", event => {
  if (event.key === "Enter") event.target.blur();
});
document.addEventListener("keydown", event => {
  if (event.key === "Enter" && (event.target.dataset.shop || ["coin-amount", "position-level"].includes(event.target.id))) event.target.blur();
  if (event.key !== "Escape") return;
  if (byId("profile-menu").open) {
    byId("profile-menu").open = false;
    byId("profile-name").focus();
  }
  if (openBoss !== null) {
    const boss = openBoss;
    closeMenu();
    byId("board").querySelector(`[data-action="open"][data-value="${boss}"]`)?.focus({ preventScroll: true });
  }
});
byId("profile-name").addEventListener("click", event => { if (shared) event.preventDefault(); });
window.addEventListener("resize", placeMenu);
window.addEventListener("hashchange", openHash);
// 새로고침하면 편집 중인 칸에는 change가 오지 않을 수 있다.
// 완성된 값만 반영하고, 레벨을 낮춰 보스 체크가 풀릴 때는 확인 없이 진행하지 않는다.
function leavePage() {
  const input = editedInput;
  editedInput = null;
  if (input?.isConnected) {
    const data = build();
    const value = input.value.trim();
    if (input.id === "level" || input.id === "exp") {
      const level = input.id === "level" ? typedLevel(value) : data.character.level;
      const exp = input.id === "exp" ? value : data.character.exp;
      if (Number.isInteger(level) && level >= minLevel && level <= maxLevel &&
          expUnits(exp) !== null && data.bossClears.every(id => canEnter(id, level))) {
        setBuild({ ...data, character: { level, exp }, position: null });
      }
    } else if (input.dataset.shop && /^\d+(?:,\d{3})*$/.test(value)) {
      setBuild(setCount(data, input.dataset.shop, readCount(value)));
    } else if (input.id === "coin-amount" && (!value || readCoinAmount(value) !== null)) {
      chooseCoins(readCoinAmount(value) ?? "season");
    } else if (input.id === "position-level" && /^\d{3}$/.test(value)) {
      pickLevel(value);
    }
  }
  flush();
}
window.addEventListener("pagehide", leavePage);
window.addEventListener("storage", pull);
window.addEventListener("pageshow", pull);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return flush();
  pull();
  updateSeason();
});
updateSeason();
setInterval(updateSeason, 30000);
openHash();
