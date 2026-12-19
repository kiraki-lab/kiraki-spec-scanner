import { BOSS_MISSIONS, LEVEL_MISSIONS, SEASON_MISSIONS, TIERS, WEEKLY } from "./challengers-s5-data.mjs";
import { canEnterBoss, expUnits } from "./challengers-score.mjs";
import { minLevel, maxLevel } from "./build-extra.mjs";
import { FIRST_BOSSES, HUNT, newEmblem, WEEKLY_BOSSES } from "./emblem.mjs";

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
  check(shape(build, buildKeys));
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
  storage.setItem(storageKey, JSON.stringify(validateStore(store)));
}

export function addProfile(store, name, build = newBuild()) {
  check(validName(name));
  const ids = new Set(store.profiles.map(profile => profile.id));
  let id = 1;
  while (ids.has(id)) id++;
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

export function toggleBoss(build, id) {
  check(bossIds.has(id) && canEnterBoss(id, build.character.level));
  return { ...build, bossClears: toggle(build.bossClears, id),
    bossSkips: build.bossSkips.filter(skip => skip !== id) };
}
