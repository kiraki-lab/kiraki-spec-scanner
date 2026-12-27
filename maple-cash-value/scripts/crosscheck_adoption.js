/**
 * app.js 의 priceFor 와 price_audit.py 의 grade_row 가 같은 값을 채택하는지
 * 원장 전 행에 대해 대조한다.
 *
 * 두 구현이 조용히 갈라지는 것이 이 저장소의 주된 사고 유형이다(코덱스 판정
 * 2026-09-20 에서 THIN_LISTING / FRESHNESS / PENDING 세 건이 한 번에 나왔다).
 * 사람이 읽어서는 못 잡으므로 기계로 센다.
 *
 * 원장 전 행에 더해 `scripts/adoption-cases.json` 의 합성 사례도 함께 돌린다.
 * 코덱스가 잡은 결함 셋 중 둘은 원장에 없는 조합이었다. 전수 대조만으로는
 * 그 사각을 못 본다. 사례에 기대값(expect)이 있으면 두 구현이 같이 틀린 것도 잡는다.
 *
 * 판매 상태(판매 중·휴지기·판매 종료…)도 상품 전부와 합성 사례로 맞춰 본다.
 * 순위에 올라갈지를 가르는 첫 관문이라, 여기가 갈리면 나머지 대조가 의미 없다.
 *
 * 다시 조사할 목록(verificationQueue · dormantRows)도 계산기 쪽에서 따로 만들어 맞춰 본다.
 *
 * 사용: node scripts/crosscheck_adoption.js [기준일]
 *   기준일을 주면 그 시각(그날 23:59:59 KST)으로 고정한다. 안 주면 지금.
 *   어느 쪽이든 계산기와 감사가 **같은 순간**을 쓰도록 --now 로 못박아 넘긴다.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE = path.dirname(__dirname);
const src = fs.readFileSync(path.join(BASE, 'app.js'), 'utf8');

function grab(name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error('app.js 에서 못 찾음: ' + name);
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (!depth) return src.slice(start, j + 1); }
  }
}

const baseDate = process.argv[2];
// 계산기와 감사가 같은 순간을 보게 한다. 기준일이 없으면 지금 이 순간을 못박는다.
// (날짜만 넘기면 감사는 오늘이면 실제 현재 시각을, 계산기는 23:59:59 를 써서 갈라진다.)
const pinnedIso = baseDate ? `${baseDate}T23:59:59+09:00` : new Date().toISOString();
const pinnedMs = new Date(pinnedIso).getTime();
const realNow = Date.now;
Date.now = () => pinnedMs;
// 감사에 넘길 날짜는 KST 기준이어야 한다. toISOString 은 UTC 라 자정 무렵 하루가 어긋난다.
const kstDate = new Date(pinnedMs + 9 * 3600 * 1000).toISOString().slice(0, 10);

const consts = src.match(/^const (EVIDENCE_STALE_DAYS|THIN_LISTING_COUNT|MESO_PRECISION|ISO_MOMENT) = .*$/gm).join('\n');
const fns = ['toNumber', 'roundMeso', 'normalizeKey', 'isEvidenceStale',
             'isMarketHistoryPending', 'marketHistoryStatusLabel', 'priceRowFor', 'priceFor',
             // 순위 제외 판정은 규칙을 베껴 쓰지 말고 앱의 함수를 그대로 부른다.
             // 베껴 쓰면 앱을 고쳐도 검사가 안 걸린다(실제로 한 번 놓쳤다).
             'componentList', 'isSeedOnly', 'hasNoPriceEvidence', 'isThinListingRow',
             'summarizeAuctionStatus', 'auctionStatusLabel', 'totalPriceFor',
             // 판매 상태도 앱의 함수를 그대로 부른다.
             'saleWindows', 'windowBound', 'isWindowObject', 'windowSpan', 'saleState', 'saleStatus', 'isPurchasable',
             'rowKey', 'mergedAuctionRows', 'buildPriceIndex', 'kstDay', 'checkedSinceStart', 'awaitingSalePrice']
  .map(grab).join('\n\n');

const roundLikeApp = v => {
  const m = Math.max(0, Number(v) || 0);
  const P = Number(consts.match(/MESO_PRECISION = (\d+)/)[1]);
  return Math.round(m / P) * P;
};

const mod = new Function(
  consts + '\nconst state = { localDataUpdatedAt: null, metadata: {}, collections: {} };\n' +
  fns + '\nreturn { priceFor, normalizeKey, hasNoPriceEvidence, isThinListingRow, totalPriceFor,' +
  ' saleStatus, awaitingSalePrice, windowBound, windowSpan, setCollections(c) { state.collections = c; },' +
  ' indexFor(rows) { Object.assign(state, { auctionRows: rows, localAuctionRows: [], sheetAuctionRows: [], auctionSkips: [] });' +
  ' return buildPriceIndex(); } };')();

// 계산기의 loadData 와 같은 방식으로 컬렉션을 싣는다.
const collectionsFile = path.join(BASE, 'data/collections.json');
const collectionsDoc = fs.existsSync(collectionsFile)
  ? JSON.parse(fs.readFileSync(collectionsFile, 'utf8')) : { collections: {} };
const loadedCollections = collectionsDoc && collectionsDoc.collections;
const appCollections = loadedCollections && typeof loadedCollections === 'object'
  && !Array.isArray(loadedCollections) ? loadedCollections : {};
mod.setCollections(appCollections);

const pricesDoc = JSON.parse(fs.readFileSync(path.join(BASE, 'data/auction-prices.json'), 'utf8'));

// 합성 사례를 원장 뒤에 붙여 감사를 한 번 더 돌린다. 원본 파일은 건드리지 않는다.
const casesPath = path.join(__dirname, 'adoption-cases.json');
const cases = fs.existsSync(casesPath)
  ? JSON.parse(fs.readFileSync(casesPath, 'utf8')).cases : [];
const why = new Map(cases.map(c => [c.itemName, c.why]));
// 사례는 상품 쪽 필드(seedMesoPrice 등)도 줄 수 있다. 이름만 넘기면 상품 초기값
// 같은 조합을 영영 검사하지 못한다 — 코덱스 v6 이 이 사각을 짚었다.
const itemFields = new Map(cases.map(c => [c.itemName, c.item || null]));
// daysAgo(필드 → 며칠 전)는 대조하는 순간을 기준으로 날짜를 만든다. 날짜를 박아 두면 2주 뒤에는
// 모든 사례가 '둘 다 낡음'이 되어, 새 값과 낡은 값이 섞인 경우를 더는 검사하지 못한다.
const datesFor = c => Object.fromEntries(Object.entries(c.daysAgo || {})
  .map(([field, days]) => [field, new Date(pinnedMs - days * 86400000).toISOString()]));
const expected = new Map(cases.filter(c => c.expect).map(c => [c.itemName, c.expect]));
const prices = pricesDoc.prices.concat(
  cases.map(c => Object.assign({ itemName: c.itemName }, c.row, datesFor(c))));

// 파일을 쓰지 않는다. 표준 입력으로 넘기고 표준 출력으로 받는다 — 읽기 전용
// 환경(검증자 샌드박스)에서도 그대로 돌아야 대조 결과를 남이 재현할 수 있다.
const PY_ENV = Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' });
const runAudit = (date, iso, rows = prices) => {
  try {
    return JSON.parse(execFileSync('python', [path.join(__dirname, 'price_audit.py'), date,
                                              '--now', iso, '--prices', '-', '--out', '-'],
      { input: JSON.stringify(Object.assign({}, pricesDoc, { prices: rows })), env: PY_ENV,
        stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).toString('utf8'));
  } catch (e) {
    console.error('price_audit.py 실행 실패:', e.message);
    process.exit(2);
  }
};
const audit = runAudit(kstDate, pinnedIso);
const spiked = new Set(audit.spikes.map(s => s.itemName));
const byName = new Map(audit.rows.map(r => [r.itemName, r]));

const idx = { byId: new Map(), byName: new Map(), skippedById: new Map(), skippedByName: new Map() };
// 앱의 정규화를 그대로 쓴다. 직접 만들면 영문 대소문자에서 갈라진다.
const nk = mod.normalizeKey;

let checked = 0;
const valueGap = [], thinGap = [], gradeGap = [], rankGap = [], gapRateGap = [], expectGap = [], missingRows = [];
for (const row of prices) {
  const g = byName.get(row.itemName);
  if (!g) { missingRows.push(row.itemName); continue; }
  idx.byName.clear();
  idx.byName.set(nk(row.itemName), row);
  const target = Object.assign({ name: row.itemName }, itemFields.get(row.itemName) || {});
  const p = mod.priceFor(target, idx);
  checked++;

  // 계산기는 표시·계산 전에 MESO_PRECISION 으로 반올림한다. 감사는 원값을 들고 있다.
  // 반올림 차이를 채택 규칙의 차이로 세면 안 되므로 같은 자로 맞춘 뒤 비교한다.
  const js = Math.round(p.meso || 0);
  // 감사는 두 값을 들고 있다. 화면과 맞춰야 하는 것은 계산기 채택가 쪽이다.
  const py = roundLikeApp(g.calcAdoptedMeso || 0);

  // 순위에 올릴 수 있는 행인가. seedMesoPrice 는 값이 있어도 근거가 아니다(5절).
  const enriched = Object.assign({}, target, { listingPrice: p, referenceOnly: false });
  const jsRankable = !mod.hasNoPriceEvidence(enriched);
  const pyRankable = py > 0;
  if (jsRankable !== pyRankable) {
    rankGap.push({ name: row.itemName, jsRankable, pyRankable,
                   source: p.source, js, py, grade: g.grade });
  }
  // 초기값은 계산기가 가격 칸에 그대로 보여 주므로 값이 다른 것은 의도된 차이다.
  if (jsRankable && js !== py) {
    valueGap.push({ name: row.itemName, js, py, grade: g.grade, reason: g.reason });
  }

  // 괴리율. 감사는 이 값으로 A·B·C 를 가르고 계산기는 화면에 보여 준다. 분모가 달랐던 적이 있다.
  const jsGap = Number(p.marketGapRate || 0);
  const pyGap = g.gapRate == null ? 0 : Number(g.gapRate);
  if (Math.abs(jsGap - pyGap) > 1e-9) gapRateGap.push({ name: row.itemName, jsGap, pyGap, grade: g.grade });

  const jsThin = Boolean(p.thinListingOnly);
  const pyThin = Boolean(g.thinOnly);
  if (jsThin !== pyThin) thinGap.push({ name: row.itemName, jsThin, pyThin, grade: g.grade });

  const want = expected.get(row.itemName);
  const spike = spiked.has(row.itemName);
  if (want && (js !== want.meso || py !== want.meso || jsThin !== want.thin || pyThin !== want.thin
               || ('spike' in want && spike !== want.spike))) {
    expectGap.push({ name: row.itemName, want, js, py, jsThin, pyThin, spike });
  }

  // 문서 5절: 저매물 단독 근거는 D 다. 등급과 순위 제외 사유가 어긋나면 안 된다.
  if (pyThin && g.grade !== 'D') {
    gradeGap.push({ name: row.itemName, grade: g.grade, reason: g.reason });
  }
}

const fmt = v => v >= 1e8 ? (v / 1e8).toFixed(2) + '억' : String(v);
console.log(`대조 ${checked}행 (원장 ${pricesDoc.prices.length} + 합성 사례 ${cases.length}) · 기준 ${baseDate || '지금'}`);
console.log(`  감사 결과에 없는 행 ${missingRows.length}행${missingRows.length ? ' ' + missingRows.slice(0, 10).join(', ') : ''}`);
console.log(`  채택가 불일치 ${valueGap.length}행`);
for (const d of valueGap.slice(0, 20)) {
  console.log(`    ${d.name.slice(0, 26).padEnd(26)} 계산기 ${fmt(d.js).padStart(8)} · 감사 ${fmt(d.py).padStart(8)}  [${d.grade}] ${d.reason}`);
}
if (valueGap.length > 20) console.log(`    ... ${valueGap.length - 20}행 더`);
console.log(`  저매물 판정 불일치 ${thinGap.length}행`);
for (const d of thinGap.slice(0, 20)) {
  console.log(`    ${d.name.slice(0, 26).padEnd(26)} 계산기 ${d.jsThin} · 감사 ${d.pyThin}  [${d.grade}]`);
}
console.log(`  사례 기대와 다름 ${expectGap.length}개 (기대값 있는 사례 ${expected.size}개)`);
for (const d of expectGap) {
  console.log(`    ${d.name} 기대 ${fmt(d.want.meso)}·저매물 ${d.want.thin}${'spike' in d.want ? `·급변 ${d.want.spike}` : ''} · 계산기 ${fmt(d.js)}·${d.jsThin} · 감사 ${fmt(d.py)}·${d.pyThin}·급변 ${d.spike}`);
  if (why.has(d.name)) console.log(`        ${why.get(d.name)}`);
}
// --- 패키지 합산 -----------------------------------------------------------
// 지금까지는 단독 행만 봤다. 구성품을 더하는 경로(totalPriceFor)는 검사 밖이었고,
// 실제로 구성품 초기값이 그 문으로 들어왔다(코덱스 v8 PACKAGE_SEED_RANKING_DIVERGENCE).
const casesDoc = fs.existsSync(casesPath) ? JSON.parse(fs.readFileSync(casesPath, 'utf8')) : {};
const items = JSON.parse(fs.readFileSync(path.join(BASE, 'data/items.json'), 'utf8')).items
  .concat(casesDoc.packageCases || []);
const fullIdx = { byId: new Map(), byName: new Map(), skippedById: new Map(), skippedByName: new Map() };
for (const row of prices) {
  fullIdx.byName.set(nk(row.itemName), row);
  for (const a of (row.aliases || [])) if (!fullIdx.byName.has(nk(a))) fullIdx.byName.set(nk(a), row);
}
const auditByKey = new Map(audit.rows.map(r => [nk(r.itemName), r]));
const pkgGap = [];
let pkgChecked = 0;
for (const item of items) {
  const comps = item.components || [];
  if (!comps.length || item.referenceOnly) continue;
  pkgChecked++;
  const js = roundLikeApp(mod.totalPriceFor(item, fullIdx).meso);
  // price_audit.approx_ranking 과 같은 식: 구성품의 calcAdoptedMeso x 수량
  const py = roundLikeApp(comps.reduce((sum, c) =>
    sum + ((auditByKey.get(nk(c.name)) || {}).calcAdoptedMeso || 0) * (c.quantity || 1), 0));
  if (js !== py) pkgGap.push({ name: item.name, js, py, comps: comps.length });
}
console.log(`  패키지 합산 불일치 ${pkgGap.length}개 (검사 ${pkgChecked}개)`);
for (const d of pkgGap.slice(0, 20)) {
  console.log(`    ${d.name.slice(0, 30).padEnd(30)} 계산기 ${fmt(d.js).padStart(9)} · 감사 ${fmt(d.py).padStart(9)}  구성품 ${d.comps}개`);
}
// --- 조사 목록 (문서 6절) ----------------------------------------------------
// 조사 목록에서 빠진 행은 낮은 옛 값이 그대로 남아 계속 판매가를 누른다. 감사가 만든 목록 안에서만 살피면 통째로 빠진 행을
// 놓친다. 그래서 계산기의 판매 상태와 판매가로 목록을 따로 만들어, 행·대역·축과 81위 이하 표본의 차례까지 맞춰 본다.
// 대역의 기한과 축은 감사에서 가져오지 않고 문서에 적힌 대로 적는다(6절 표, 휴지기는 10절).
const band = (label, days, ...axes) => ({ label, days, axes });
const RANK_BANDS = [[20, band('20위 이내', 3, 'listing', 'market')], [40, band('40위 이내', 7, 'listing', 'market')],
                    [80, band('80위 이내', 21, 'listing')]];
const NEW_BAND = band('신규·미조회', 0, 'listing', 'market'), CREDIT_BAND = band('크레딧샵', 7, 'listing', 'market');
const RESTING_BAND = band('휴지기', 30, 'listing'), RESTING_TOP = 40;
const SAMPLE_KEPT = 60;   // 감사 결과에는 표본 후보를 오래된 것부터 이만큼만 적는다
const itemsDoc = JSON.parse(fs.readFileSync(path.join(BASE, 'data/items.json'), 'utf8'));
const itemNames = new Set(itemsDoc.items.map(item => nk(item.name)));
const soldItems = itemsDoc.items.filter(item => !item.referenceOnly);
const creditShop = JSON.parse(fs.readFileSync(path.join(BASE, 'data/credit-shop.json'), 'utf8')).items;
const discount = 1 - (itemsDoc.settings.discountRate || 0) / 100;

// 그때 크레딧샵에서만 파는 상품. 정규화한 이름 → 이름
const creditOnlyAt = ms => new Map(creditShop.filter(entry => {
  if (!(entry.credits > 0) || itemNames.has(nk(entry.name))) return false;
  if (!('startAt' in entry || 'endAt' in entry)) return true;
  const span = mod.windowSpan(entry, false);
  return Boolean(span && span[0]) && span[0] <= ms && ms <= span[1];
}).map(entry => [nk(entry.name), entry.name]));
// 그런 상품은 원장에 행이 없어도 첫 조회를 해야 하므로 빈 행을 붙인다.
const withCreditRows = (rows, ms) => {
  const known = new Set(rows.flatMap(row => [row.itemName, ...(row.aliases || [])]).map(nk));
  return rows.concat([...creditOnlyAt(ms)].filter(([key]) => !known.has(key)).map(([, itemName]) => ({ itemName, status: 'unverified' })));
};

function surveyList(ms, ledger) {
  Date.now = () => ms;
  const creditOnly = creditOnlyAt(ms), rows = withCreditRows(ledger, ms), index = mod.indexFor(rows);
  const daysSince = value => { const at = mod.windowBound(value); return at ? (ms - at) / 86400000 : null; };
  const feeds = item => feedNames(item).map(name => index.byName.get(nk(name))?.itemName);
  const status = new Map(soldItems.map(item => [item, mod.saleStatus(item)]));
  const onSale = item => ['on', 'always'].includes(status.get(item));
  // 감사의 approx_ranking 과 같은 근사식(캐시 ÷ 판매가)이다. 값이 같으면 상품 목록의 차례를 따른다.
  const ranking = pick => soldItems.filter(pick)
    .map(item => ({ ...item, item, listingPrice: mod.totalPriceFor(item, index) }))
    .filter(row => !mod.hasNoPriceEvidence(row) && !mod.isThinListingRow(row))
    .map(row => ({ item: row.item, won: (row.cashPrice || 0) * discount / (row.listingPrice.meso / 1e8) }))
    .sort((a, b) => a.won - b.won).map(row => row.item);
  const best = new Map();   // 행 → 그 행이 들어가는 상품 가운데 가장 높은 순위
  ranking(onSale).forEach((item, i) => feeds(item).forEach(name => { if (!best.has(name)) best.set(name, i + 1); }));
  const backed = new Set(soldItems.filter(onSale).flatMap(feeds));
  const resting = new Set(ranking(item => onSale(item) || status.get(item) === 'resting').slice(0, RESTING_TOP)
    .filter(item => status.get(item) === 'resting').flatMap(feeds));

  const list = new Map(), bands = new Map(), sample = [];
  let marketAdded = 0;      // 매물만 보는 대역인데 시세도 보게 된 행
  for (const row of rows) {
    const name = row.itemName, rank = best.get(name), price = mod.priceFor({ name }, index);
    const priced = !mod.hasNoPriceEvidence({ name, listingPrice: price });
    // 낮은 쪽이 판매가다(4절). 매물이 없거나 시세가 더 낮으면 시세가 판매가를 정한 행이다.
    const byMarket = priced && price.marketHistoryMeso > 0 && !(price.listingMeso > 0 && price.listingMeso <= price.marketHistoryMeso);
    const listing = daysSince(row.updatedAt || row.collectedAt);
    const sold = daysSince(row.marketPriceAt || row.marketHistoryCollectedAt);
    const seen = daysSince(row.marketHistoryCollectedAt || row.marketPriceAt);
    let mine = backed.has(name) && !priced ? NEW_BAND : RANK_BANDS.find(([cap]) => rank <= cap)?.[1];
    if (creditOnly.has(nk(name)) && !(mine?.days <= CREDIT_BAND.days)) mine = CREDIT_BAND;
    if (!mine && resting.has(name)) mine = RESTING_BAND;
    if (!mine) {
      if (backed.has(name)) sample.push({ name, axis: byMarket ? 'market' : 'listing', age: (byMarket ? seen : listing) ?? 999 });
      continue;
    }
    bands.set(name, mine);
    const ages = mine.axes.map(axis => [axis, axis === 'listing' ? listing : sold]);
    if (byMarket && !mine.axes.includes('market')) ages.push(['market', seen]);
    const due = ages.filter(([, age]) => age === null || age >= mine.days).map(([axis]) => axis);
    if (due.length) list.set(name, `${mine.label} ${due.join('·')}`);
    if (due.length && !mine.axes.includes('market') && due.includes('market')) marketAdded++;
  }
  sample.sort((a, b) => b.age - a.age);
  return { list, bands, sample: sample.slice(0, SAMPLE_KEPT).map(d => `${d.name} ${d.axis}`), marketAdded };
}

// 지금 원장만 보면 기한이 안 된 행과 기한 자체는 확인되지 않고, 오늘 날짜나 조사 결과에 따라 비는 대역도 생긴다. 그래서 조사 결과를
// 쓰지 않는 원장을 따로 만들어 함께 본다. 상품에 들어가는 이름마다 한 행씩 두고 값·매물 수·날짜를 모두 정해 준다.
const DAY = 86400000, isoAt = ms => new Date(ms).toISOString();
const feedNames = item => (item.components?.length ? item.components.map(c => c.name) : [item.name]);
const distinct = names => [...new Map(names.map(name => [nk(name), name])).values()];
const sellingAt = ms => { Date.now = () => ms; return soldItems.filter(item => ['on', 'always'].includes(mod.saleStatus(item))); };

function madeLedgers(when, ms) {
  const names = distinct([...soldItems.flatMap(feedNames), ...creditOnlyAt(ms).values()]);
  // 단독 상품 셋에 하나는 매물 한 건뿐이고 시세는 조사한 적이 없다. 저매물이라 순위에서 빠져야 한다(5절).
  const alone = new Set(soldItems.filter(item => !item.components?.length).map(item => nk(item.name)));
  const thin = new Set(names.filter(name => alone.has(nk(name))).filter((_, i) => i % 3 === 0));
  const byMarket = new Set();   // 시세가 판매가를 정하는 행. 나머지는 매물이 정한다. 어느 쪽이든 판매가는 같다
  // daysFor(이름, 행 번호) 는 [매물을 조사한 날, 시세를 조사한 날, 마지막으로 팔린 날] 이 며칠 전인지다.
  const made = daysFor => names.map((itemName, i) => {
    const [listing, seen, sold] = daysFor(itemName, i).map(days => isoAt(ms - days * DAY));
    const meso = 1e8 + i * 37 % 101 * 1e7, market = byMarket.has(itemName);
    if (thin.has(itemName)) return { itemName, status: 'ok', updatedAt: listing, resultCount: 1, listingLowestMeso: meso };
    return { itemName, status: 'ok', updatedAt: listing, resultCount: 9, listingLowestMeso: market ? meso * 2 : meso,
             marketHistoryStatus: 'verified', marketPriceBasis: 'recentSale', marketHistoryCollectedAt: seen, marketPriceAt: sold,
             marketPriceMeso: market ? meso : meso * 2 };
  });
  // 며칠 됐는지를 행마다 달리해서 표본의 차례도 갈리게 한다.
  const longAgo = (name, i) => [60 + i * 37 % 101, 60 + i * 61 % 97, 60 + i * 61 % 97 + i * 29 % 31];
  // 순위는 판매가로만 정해진다. 대역을 먼저 알아낸 뒤, 대역마다 시세가 정한 행과 매물이 정한 행을 번갈아 둔다.
  const { bands } = surveyList(ms, made(longAgo)), turns = new Map();
  for (const name of names.filter(n => !thin.has(n))) {
    const turn = turns.get(bands.get(name)) || 0;
    turns.set(bands.get(name), turn + 1);
    if (turn % 2 === 0) byMarket.add(name);
  }
  const overdue = made(longAgo);
  // 행마다 자기 대역의 기한 바로 앞뒤에 놓는다. 매물·시세·팔린 날 가운데 하나만 기한이 되게 해서 축마다 어느 날로 세는지 가린다.
  const around = (...reached) => made(name => reached.map(hit => (bands.get(name)?.days ?? 60) - (hit ? 0 : .5)));
  const early = around(0, 0, 0);
  // 빈 곳이 있는 원장. 값이 없는 행 둘(한 번도 조사하지 않은 것, 방금 조사했는데 매물도 체결도 없는 것)은 기한이 0일이라 둘 다 올라야 한다.
  // 크레딧샵에서만 파는 상품은 행이 없어도 첫 조회를 해야 한다. 나머지 행은 날짜를 아예 안 적거나, 매물·시세의 날짜를 하나씩만 적는다.
  const [never, nothing] = distinct(sellingAt(ms).flatMap(feedNames)).map(nk), credit = creditOnlyAt(ms);
  const patchy = early.filter(row => !credit.has(nk(row.itemName))).map((row, i) => {
    const { itemName, updatedAt, marketHistoryCollectedAt, marketPriceAt, ...rest } = row;
    if (nk(itemName) === never) return { itemName, status: 'unverified' };
    if (nk(itemName) === nothing) return { itemName, status: 'no_listing', resultCount: 0, updatedAt: isoAt(ms),
                                           marketHistoryStatus: 'no_sales', marketHistoryCollectedAt: isoAt(ms) };
    return { itemName, ...rest, ...[{}, { collectedAt: updatedAt, marketHistoryCollectedAt }, { updatedAt, marketPriceAt }][i % 3] };
  });
  return Object.entries({
    '모두 기한 지남': overdue, '기한 반나절 전': early, '빈 곳이 있음': patchy,
    '매물만 기한이 됨': around(1, 0, 0), '시세 조사만 기한이 됨': around(0, 1, 0), '팔린 날만 기한이 됨': around(0, 0, 1),
  }).map(([what, rows]) => [`${when}·${what}`, ms, rows]);
}

// 상품이 가장 많이 팔리는 때와 판매가 모두 끝난 때에 놓는다.
const saleText = JSON.stringify([appCollections, itemsDoc.items]);
const saleTimes = field => [...saleText.matchAll(new RegExp(`"${field}":"([^"]+)"`, 'g'))].map(m => mod.windowBound(m[1])).filter(Boolean);
const openMs = [pinnedMs, ...saleTimes('startAt')].map(ms => [sellingAt(ms).length, ms]).sort((a, b) => b[0] - a[0] || b[1] - a[1])[0][1];
const endedMs = Math.max(pinnedMs, ...saleTimes('endAt')) + DAY;
const places = [['판매 중', openMs], ['판매가 끝난 때', endedMs]];
const creditStart = creditShop.filter(entry => entry.credits > 0 && !itemNames.has(nk(entry.name)))
  .map(entry => mod.windowSpan(entry, false)?.[0]).find(Boolean);
if (!creditOnlyAt(openMs).size && creditStart) places.push(['크레딧샵 판매 중', creditStart]);

const moments = [['지금', pinnedMs, prices],
  ['지금 원장·60일 뒤', openMs, prices.map(row => ({ ...row, ...Object.fromEntries(['updatedAt', 'collectedAt', 'marketPriceAt', 'marketHistoryCollectedAt']
    .filter(field => row[field]).map(field => [field, isoAt(openMs - 60 * DAY)])) }))],
  ...places.flatMap(([when, ms]) => madeLedgers(when, ms))];

const queueGap = [], bandRows = {};
let sampled = 0, marketAdded = 0;
for (const [when, ms, rows] of moments) {
  const theirs = rows === prices ? audit
    : runAudit(new Date(ms + 9 * 3600000).toISOString().slice(0, 10), new Date(ms).toISOString(), rows);
  const mine = surveyList(ms, rows);
  const theirList = new Map(theirs.verificationQueue.map(q => [q.itemName, `${q.band} ${q.axes.join('·')}`]));
  if (theirList.size !== theirs.verificationQueue.length) queueGap.push(`${when}: 감사 목록에 같은 행이 두 번 있다`);
  for (const name of new Set([...mine.list.keys(), ...theirList.keys()])) {
    const a = mine.list.get(name) || '없음', b = theirList.get(name) || '없음';
    if (a !== b) queueGap.push(`${when}: ${name} 계산기 [${a}] · 감사 [${b}]`);
  }
  const theirSample = theirs.dormantRows.map(d => `${d.itemName} ${d.axis}`);
  for (let i = 0; i < Math.max(mine.sample.length, theirSample.length); i++) {
    if (mine.sample[i] !== theirSample[i]) queueGap.push(`${when}: 표본 ${i + 1}번째 계산기 [${mine.sample[i] || '없음'}] · 감사 [${theirSample[i] || '없음'}]`);
  }
  for (const how of mine.list.values()) { const label = how.slice(0, how.lastIndexOf(' ')); bandRows[label] = (bandRows[label] || 0) + 1; }
  sampled += mine.sample.length; marketAdded += mine.marketAdded;
}
Date.now = () => pinnedMs;
console.log(`  조사 목록이 계산기로 따로 만든 것과 다른 곳 ${queueGap.length}개 (원장 ${moments.length}벌)`);
console.log(`    맞춰 본 행: ${Object.entries(bandRows).map(([label, count]) => `${label} ${count}`).join(' · ')} · 81위 이하 표본 ${sampled}. 매물만 보는 대역에서 시세도 보는 행 ${marketAdded}`);
for (const line of queueGap.slice(0, 20)) console.log(`    ${line}`);
if (queueGap.length > 20) console.log(`    ... ${queueGap.length - 20}곳 더`);
// --- 판매 상태 --------------------------------------------------------------
// 상품 전부: 계산기 saleStatus 와 감사 itemStatus 를 같은 순간에서 맞춘다.
const auditStatus = new Map((audit.itemStatus || []).map(r => [r.name, r]));
const saleIdx = mod.indexFor(pricesDoc.prices);
const awaitingGap = [];
function checkAwaiting(name, item, index, result, expect) {
  const js = mod.awaitingSalePrice(item, index);
  const py = result?.awaitingSalePrice;
  if (js !== py || (expect !== undefined && js !== expect)) awaitingGap.push({ name, js, py, expect });
}
const saleGap = [];
for (const item of JSON.parse(fs.readFileSync(path.join(BASE, 'data/items.json'), 'utf8')).items) {
  const js = mod.saleStatus(item);
  const result = auditStatus.get(item.name);
  checkAwaiting(item.name, item, saleIdx, result);
  const py = result?.status;
  if (js !== py) saleGap.push({ name: item.name, js, py });
}
// 합성 사례: 사례마다 자기 시각·자기 컬렉션으로 두 구현을 돌리고, 기대값도 본다.
const saleCases = (casesDoc.saleCases || []);
const saleCaseGap = [], saleExpectGap = [];
if (saleCases.length) {
  let pyOut;
  try {
    pyOut = JSON.parse(execFileSync('python', [path.join(__dirname, 'price_audit.py'),
      '--sale-cases', '-'], { input: JSON.stringify(saleCases), env: PY_ENV }).toString('utf8'));
  } catch (e) {
    console.error('price_audit.py --sale-cases 실패:', e.message);
    process.exit(2);
  }
  const pyByName = new Map(pyOut.map(r => [r.name, r]));
  for (const c of saleCases) {
    const at = new Date(c.now).getTime();
    Date.now = () => at;
    mod.setCollections('collections' in c ? c.collections : appCollections);
    let js;
    try { js = mod.saleStatus(c.item); } catch (e) { js = 'THROW:' + e.message; }
    const result = pyByName.get(c.name);
    checkAwaiting(c.name, c.item, mod.indexFor(c.prices || []), result, c.expectAwaiting);
    const py = result?.status;
    if (js !== py) saleCaseGap.push({ name: c.name, js, py });
    if (c.expect && js !== c.expect) saleExpectGap.push({ name: c.name, expect: c.expect, got: js });
  }
  Date.now = () => pinnedMs;
  mod.setCollections(appCollections);
}
console.log(`  괴리율 불일치 ${gapRateGap.length}행`);
for (const d of gapRateGap.slice(0, 20)) {
  console.log(`    ${d.name.slice(0, 30).padEnd(30)} 계산기 ${d.jsGap.toFixed(2)}% · 감사 ${d.pyGap.toFixed(2)}%  [${d.grade}]`);
}
console.log(`  판매 상태 불일치 ${saleGap.length}개 (상품 ${auditStatus.size}개)`);
for (const d of saleGap.slice(0, 20)) console.log(`    ${d.name.slice(0, 30).padEnd(30)} 계산기 ${d.js} · 감사 ${d.py}`);
console.log(`  판매 상태 사례 불일치 ${saleCaseGap.length}개 · 기대와 다름 ${saleExpectGap.length}개 (사례 ${saleCases.length}개)`);
console.log(`  가격 확인 전 판정 불일치 ${awaitingGap.length}개 (기대값 있는 사례 ${saleCases.filter(c => 'expectAwaiting' in c).length}개)`);
for (const d of awaitingGap) console.log(`    ${d.name} 계산기 ${d.js} · 감사 ${d.py} · 기대 ${d.expect}`);
for (const d of saleCaseGap) {
  console.log(`    ${d.name.slice(0, 30).padEnd(30)} 계산기 ${d.js} · 감사 ${d.py}`);
  const c = saleCases.find(x => x.name === d.name);
  if (c && c.why) console.log(`        ${c.why}`);
}
for (const d of saleExpectGap) console.log(`    ${d.name.slice(0, 30).padEnd(30)} 기대 ${d.expect} · 실제 ${d.got}`);
console.log(`  순위 가능 여부 불일치 ${rankGap.length}행`);
for (const d of rankGap.slice(0, 20)) {
  console.log(`    ${d.name.slice(0, 30).padEnd(30)} 계산기 ${d.jsRankable}(${d.source}) · 감사 ${d.pyRankable}  [${d.grade}]`);
  if (why.has(d.name)) console.log(`        ${why.get(d.name)}`);
}
console.log(`  저매물인데 등급이 D 가 아닌 행 ${gradeGap.length}행`);
for (const d of gradeGap.slice(0, 20)) {
  console.log(`    ${d.name.slice(0, 30).padEnd(30)} [${d.grade}] ${d.reason}`);
}
// 검사할 것이 없으면 통과가 아니다. 사례나 기대값이 통째로 빠져도 조용히 지나가지 않게 한다.
const spikeWants = [...expected.values()].filter(w => 'spike' in w).map(w => w.spike);
const emptyChecks = Object.entries({
  '원장 대조': checked, '기대값 있는 사례': expected.size,
  '급변이어야 하는 사례': spikeWants.filter(Boolean).length, '급변이 아니어야 하는 사례': spikeWants.filter(v => !v).length,
  ...Object.fromEntries([...RANK_BANDS.map(([, b]) => b), NEW_BAND, RESTING_BAND, ...(moments.some(([, ms]) => creditOnlyAt(ms).size) ? [CREDIT_BAND] : [])]
    .map(b => [`조사 목록 ${b.label}`, bandRows[b.label]])),
  '81위 이하 표본': sampled, '매물만 보는 대역에서 시세도 보는 행': marketAdded,
  '패키지': pkgChecked, '상품': auditStatus.size,
  '판매 상태 사례': saleCases.filter(c => c.expect).length, '가격 확인 전 사례': saleCases.filter(c => 'expectAwaiting' in c).length,
}).filter(([, count]) => !count).map(([name]) => name);
console.log(`  검사할 것이 하나도 없던 항목 ${emptyChecks.length}개${emptyChecks.length ? ' ' + emptyChecks.join(', ') : ''}`);
process.exitCode = (missingRows.length || emptyChecks.length || valueGap.length || thinGap.length || gradeGap.length
                    || rankGap.length || pkgGap.length
                    || saleGap.length || saleCaseGap.length || saleExpectGap.length || awaitingGap.length
                    || gapRateGap.length || expectGap.length || queueGap.length) ? 1 : 0;
