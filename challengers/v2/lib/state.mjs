import { BOSS_MISSIONS, LEVEL_MISSIONS, SEASON_MISSIONS, TIERS, WEEKLY } from "./challengers-s5-data.mjs";
import { canEnterBoss, expUnits } from "./challengers-score.mjs";
import { canEnter } from "./boss-entry.mjs";
import { minLevel, maxLevel } from "./build-extra.mjs";
import { FIRST_BOSSES, HUNT, newEmblem, WEEKLY_BOSSES } from "./emblem.mjs";
import { validShop } from "./coin-shop.mjs";

export const storageKey = "kiraki-challengers-s5:v1";

export function newBuild() {
  return {
    character: { level: minLevel, exp: "0" }, goal: TIERS[0].id,
    bossClears: [], bossSkips: [], lowerDifficulty: "include", order: "easy",
    difficultyCap: null, seasonDone: [], weeks: { weeklyDone: 0, passUsed: 0 }, position: null,
    emblem: newEmblem(),
  };
}

export function newStore() {
  return { version: 1, activeProfileId: 1, profiles: [{ id: 1, name: "본캐", build: newBuild() }] };
}

export function active(store) {
  return store.profiles.find(profile => profile.id === store.activeProfileId);
}

const buildKeys = Object.keys(newBuild());
const oldKeys = buildKeys.filter(key => key !== "emblem");
const firstIds = new Set(FIRST_BOSSES.map(row => row.id));
const weeklyIds = new Set(WEEKLY_BOSSES.map(row => row.id));
const bossIds = new Set(BOSS_MISSIONS.map(row => row.id));
const missions = new Set(SEASON_MISSIONS.map(row => row.id));
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const list = (ids, known) => Array.isArray(ids) && ids.length <= known.size &&
  ids.every(id => known.has(id)) && new Set(ids).size === ids.length;
const shape = (obj, keys) => obj !== null && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));

function check(valid) {
  if (!valid) throw new TypeError("시즌5 빌드 형식이 맞지 않아요.");
}

export function validName(name) {
  return typeof name === "string" && name.length > 0 && name.length <= 24 &&
    name === name.trim() && !/[\u0000-\u001f\u007f]/.test(name);
}

export function validateBuild(build) {
  if (shape(build, oldKeys)) build = { ...build, emblem: newEmblem() };
  // 상점에서 담은 물건은 있을 때만 들어 있다.
  const hasShop = build !== null && typeof build === "object" && Object.hasOwn(build, "shop");
  check(shape(build, hasShop ? [...buildKeys, "shop"] : buildKeys) && (!hasShop || validShop(build.shop)));
  const { emblem } = build;
  check(shape(emblem, Object.keys(newEmblem())) &&
    (emblem.week === null || integer(emblem.week, 1, WEEKLY.maxWeeks)) &&
    integer(emblem.hunt, 0, HUNT.max) && emblem.hunt % HUNT.unit === 0 &&
    list(emblem.weekly, weeklyIds) && list(emblem.first, firstIds) && typeof emblem.topUp === "boolean");
  const { character, goal, bossClears, bossSkips, lowerDifficulty, order,
    difficultyCap, seasonDone, weeks, position } = build;
  check(shape(character, ["level", "exp"]) && integer(character.level, minLevel, maxLevel));
  check(typeof character.exp === "string" && character.exp.length <= 32 &&
    character.exp === character.exp.trim() && expUnits(character.exp) !== null);
  check(TIERS.some(row => row.id === goal));
  check(list(bossClears, bossIds) && list(bossSkips, bossIds) &&
    bossClears.every(id => !bossSkips.includes(id) && canEnterBoss(id, character.level)));
  check(["include", "highestOnly"].includes(lowerDifficulty) && ["easy", "fewest"].includes(order));
  check(difficultyCap === null || bossIds.has(difficultyCap));
  check(list(seasonDone, missions));
  check(shape(weeks, ["weeklyDone", "passUsed"]) &&
    integer(weeks.weeklyDone, 0, WEEKLY.maxWeeks) && integer(weeks.passUsed, 0, WEEKLY.maxPasses) &&
    weeks.weeklyDone + weeks.passUsed <= WEEKLY.maxWeeks);
  check(position === null || integer(position, 0, LEVEL_MISSIONS.length - 1));
  return build;
}

export function validateStore(store) {
  check(shape(store, ["version", "profiles", "activeProfileId"]) && store.version === 1 &&
    Array.isArray(store.profiles) && store.profiles.length > 0);
  const ids = new Set();
  for (const profile of store.profiles) {
    check(shape(profile, ["id", "name", "build"]) && validName(profile.name) &&
      integer(profile.id, 1, 1e9) && !ids.has(profile.id));
    ids.add(profile.id);
    profile.build = validateBuild(profile.build);
  }
  check(ids.has(store.activeProfileId));
  return store;
}

export function loadStore(storage) {
  const text = storage.getItem(storageKey);
  return text === null ? newStore() : validateStore(JSON.parse(text));
}

export function saveStore(storage, store) {
  const text = JSON.stringify(validateStore(store));
  storage.setItem(storageKey, text);
  return text;
}

// 전에는 힐데만 입장 레벨을 막아서, 못 들어가는 보스를 체크해 둔 기록이 있다.
// 형식 검사는 그 기록을 그대로 받고, 화면에 올리기 전에 여기서 그 체크만 푼다.
export function releaseLocked(build) {
  const locked = build.bossClears.filter(id => !canEnter(id, build.character.level));
  return { build: locked.length ? { ...build, bossClears: build.bossClears.filter(id => !locked.includes(id)) } : build, locked };
}

// 다른 탭이 저장한 목록을 받아들인다. 이 탭에서 보던 캐릭터를 계속 보여 주고,
// 아직 저장하지 못한 캐릭터(unsaved 의 번호)에만 이 탭의 값을 얹는다.
// 같은 캐릭터를 동시에 고쳤는지는 양쪽이 마지막에 함께 읽은 값과 비교한다.
// 입장 제한으로 화면에서만 푼 체크는 다른 탭에서 고친 것으로 세지 않는다.
export function adoptStore(mine, latest, unsaved, base) {
  const profiles = [...latest.profiles];
  let activeProfileId = mine.activeProfileId;
  for (const own of mine.profiles.filter(profile => unsaved.has(profile.id))) {
    const index = profiles.findIndex(profile => profile.id === own.id);
    if (index < 0) {
      profiles.push(own);
      continue;
    }
    const remote = profiles[index];
    const prior = base?.profiles.find(profile => profile.id === own.id);
    const sameName = remote.name === own.name;
    const unchanged = prior && prior.name === remote.name &&
      JSON.stringify(releaseLocked(prior.build).build) === JSON.stringify(remote.build);
    if (sameName && (!base || unchanged || JSON.stringify(own.build) === JSON.stringify(remote.build))) {
      profiles[index] = own;
      continue;
    }
    // 같은 번호가 재사용됐거나 양쪽 진행도가 다르면 한쪽을 덮지 않고 둘 다 남긴다.
    const id = freeId([...profiles, ...mine.profiles]);
    const suffix = " (사본 " + id + ")";
    const name = sameName ? own.name.slice(0, 24 - suffix.length).replace(/[\uD800-\uDBFF]$/, "") + suffix : own.name;
    profiles.push({ ...own, id, name });
    unsaved.delete(own.id);
    unsaved.add(id);
    if (own.id === mine.activeProfileId) activeProfileId = id;
  }
  if (!profiles.some(profile => profile.id === activeProfileId)) activeProfileId = latest.activeProfileId;
  return { ...latest, profiles, activeProfileId };
}

function freeId(profiles) {
  const ids = new Set(profiles.map(profile => profile.id));
  let id = 1;
  while (ids.has(id)) id++;
  return id;
}

export function addProfile(store, name, build = newBuild()) {
  check(validName(name));
  const id = freeId(store.profiles);
  store.profiles.push({ id, name, build: structuredClone(validateBuild(build)) });
  store.activeProfileId = id;
}

export function removeActive(store) {
  if (store.profiles.length === 1) return newStore();
  const profiles = store.profiles.filter(profile => profile.id !== store.activeProfileId);
  return { ...store, profiles, activeProfileId: profiles[0].id };
}

// Only the anonymous build crosses the link. All its values are ASCII.
export function encodeBuild(build) {
  const data = JSON.stringify(validateBuild(build));
  return "#s5=" + btoa(data).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeBuild(hash) {
  check(typeof hash === "string" && hash.length <= 8192 && /^#s5=[\w-]+$/.test(hash));
  const text = atob(hash.slice(4).replaceAll("-", "+").replaceAll("_", "/"));
  return validateBuild(JSON.parse(text));
}

export function toggle(ids, id) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
}

