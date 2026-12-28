import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BOSS_MISSIONS, LEVEL_MISSIONS, TIERS } from "../lib/challengers-s5-data.mjs";
import { bossLabel, tierNames } from "../lib/build-extra.mjs";
import { newBuild } from "../lib/state.mjs";
import { recBuilds } from "../lib/rec-builds-data.mjs";
import { bossRoutes } from "../lib/boss-routes.mjs";
import { clearUpTo } from "../lib/boss-order.mjs";
import { compareBuild, groups, matchGoal, planOutcome, selection } from "../lib/recommend.mjs";
import { recommendView } from "../lib/recommend-view.mjs";

const week1 = new Date("2026-12-19T00:00:00Z");
const week2 = new Date("2026-12-23T15:00:00Z");
const me = { ...newBuild(), character: { level: 280, exp: "99" } };
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("미션 마감 뒤에는 주차 빌드의 마지막 비교와 종료 표시를 함께 보여 준다", () => {
  const key = recBuilds.find(p => p.weeks.length > 2).key;
  const before = recommendView(me, key, new Date("2027-03-17T23:59:59+09:00"));
  const after = recommendView(me, key, new Date("2027-03-18T00:00:00+09:00"));
  assert.match(before, /지금 13주차/);
  assert.match(after, /13주차까지 보스/);
  assert.doesNotMatch(after, /지금 13주차/);
  assert.match(after, /미션 종료/);
});

test("공개 데이터와 추천 화면은 익명이고 상단의 공식 채널 링크만 유지한다", () => {
  const data = read("../lib/rec-builds-data.mjs").replaceAll("\r\n", "\n");
  assert.equal(data.trim(), "export const recBuilds = " + JSON.stringify(recBuilds, null, 2) + ";");
  const html = read("../index.html");
  assert.match(html, /data-value="recommend">추천</);
  const home = "https://www.youtube.com/channel/UCTa93vcBRawFA1YLyDOAkdw";
  assert.ok(html.includes("<strong>챌린저스 빌드 계산기</strong>"));
  assert.ok(html.includes('<a href="' + home + '" target="_blank" rel="noopener noreferrer">키라키 채널 ↗</a>'));
  const forbidden = /youtube|youtu\.be|videoId|channelId|bossOrder|whenLevel|source|title=/i;
  assert.doesNotMatch(data + html.replace(home, ""), forbidden);
  assert.ok(recBuilds.length);
  for (const prop of ["key", "name"]) assert.equal(new Set(recBuilds.map(b => b[prop])).size, recBuilds.length);
  for (const plan of recBuilds) {
    const fields = ["key", "name", "uploaded", "tier", "tags", "weeks"];
    if (plan.goal) fields.push("goal");
    assert.deepEqual(Object.keys(plan), fields);
    assert.ok(plan.weeks.length || plan.goal);
    assert.match(plan.uploaded, /^\d{1,2}\/\d{1,2}$/);
    assert.ok(TIERS.some(t => t.id === plan.tier));
    const date = plan.uploaded.split("/").map(n => n.padStart(2, "0")).join("");
    const type = plan.tier === "grandmaster" ? "gm" : plan.tier;
    assert.match(plan.key, new RegExp(`^[a-z]-${date}-${type}(-[0-9]+)?$`));
    const name = plan.tier === "ranking" ? "챌린저" : tierNames[plan.tier];
    const base = plan.name.replace(/ · [^·]+까지(?= [①-⑳]$|$)/, "");
    assert.match(base, new RegExp(`^${plan.key[0].toUpperCase()} 빌드( ${plan.uploaded}판)?( · ${name})?( [①-⑳])?$`));
    assert.ok(plan.tags.every(tag => ["무과금", "패스", "저자본", "초보", "MVP"].includes(tag)));
    const view = recommendView(me, plan.key, week1);
    assert.ok(view.includes(plan.name));
    assert.doesNotMatch(view, forbidden);
    assert.doesNotMatch(view, /youtube|youtu\.be|href=|https?:|<a\b|undefined|null|블러디\s*퀸/i);
  }
});

test("같은 판·티어는 최고점 보스로 구분하고 이름이 겹칠 때만 번호를 붙인다", () => {
  const points = new Map(BOSS_MISSIONS.map(m => [m.id, m.points]));
  const editions = Map.groupBy(recBuilds, p => p.key.replace(/-\d+$/, ""));
  for (const plans of editions.values()) {
    const names = plans.map(p => p.name.replace(/ [①-⑳]$/, ""));
    for (const [i, plan] of plans.entries()) {
      const ids = (plan.goal ?? plan.weeks.at(-1)).bosses;
      if (plans.length > 1 && ids.length) {
        const max = Math.max(...ids.map(id => points.get(id)));
        const top = ids.filter(id => points.get(id) === max);
        const tier = plan.tier === "ranking" ? "챌린저" : tierNames[plan.tier];
        assert.ok(top.some(id => names[i].endsWith(` · ${tier} · ${bossLabel(id)}까지`)), plan.name);
      } else {
        assert.doesNotMatch(names[i], /까지/);
      }
      const tied = plans.filter((_, j) => names[j] === names[i]);
      const suffix = tied.length > 1 ? " " + String.fromCodePoint(0x2460 + tied.indexOf(plan)) : "";
      assert.equal(plan.name, names[i] + suffix);
    }
  }
  assert.equal(selection(null, "d-1215-gm-2").plan.name, "D 빌드 · 그랜드마스터 · 노멀 칼로스까지");
  assert.equal(selection(null, "j-1216-ranking-2").plan.name, "J 빌드 · 챌린저 · 익스트림 힐데까지 ②");
});

test("목표 묶음에는 같은 보스의 최고 점수 미션만 남긴다", () => {
  const missions = new Map(BOSS_MISSIONS.map(m => [m.id, m]));
  const goals = recBuilds.filter(p => p.goal).map(p => p.goal);
  assert.ok(goals.length);
  for (const goal of goals) {
    assert.deepEqual(Object.keys(goal), ["level", "bosses"]);
    assert.ok(goal.level === null || Number.isInteger(goal.level));
    assert.ok(goal.bosses.length && goal.bosses.every(id => missions.has(id)));
    assert.equal(new Set(goal.bosses.map(id => missions.get(id).boss)).size, goal.bosses.length);
  }
  // 힐데·세렌은 노멀과 하드, 칼로스는 이지와 노멀이 함께 적힌 9건이다.
  const plan = recBuilds.find(p => !p.weeks.length && p.goal.bosses.includes("kalos.normal") &&
    p.goal.bosses.includes("mayrin.normal"));
  assert.deepEqual(plan.goal, { level: 285, bosses: [
    "mayrin.normal", "hilde.hard", "blackMage.hard", "seren.hard", "kalos.normal", "adversary.easy",
  ] });
  const html = recommendView(me, plan.key, week1);
  assert.match(html, /목표 묶음 · 보스 6종 · Lv\.285/);
  assert.match(html, /목표 레벨.*5레벨 뒤처져요/);
  assert.match(html, /빌드에 나온 보스.*6종 남았어요.*\s+노멀 메이린 · 하드 힐데 · 하드 검은 마법사 외 3종/);
  assert.match(html, /목표 티어<b>그랜드마스터<\/b>110,000점<\/div>/);
  assert.equal(html.match(/<tbody>.*?<\/tbody>/s)[0].match(/<tr/g).length, 1);
  const detail = html.indexOf("<h2>" + plan.name);
  assert.ok(detail > 0);
  assert.match(html.slice(0, detail), /1주차/);
  assert.doesNotMatch(html.slice(detail), /주차/);
});

test("목표만 있는 빌드는 주차와 무관하게 하위 난이도까지 완료로 표시한다", () => {
  const plan = recBuilds.find(p => p.tier === "bronze" && !p.weeks.length && p.goal.bosses.includes("lotus.normal"));
  const build = { ...me, bossClears: ["lotus.hard", "lucid.normal"], lowerDifficulty: "highestOnly" };
  for (const now of [week1, week2, new Date("2027-04-01")]) {
    const result = compareBuild(build, plan, now);
    assert.equal(result.delta, 20);
    assert.equal(result.bossCount, 3);
    assert.deepEqual(result.remaining, ["zakum.chaos"]);
    const view = recommendView(build, plan.key, now);
    assert.match(view, /1종 남았어요.*\s+카오스 자쿰<\/div>/);
    assert.match(view, /✓ 노멀 스우/);
    assert.match(view, /✓ 이지 루시드/);
  }
  const blank = recBuilds.find(p => !p.weeks.length && p.goal.level === null);
  assert.equal(compareBuild(me, blank, week1).delta, null);
  assert.match(recommendView(me, blank.key, week1), /목표 레벨<b class="">—<\/b>/);
});

test("주차 빌드부터 이름순으로 정렬하고 레벨만 있는 계획은 보스 목표가 없다고 알린다", () => {
  for (const { builds: all } of groups) {
    const builds = all.filter(p => !p.last);
    const ordered = [true, false].flatMap(weekly => builds.filter(p => !!p.weeks.length === weekly)
      .map(p => p.name).sort((a, b) => a.localeCompare(b, "ko")));
    assert.deepEqual(builds.map(p => p.name), ordered);
  }
  const levelOnly = recBuilds.find(p => p.weeks.length && p.weeks.every(w => !w.bosses.length));
  assert.match(recommendView(me, levelOnly.key, week1), /1주차까지 보스.*영상에 보스 목표가 없어요/);
});

test("주차별 목표는 시즌 미션만 쓰고 난이도가 하나인 메이린은 노멀로 연결한다", () => {
  const ids = new Set(BOSS_MISSIONS.map(m => m.id));
  const weeks = recBuilds.flatMap(p => p.weeks);
  for (const w of weeks) {
    assert.deepEqual(Object.keys(w), ["week", "level", "expPct", "bosses"]);
    assert.ok(Number.isInteger(w.week) && w.week >= 1 && w.week <= 13);
    assert.ok(w.level === null || Number.isInteger(w.level));
    assert.ok(w.expPct === null || Number.isFinite(w.expPct));
    assert.ok(w.bosses.every(id => ids.has(id)));
  }
  const bosses = weeks.flatMap(w => w.bosses);
  assert.doesNotMatch(bosses.join(), /queen|블러디/i);
  assert.ok(bosses.includes("mayrin.normal"));
});

test("한국 목요일 경계와 1~13주 제한, 빈 레벨은 앞 주로 비교하고 경험치는 무시한다", () => {
  const plan = { weeks: [
    { week: 1, level: null, expPct: 45.4, bosses: ["vellum.chaos"] },
    { week: 2, level: 280, expPct: 0, bosses: [] },
    { week: 3, level: null, expPct: null, bosses: [] },
    { week: 4, level: null, expPct: null, bosses: ["lotus.hard"] },
    { week: 5, level: 285, expPct: null, bosses: [] },
  ] };
  const at = now => compareBuild(me, plan, now);
  assert.equal(at(new Date("2026-12-01")).week, 1);
  assert.equal(at(new Date(week2.getTime() - 1)).delta, null);
  assert.equal(at(week2).delta, 0);
  const fourth = at(new Date("2027-01-08"));
  assert.equal(fourth.levelWeek, 2);
  assert.equal(fourth.delta, 0);
  assert.deepEqual(fourth.rows.map(w => w.week), [1, 2, 4, 5]);
  assert.equal(at(new Date("2027-04-01")).week, 13);
  assert.equal(at(new Date("2027-04-01")).delta, -5);
});

test("보스 비교는 이번 주까지 중복 없이 세고 점수 설정과 관계없이 하위 난이도를 완료로 본다", () => {
  const plan = { weeks: [
    { week: 1, bosses: ["lotus.normal", "damien.normal"] },
    { week: 2, bosses: ["damien.normal", "lotus.hard", "lucid.easy"] },
    { week: 3, bosses: ["will.normal"] },
  ] };
  const build = { ...me, bossClears: ["lotus.hard"] };
  assert.deepEqual(compareBuild(build, plan, week1).remaining, ["damien.normal"]);
  const result = compareBuild(build, plan, week2);
  assert.equal(result.rows[0].bosses[0].done, true);
  assert.deepEqual(result.remaining, ["damien.normal", "lucid.easy"]);
  assert.deepEqual(compareBuild({ ...build, lowerDifficulty: "highestOnly" }, plan, week2).remaining,
    ["damien.normal", "lucid.easy"]);
});

test("티어 칩은 빌드가 있는 순서대로 나오고 첫 선택과 목표 변경은 구분된다", () => {
  const ids = TIERS.filter(t => [...bossRoutes, ...recBuilds].some(p => p.tier === t.id)).map(t => t.id);
  const html = recommendView(me, null, week1);
  assert.deepEqual([...html.matchAll(/data-action="rec-tier" data-value="(\w+)"/g)].map(m => m[1]), ids);
  // 전에는 빌드가 없는 티어에서 말없이 첫 티어(브론즈)를 보여 줬다.
  for (const { id: goal } of TIERS.filter(t => !ids.includes(t.id))) {
    assert.equal(selection(goal), null);
    const empty = recommendView({ ...me, goal }, null, week1);
    assert.ok(empty.includes(tierNames[goal] + " 추천 빌드는 아직 없어요"));
    assert.doesNotMatch(empty, /aria-pressed="true"|rec-card/);
    assert.equal(empty.match(/data-action="rec-tier"/g).length, ids.length);
  }
  for (const g of groups) {
    const { plan } = selection(g.id);
    assert.equal(plan, g.builds[0]);
    const build = { ...me, goal: ids.find(id => id !== g.id), bossClears: ["zakum.chaos"], position: 3 };
    const view = recommendView(build, plan.key, week1);
    assert.ok(view.includes(`data-action="rec-pick" data-value="${plan.key}" aria-pressed="true"`));
    assert.match(view, /data-action="rec-goal" data-value="[^"]+">이 빌드 목표 티어로 맞추기/);
    const original = structuredClone(build);
    const next = matchGoal(build, plan);
    assert.deepEqual(next, { ...original, goal: g.id });
    assert.deepEqual(build, original);
    assert.match(recommendView(next, plan.key, week1), /data-action="rec-goal"[^>]+ disabled/);
  }
});

test("280레벨 1주차 무과금 빌드 비교와 완료 표시", () => {
  const build = { ...me, bossClears: ["zakum.chaos", "magnus.hard", "vellum.chaos", "papulatus.chaos",
    "lotus.normal", "damien.normal", "slime.normal", "lucid.easy", "will.easy"] };
  const plan = recBuilds.find(p => p.tier === "grandmaster" && p.tags.includes("무과금") &&
    p.weeks.some(w => w.week === 1 && w.bosses.includes("mayrin.normal")));
  const result = compareBuild(build, plan, week1);
  assert.equal(result.delta, 5);
  assert.deepEqual(result.remaining, ["darknell.normal", "mayrin.normal"]);
  const view = recommendView(build, plan.key, week1);
  assert.match(view, /5레벨 앞서요/);
  assert.match(view, /2종 남았어요.*\s+노멀 듄켈 · 노멀 메이린/);
  assert.match(view, /그랜드마스터<\/b>110,000점 · 12주차/);
  assert.match(view, /7주차<\/b>.*하드 세렌.*12주차<\/b>/s);
  assert.doesNotMatch(view, /목표 묶음<\/b>/);
  assert.match(view, /✓ 카오스 자쿰/);
  assert.doesNotMatch(view, />8주차</);
});

const week3 = new Date("2026-12-31T00:00:00+09:00");
const week7 = new Date("2027-01-28T00:00:00+09:00");
const weeklyPlan = selection(null, "l-1217-gm").plan;
const level285 = { ...me, character: { level: 285, exp: "0" }, bossClears: [] };

test("L 빌드 3주차는 하드 듄켈만 남고 완료하면 0종이다", () => {
  const bossClears = ["zakum.chaos", "mayrin.normal", "lotus.hard", "damien.hard", "hilde.normal", "verusHilla.hard"];
  const build = { ...level285, bossClears };
  assert.deepEqual(compareBuild(build, weeklyPlan, week3).remaining, ["darknell.hard"]);
  assert.match(recommendView(build, weeklyPlan.key, week3), /1종 남았어요<\/b>\s+하드 듄켈<\/div>/);
  const normal = { ...build, bossClears: [...bossClears, "darknell.normal"] };
  assert.deepEqual(compareBuild(normal, weeklyPlan, week3).remaining, ["darknell.hard"]);
  const done = { ...build, bossClears: [...bossClears, "darknell.hard"] };
  assert.deepEqual(compareBuild(done, weeklyPlan, week3).remaining, []);
  const html = recommendView(done, weeklyPlan.key, week3);
  assert.match(html, /0종 남았어요/);
  assert.match(html, /1주차<\/b>.*✓ 노멀 듄켈.*3주차<\/b>.*✓ 하드 듄켈/s);
});

for (const [now, week, count] of [[week3, 3, 7], [week7, 7, 13]]) {
  test(`L 빌드 ${week}주차 체크 없음은 ${count}종이다`, () => {
    const result = compareBuild(level285, weeklyPlan, now);
    assert.equal(result.week, week);
    assert.equal(result.bossCount, count);
    assert.equal(result.remaining.length, count);
    assert.ok(result.remaining.includes("darknell.hard"));
    assert.equal(result.remaining.includes("seren.hard"), week === 7);
    assert.ok(!result.remaining.includes("darknell.normal") && !result.remaining.includes("seren.normal"));
    assert.ok(recommendView(level285, weeklyPlan.key, now).includes(count + "종 남았어요"));
  });
}

test("모든 주차에 이미 나온 미션뿐이면 목표 행을 숨기고 카드에 계획 기간을 표시한다", () => {
  for (const key of ["a-1215-gm", "i-1218-gm", "l-1217-gm"]) {
    const { plan } = selection(null, key);
    assert.ok(plan.goal.bosses.length);
    assert.equal(compareBuild(me, plan, week1).goal, null);
    const html = recommendView(me, key, week1);
    assert.doesNotMatch(html, /목표 묶음<\/b>|>1주 계획/);
    const card = html.split('aria-pressed="true">').at(-1).split("</button>")[0];
    assert.ok(card.includes(plan.weeks.length === 1 ? "1주차 목표" : "12주 계획"));
  }
});

test("목표 행은 주차표와 다른 난이도를 남기고 새 미션만으로 남은 수를 표시한다", t => {
  const { group, plan } = selection(null, weeklyPlan.key);
  const partial = { ...plan, key: "partial", weeks: plan.weeks.filter(w => w.week !== 7),
    goal: { ...plan.goal, bosses: [...plan.goal.bosses, "lotus.normal"] } };
  group.builds.push(partial);
  t.after(() => group.builds.pop());
  const build = { ...me, bossClears: ["lotus.hard"] };
  const result = compareBuild(build, partial, week1);
  assert.deepEqual(result.goal.bosses, [{ id: "seren.hard", done: false }, { id: "lotus.normal", done: true }]);
  assert.deepEqual(result.remaining, plan.weeks[0].bosses);
  const view = recommendView(build, partial.key, week1);
  assert.match(view, /12주차<\/b>.*목표 묶음<\/b>.*하드 세렌/s);
  const row = view.split("목표 묶음</b>")[1].split("</tr>")[0];
  assert.equal(row.match(/class="rec-boss/g).length, 2);
  assert.match(row, /✓ 노멀 스우.*1종 남음/s);
});

test("빌드를 다 따라 해도 티어 점수가 모자라면 모자란 점수를 적고, 되면 된다고 적는다", () => {
  const plain = html => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  const level = id => ({ hilde: { normal: 270, hard: 280, extreme: 285 }[id.split(".")[1]], kalos: 265, adversary: 270,
    kaling: 275, bellona: 280, brilliantOmen: 280 })[id.split(".")[0]] ?? 260;
  const first = selection("bronze", "d-1215-bronze").plan;
  assert.match(plain(recommendView(newBuild(), first.key, week1)),
    /이것만으로는 티어 점수가 모자라요\. 내 기록에 빌드를 다 더하면 260레벨에 4,000점이고, 브론즈까지 1,000점이 더 필요해요/);
  assert.equal(first.key, "d-1215-bronze");
  // 285레벨에 두 보스를 다 잡은 사람에게 「목표까지 0종」이라고 하던 빌드.
  const mine = { ...newBuild(), character: { level: 285, exp: "0" }, goal: "ranking", bossClears: ["adversary.normal", "hilde.extreme"] };
  const short = plain(recommendView(mine, "a-1213-ranking", week1));
  assert.match(short, /285레벨에 69,700점이고, 챌린저\(랭킹\)까지 80,300점이 더 필요해요/);
  assert.doesNotMatch(short, /목표까지 보스/);
  let reached = 0;
  for (const plan of recBuilds) {
    // 빌드에 적힌 레벨·보스를 그대로 넣어 따로 센다.
    const steps = [...plan.weeks, ...(plan.goal ? [plan.goal] : [])];
    const ids = [...new Set(steps.flatMap(step => step.bosses))];
    const at = Math.max(260, ...steps.map(step => step.level ?? 0), ...ids.map(level));
    const exp = Math.max(0, ...steps.filter(step => step.level === at).map(step => step.expPct ?? 0));
    const levelPoints = LEVEL_MISSIONS.filter(row => row.level < at || row.level === at && row.exp <= exp)
      .reduce((sum, row) => sum + row.points, 0);
    const bossPoints = BOSS_MISSIONS.filter(row => ids.some(id => {
      const top = BOSS_MISSIONS.find(item => item.id === id);
      return top.boss === row.boss && top.rank >= row.rank;
    })).reduce((sum, row) => sum + row.points, 0);
    const result = planOutcome(newBuild(), plan);
    assert.equal(result.total, levelPoints + bossPoints, plan.key);
    const view = plain(recommendView(newBuild(), plan.key, week1));
    assert.equal(/티어 점수가 모자라요/.test(view), result.remaining > 0, plan.key);
    assert.equal(/더 필요해요/.test(view), !result.reached, plan.key);
    if (result.reached) reached++;
  }
  assert.equal(reached, 1);
  // 점수는 되고 힐데만 남으면 점수가 모자란다고 하지 않는다.
  const hilde = plain(recommendView({ ...mine, goal: "grandmaster", bossClears: ["lotus.extreme"] }, "l-1217-gm", week1));
  assert.match(hilde, /하드 힐데 솔격이 더 필요해요\. 내 기록에 빌드를 다 더하면 285레벨에 115,600점으로 그랜드마스터 점수는 넘어요/);
  assert.doesNotMatch(hilde, /모자라요/);
  // 50% 바로 아래 경험치는 50% 로 치지 않는다.
  const below = { ...newBuild(), character: { level: 285, exp: "49.99999999999999999" } };
  assert.equal(planOutcome(below, recBuilds.find(plan => plan.key === "l-1217-gm")).total, 100600);
});

test("어느 보스까지 갈래는 여기까지 다 잡음과 같은 묶음이고 적힌 레벨에서 그 티어가 된다", () => {
  assert.equal(new Set(bossRoutes.map(p => p.key)).size, bossRoutes.length);
  assert.deepEqual([...new Set(bossRoutes.map(p => p.tier))], ["bronze", "silver", "gold", "platinum", "emerald",
    "sapphire", "diamond", "master", "grandmaster", "ranking"]);
  for (const plan of bossRoutes) {
    const blank = { ...newBuild(), character: { level: plan.goal.level, exp: "0" } };
    assert.deepEqual(plan.goal.bosses.toSorted(), clearUpTo(blank, plan.last).build.bossClears.toSorted());
    assert.equal(plan.goal.bosses.at(-1), plan.last);
    const result = planOutcome(newBuild(), plan);
    assert.equal(result.total, plan.points);
    assert.ok(result.reached, plan.key);
    // 두 레벨(경험치를 적은 갈래는 그 경험치)을 낮추면 닿지 않는다. 적은 레벨이 부풀려지지 않았다는 뜻이다.
    // 브론즈는 시작 레벨이고, 챌린저는 익스트림 힐데 입장 레벨이 285다.
    const lower = plan.goal.expPct ? { expPct: plan.goal.expPct - 1 } : { level: plan.goal.level - 2 };
    if (plan.goal.level > 260 && plan.tier !== "ranking") assert.ok(!planOutcome(newBuild(), { ...plan, goal: { ...plan.goal, ...lower } }).reached, plan.key);
    const view = recommendView(newBuild(), plan.key, week1);
    assert.match(view, /<h3>어느 보스까지<\/h3>/);
    assert.match(view, /<b>여기까지<\/b>/);
    assert.doesNotMatch(view.split("rec-outcome")[1].split("</p>")[0], /모자라요/);
  }
  assert.equal(selection("gold").plan.key, "to-gold-276");
  // 영상 빌드를 고르면 표에는 「여기까지」 대신 주차나 목표 묶음이 나온다.
  assert.doesNotMatch(recommendView(me, "b-1215-master", week1), /<b>여기까지<\/b>/);
  assert.match(recommendView(newBuild(), "to-master-285", week1), /하드 검은 마법사까지 285레벨 50%/);
});
