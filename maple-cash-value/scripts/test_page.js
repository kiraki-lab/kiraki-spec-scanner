/**
 * 계산기 화면을 Playwright(Chromium)로 띄워 누르면서 확인한다.
 *
 *   node scripts/test_page.js
 *
 * - maple-cash-value 폴더를 이 스크립트가 직접 내주고 끝나면 내린다.
 * - 판매 기간과 낡은 값 판정이 오늘 날짜로 바뀌므로 페이지 시계를 가격 원장의
 *   generatedAt 으로 못박고, 시간대도 KST 로 고정한다. 같은 커밋이면 언제 돌려도 같다.
 * - 구글 시트 시세와 웹 글꼴은 밖에서 바뀌므로 가짜 응답으로 막는다.
 */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const BASE = path.dirname(__dirname);
const auction = JSON.parse(fs.readFileSync(path.join(BASE, 'data', 'auction-prices.json'), 'utf8'));
const PINNED_AT = new Date(auction.generatedAt || auction.updatedAt);
assert.ok(!Number.isNaN(PINNED_AT.getTime()), 'auction-prices.json 에 generatedAt 이 없다');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

// 창 여러 개가 한꺼번에 읽는다. python 의 http.server 는 그때 연결을 거절해서 쓰지 않는다.
function startServer() {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://127.0.0.1');
    const file = path.join(BASE, decodeURIComponent(pathname), pathname.endsWith('/') ? 'index.html' : '');
    fs.readFile(file, (error, body) => {
      response.writeHead(error ? 404 : 200, { 'Content-Type': `${TYPES[path.extname(file)] || 'application/octet-stream'}; charset=utf-8` });
      response.end(error ? '' : body);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/`, stop: () => server.close() }));
  });
}

async function openPage(browser, url, viewport, { blockHistory = null, at = PINNED_AT } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  // 시트 시세는 응답 처리기를 바로 불러 '실패'로 끝낸다. 6초 대기도, 값 변동도 없다.
  await context.route(/docs\.google\.com/, route => {
    const handler = new URL(route.request().url()).searchParams.get('tqx')?.split(':')[1] || '';
    route.fulfill({ contentType: 'text/javascript', body: /^[\w$]+$/.test(handler) ? `${handler}({status:'error'});` : '' });
  });
  await context.route(/fonts\.(googleapis|gstatic)\.com/, route => route.fulfill({ contentType: 'text/css', body: '' }));
  // 그래프 파일을 못 읽는 경우: 'abort' = 네트워크 실패, 'broken' = 깨진 내용.
  if (blockHistory === 'abort') await context.route(/price-history\.json/, route => route.abort());
  if (blockHistory === 'broken') await context.route(/price-history\.json/, route => route.fulfill({ contentType: 'application/json', body: '{not json' }));
  const page = await context.newPage();
  const errors = [];
  const historyRequests = [];
  page.on('request', request => { if (request.url().includes('price-history.json')) historyRequests.push(request.url()); });
  page.on('console', message => {
    if (message.type() !== 'error') return;
    // 막은 파일을 브라우저가 '불러오기 실패'로 찍는 것은 페이지 오류가 아니다.
    if (blockHistory && message.location().url.includes('price-history.json')) return;
    errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(at);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#rank-rows .list-row');
  return { context, page, errors, historyRequests };
}

async function snapshot(page) {
  const shot = await page.evaluate(() => window.kirakiSnapshot());
  delete shot.takenAt;
  return shot;
}

// 팔린 건수는 앱의 계산을 거치지 않고 가격 원장에서 바로 읽어 화면과 견준다.
const itemsDoc = JSON.parse(fs.readFileSync(path.join(BASE, 'data', 'items.json'), 'utf8'));
const keyOf = value => String(value || '').replace(/\s+/g, '').toLowerCase();
const ledger = new Map();
for (const row of auction.prices) {
  for (const name of [row.itemName, row.name, row.query, ...(row.aliases || [])]) if (name) ledger.set(keyOf(name), row);
}
const piecesOf = name => (itemsDoc.items.find(item => item.name === name)?.components || [])
  .map(piece => (typeof piece === 'string' ? { name: piece } : piece))
  .map(piece => ({ name: piece.name, quantity: piece.quantity || 1 }));
const dayWords = value => {
  const kst = new Date(new Date(value).getTime() + 9 * 3600000);
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
};
const historyDoc = JSON.parse(fs.readFileSync(path.join(BASE, 'data', 'price-history.json'), 'utf8'));
const [dKey, , , sKey] = historyDoc.fields;
// 앱의 chartPoints 와 같게 중앙값의 3배 밖 점은 뺀다(튀는 체결 하나가 축을 망치지 않게). 마지막 점은 지금 값이라 남긴다.
const salePoints = name => {
  const points = (historyDoc.items[name] || []).filter(point => point[sKey] > 0);
  const sorted = points.map(point => point[sKey]).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return points.filter((point, index) => index === points.length - 1 || (point[sKey] <= median * 3 && point[sKey] >= median / 3));
};

const DAY_MS = 86400000;
const surveyedLater = (at, now) => now - new Date(at) > 14 * DAY_MS;
const eok = meso => `${(Math.round(meso / 1e6) / 100).toFixed(2)}억`;
const won = value => `${Math.round(value).toLocaleString('ko-KR')}원`;
const countWords = count => (count >= 500 ? '500건 이상' : `${count.toLocaleString('ko-KR')}건`);
// 시세 탭을 조회했으면 건수(0건 포함), 아직이면 null.
function soldCount(name) {
  const row = ledger.get(keyOf(name));
  if (!row?.marketHistoryCollectedAt) return null;
  return row.marketHistoryStatus === 'no_sales' ? 0 : row.marketHistorySaleCount || null;
}
function soldText(name, now = PINNED_AT) {
  const count = soldCount(name);
  if (count === null) return '팔린 기록 확인 전';
  const at = ledger.get(keyOf(name)).marketHistoryCollectedAt;
  return `3개월 ${count ? `${countWords(count)} 팔림` : '동안 안 팔림'}${surveyedLater(at, now) ? ` (${dayWords(at)} 조사)` : ''}`;
}
const isPackage = name => String(itemsDoc.items.find(item => item.name === name)?.category || '').startsWith('패키지');
// 단품은 자기 이름, 같은 물건 묶음은 그 물건, 패키지는 가장 비싼 물건.
const mainPiece = row => row.topPart?.name || piecesOf(row.name)[0]?.name || row.name;
const rowNote = (row, now) => `${row.topPart ? '가장 비싼 물건 ' : ''}${soldText(mainPiece(row), now)}`;
// 3개월에 200건 이상 팔린 단품 가운데 가장 싼 것. 조사한 지 30일이 넘은 것은 빼고, 모두 넘었으면 마지막 조사부터 거꾸로 30일을 본다.
const MONTH_MS = 30 * DAY_MS;
const oftenAt = row => new Date(ledger.get(keyOf(mainPiece(row))).marketHistoryCollectedAt).getTime();
const isOften = row => !isPackage(row.name) && !row.topPart && soldCount(mainPiece(row)) >= 200;
function expectedOften(rows, now = PINNED_AT) {
  const often = rows.filter(isOften);
  return often.find(row => now - oftenAt(row) <= MONTH_MS)
    || often.find(row => Math.max(...often.map(oftenAt)) - oftenAt(row) <= MONTH_MS);
}

// 묶음을 동시에 돌려도 결과는 늘 같은 순서로 찍는다.
function resultsGroup() {
  const lines = [];
  const check = async (name, fn) => {
    try {
      await fn();
      lines.push(`  통과  ${name}`);
    } catch (error) {
      lines.push(`  실패  ${name}\n        ${String(error.message).split('\n').join('\n        ')}`);
      process.exitCode = 1;
    }
  };
  return { lines, check };
}
const results = [];

(async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    const { lines, check } = resultsGroup();
    results.push(lines);
    const { context, page, errors } = await openPage(browser, server.url, { width: 1280, height: 900 });
    const initial = await snapshot(page);

    await check('페이지가 콘솔 오류 없이 뜬다', async () => {
      assert.deepStrictEqual(errors, []);
      assert.strictEqual(await page.evaluate(() => Date.now()), PINNED_AT.getTime(), '페이지 시계가 고정되지 않았다');
      assert.ok(initial.rows.length > 0, '순위에 오른 상품이 하나도 없다');
    });

    await check('순위 줄 수가 kirakiSnapshot().rows 와 같다', async () => {
      const more = page.locator('#rank-more');
      if (await more.isVisible()) await more.click();
      const names = await page.locator('#rank-rows .list-row .item-name').allTextContents();
      assert.strictEqual(names.length, initial.rows.length);
      assert.deepStrictEqual(names, initial.rows.map(row => row.name));
    });

    await check('크레딧 토글을 켜고 끄면 스냅숏이 처음과 같아진다', async () => {
      const toggle = page.locator('label.switch', { has: page.locator('#credit-toggle') });
      await toggle.click();
      const on = await snapshot(page);
      assert.strictEqual(on.settings.useCredit, true, '켰는데 useCredit 이 true 가 아니다');
      await toggle.click();
      assert.deepStrictEqual(await snapshot(page), initial);
    });

    await check('판매가를 고치고 되돌리면 스냅숏이 처음과 같아진다', async () => {
      const target = initial.rows.find(row => !row.components && row.adoptedMeso > 0);
      assert.ok(target, '판매가를 고칠 단품이 없다');
      const row = page.locator('#rank-rows .list-row').filter({ has: page.locator('.item-name', { hasText: new RegExp(`^${target.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first();
      await row.locator('.list-row-main').click();
      const input = row.locator('.sale-editor-input');
      const changed = Math.round(target.adoptedMeso * 2 / 1e6) / 100;
      await input.fill(String(changed));
      await row.locator('.sale-editor-save').click();
      const edited = (await snapshot(page)).rows.find(item => item.name === target.name);
      assert.ok(edited, `${target.name} 이 고친 뒤 스냅숏에서 사라졌다`);
      assert.notStrictEqual(edited.adoptedMeso, target.adoptedMeso, '고친 판매가가 계산에 들어가지 않았다');
      await page.locator(`button[data-sale-price-reset]`).click();
      assert.deepStrictEqual(await snapshot(page), initial);
      await page.locator('#rank-rows .list-row-main[aria-expanded="true"]').click();
    });

    await check('줄마다 적힌 팔린 건수가 가격 원장과 같다', async () => {
      const notes = await page.locator('#rank-rows .list-row').evaluateAll(rows => rows.map(row => row.querySelector('.row-sales')?.textContent ?? ''));
      assert.deepStrictEqual(notes, initial.rows.map(row => rowNote(row)));
    });

    await check('결론은 가장 싼 상품과 200건 넘게 팔린 단품 중 가장 싼 상품이고 몫·건수가 맞는다', async () => {
      const first = initial.rows[0];
      assert.strictEqual(await page.locator('.verdict-name').textContent(), first.name);
      assert.strictEqual(await page.locator('.verdict-won').textContent(), won(first.wonPerEok));
      const { topPart: top } = first;
      const quantity = top && piecesOf(first.name).find(piece => piece.name === top.name).quantity;
      assert.strictEqual(await page.locator('.verdict-sales').textContent(), top
        ? `${top.name}${quantity > 1 ? ` ×${quantity}가` : ' 한 개가'} 값의 ${Math.round(top.adoptedMeso * quantity / first.adoptedMeso * 100)}% · ${soldText(top.name)}`
        : soldText(mainPiece(first)));
      const often = expectedOften(initial.rows);
      assert.ok(often && often !== first, '흰 카드에 올릴 단품이 없다');
      assert.strictEqual(await page.locator('.often-name').textContent(), often.name);
      assert.strictEqual(await page.locator('.often-won').textContent(), won(often.wonPerEok));
      assert.strictEqual(await page.locator('.often-unit').textContent(), '1억 메소당');
      assert.strictEqual(await page.locator('.often-meta').textContent(), soldText(mainPiece(often)));
      assert.strictEqual(initial.often.name, often.name);
      assert.strictEqual(initial.often.saleCount3m, soldCount(mainPiece(often)));
      // 누르면 단품 목록에서 그 줄이 펼쳐져 화면에 들어온다.
      await page.click('.often');
      const row = page.locator('#rank-rows .list-row', { has: page.locator('[aria-expanded="true"]') });
      assert.strictEqual(await row.count(), 1);
      assert.strictEqual(await row.locator('.item-name').textContent(), often.name);
      const box = await row.boundingBox();
      assert.ok(box.y > -5 && box.y < 900, `펼친 줄이 화면 밖(${box.y})에 있다`);
      await row.locator('.list-row-main').click();
    });

    await check('전체·단품·패키지를 골라도 번호는 전체 순위 그대로다', async () => {
      const shown = () => page.locator('#rank-rows .list-row').evaluateAll(rows => rows.map(row => [Number(row.querySelector('.rank').textContent), row.querySelector('.item-name').textContent]));
      const count = async kind => Number(await page.locator(`button[data-rank-kind="${kind}"] em`).textContent());
      assert.strictEqual(await count('all'), initial.rows.length);
      assert.strictEqual(await count('single') + await count('package'), initial.rows.length);
      const seen = [];
      for (const kind of ['single', 'package']) {
        await page.click(`button[data-rank-kind="${kind}"]`);
        const more = page.locator('#rank-more');
        if (await more.isVisible()) await more.click();
        const rows = await shown();
        assert.strictEqual(rows.length, await count(kind));
        assert.ok(rows.every(([rank, name]) => initial.rows[rank - 1].name === name), '번호가 전체 순위와 다르다');
        assert.ok(await page.locator('#rank-kind-note').isVisible());
        seen.push(...rows.map(([rank]) => rank));
      }
      assert.strictEqual(new Set(seen).size, initial.rows.length, '어느 쪽에도 없거나 양쪽에 다 있는 상품이 있다');
      await page.click('button[data-rank-kind="all"]');
      assert.ok(await page.locator('#rank-kind-note').isHidden());
      assert.deepStrictEqual(await snapshot(page), initial);
    });

    await check('메소마켓 값을 넣으면 고른 할인율로 바꿔 더 싼 상품 수와 구분 줄을 보여 준다', async () => {
      const point = 2300;
      await page.fill('#meso-market-point', String(point));
      const showAll = async () => {
        const more = page.locator('#rank-more');
        if (await more.isVisible() && !/상위/.test(await more.textContent())) await more.click();
      };
      for (const discount of [Number(initial.settings.discountRate), 8.5, 0]) {
        await page.click(`button[data-discount="${discount}"]`);
        const market = point * (1 - discount / 100);
        const { rows } = await snapshot(page);
        const cheaper = rows.filter(row => row.wonPerEok < market);
        assert.strictEqual(await page.locator('#meso-market-won').textContent(), won(market), `할인 ${discount}%`);
        assert.strictEqual(await page.locator('#meso-market-count').textContent(), `이보다 싼 상품 ${cheaper.length}개`);
        for (const [kind, size] of [['single', cheaper.filter(row => !isPackage(row.name)).length], ['package', cheaper.filter(row => isPackage(row.name)).length], ['all', cheaper.length]]) {
          await page.click(`button[data-rank-kind="${kind}"]`);
          await showAll();
          const place = await page.locator('#rank-rows > li').evaluateAll(list => list.findIndex(row => row.classList.contains('market-line')));
          const shown = await page.locator('#rank-rows .list-row').count();
          assert.strictEqual(place, size === shown ? -1 : size, `할인 ${discount}% ${kind}: 구분 줄이 더 싼 상품 바로 아래에 있지 않다`);
        }
      }
      // 크레딧은 양쪽에 똑같이 붙으므로 켜도 어느 쪽이 싼지는 그대로다.
      const plain = await page.locator('#meso-market-count').textContent();
      const toggle = page.locator('label.switch', { has: page.locator('#credit-toggle') });
      await toggle.click();
      assert.strictEqual(await page.locator('#meso-market-count').textContent(), `크레딧 포함 · ${plain}`);
      assert.ok((await snapshot(page)).mesoMarket.wonPerEok < point, '크레딧을 켰는데 메소마켓 값이 그대로다');
      await toggle.click();
      await page.click('#restore-defaults');
      const after = await snapshot(page);
      assert.deepStrictEqual(after.rows, initial.rows);
      assert.deepStrictEqual(after.mesoMarket, { point, wonPerEok: point * (1 - Number(initial.settings.discountRate) / 100) });
      await page.fill('#meso-market-point', '');
      assert.strictEqual(await page.locator('.market-line').count(), 0);
      assert.deepStrictEqual(await snapshot(page), initial);
    });

    await check('적던 판매가는 다른 물건을 적용해도 지워지지 않는다', async () => {
      const target = initial.rows.find(row => row.topPart?.lastSaleMeso);
      assert.ok(target, '팔린 기록이 있는 패키지가 없다');
      const row = page.locator('#rank-rows .list-row').filter({ has: page.getByText(target.name, { exact: true }) }).first();
      await row.locator('.list-row-main').click();
      const input = index => row.locator('.sale-editor-input').nth(index);
      const typed = index => row.locator('.sale-editor-row').nth(index).evaluate(el => el.classList.contains('is-typed'));
      assert.strictEqual(await typed(1), false);
      await input(1).fill('7.77');
      assert.strictEqual(await typed(1), true);
      await input(0).fill(String(Math.round(target.topPart.adoptedMeso * 3 / 1e6) / 100));
      await row.locator('.sale-editor-save').first().click();
      assert.notStrictEqual((await snapshot(page)).rows.find(entry => entry.name === target.name).adoptedMeso, target.adoptedMeso);
      assert.strictEqual(await row.locator('.part-name').first().evaluate(el => el.firstChild.textContent.trim()), target.topPart.name);
      assert.strictEqual(await row.locator('.is-part').first().locator('.is-low').count(), 0, '내가 고친 값과 견줘 낮게 팔렸다고 적었다');
      assert.strictEqual(await input(1).inputValue(), '7.77', '적용하지 않은 값이 지워졌다');
      assert.strictEqual(await typed(1), true);
      assert.strictEqual(await typed(0), false);
      await input(1).fill(await input(1).evaluate(el => el.defaultValue));
      assert.strictEqual(await typed(1), false);
      await row.locator('button[data-sale-price-reset]').click();
      assert.deepStrictEqual(await snapshot(page), initial);
      await page.locator('#rank-rows .list-row-main[aria-expanded="true"]').click();
    });

    await check('펼친 줄은 비싼 물건부터이고 매물·팔린 기록이 가격 원장과 같다', async () => {
      const opened = await page.evaluate(() => {
        const buttons = () => document.querySelectorAll('#rank-rows .list-row-main');
        for (let i = 0; i < buttons().length; i++) buttons()[i].click();
        const shown = [...document.querySelectorAll('#rank-rows .list-row')].map(row => ({
          name: row.querySelector('.item-name').textContent,
          text: row.querySelector('.row-detail').innerText,
          facts: Object.fromEntries([...row.querySelectorAll('.row-detail dl div')].map(line => [line.querySelector('dt').textContent, line.querySelector('dd').textContent])),
          parts: [...row.querySelectorAll('.is-part')].map(part => ({
            name: part.querySelector('.part-name').firstChild.textContent.trim(),
            top: Boolean(part.querySelector('.part-top')),
            share: part.querySelector('.part-share')?.textContent || '',
            value: Number(part.querySelector('.sale-editor-input').value),
            records: [...part.querySelectorAll('.part-record')].map(line => line.textContent),
            low: Boolean(part.querySelector('.part-record.is-low'))
          }))
        }));
        for (let i = 0; i < buttons().length; i++) buttons()[i].click();
        return shown;
      });
      assert.strictEqual(opened.length, initial.rows.length);
      opened.forEach((shown, index) => {
        const row = initial.rows[index];
        const pieces = new Map(piecesOf(row.name).map(piece => [piece.name, piece]));
        assert.ok(!/undefined|NaN|null|Invalid/.test(shown.text), `${row.name}: ${shown.text}`);
        assert.strictEqual(shown.parts.length, pieces.size, `${row.name}: 물건 수가 다르다`);
        if (!shown.parts.length) {
          const record = ledger.get(keyOf(row.name));
          const day = at => (surveyedLater(at, PINNED_AT) ? `${dayWords(at)} 조사` : '');
          const count = soldCount(row.name);
          assert.strictEqual(shown.facts['계산에 쓴 판매가'], eok(row.adoptedMeso), row.name);
          assert.strictEqual(shown.facts['매물 최저가'], record.status === 'ok' && record.listingLowestMeso > 0
            ? `${eok(record.listingLowestMeso)}${record.resultCount ? ` · ${record.resultCount.toLocaleString('ko-KR')}건` : ''}${day(record.updatedAt || record.collectedAt)}` : undefined, row.name);
          assert.strictEqual(shown.facts['3개월 팔린 기록'], count === null ? undefined : `${countWords(count)}${day(record.marketHistoryCollectedAt)}`, row.name);
          const from = record.marketPriceFrom;
          const [month, day2] = from?.latestMeso ? from.latestDate.split('-').slice(1).map(Number) : [];
          assert.strictEqual(shown.facts['마지막으로 팔린 값'], from?.latestMeso ? `${month}월 ${day2}일 ${eok(from.latestMeso)}` : undefined, row.name);
          const drop = from?.latestMeso ? 1 - from.latestMeso / row.adoptedMeso : 0;
          if (Math.abs(drop - .2) > .01) assert.strictEqual(shown.text.includes('마지막으로 팔린 값이 계산에 쓴 값보다'), drop > .2, `${row.name}: 낮게 팔렸다는 말이 다르다(${drop})`);
          return;
        }
        if (pieces.size > 1) {
          const received = row.adoptedMeso * (1 - initial.settings.ahFeeRate / 100);
          assert.ok(shown.text.includes(`전부 팔리면 수수료를 떼고 ${(received / 1e8).toFixed(2)}억을 받습니다.`), `${row.name}: ${shown.text}`);
        }
        const named = shown.parts.map(part => ({ ...part, piece: pieces.get(part.name.replace(/ ×\d+$/, '')) }));
        assert.ok(named.every(part => part.piece), `${row.name}: 모르는 물건 ${shown.parts.map(part => part.name)}`);
        const worth = named.map(part => part.value * part.piece.quantity);
        assert.ok(worth.every((value, i) => !i || value <= worth[i - 1] + .011 * named[i].piece.quantity), `${row.name}: 비싼 순서가 아니다 ${worth}`);
        assert.ok(Math.abs(worth.reduce((sum, value) => sum + value, 0) - row.adoptedMeso / 1e8) <= .006 * pieces.size * Math.max(...named.map(part => part.piece.quantity)) + .01,
          `${row.name}: 물건 값의 합 ${worth} 이 판매가 합계 ${row.adoptedMeso / 1e8} 와 다르다`);
        assert.deepStrictEqual(named.map(part => part.top), named.map((part, i) => Boolean(row.topPart) && i === 0));
        if (row.topPart) {
          assert.strictEqual(row.topPart.name, named[0].piece.name, `${row.name}: 가장 비싼 물건이 다르다`);
          named.forEach((part, i) => {
            const share = worth[i] / (row.adoptedMeso / 1e8) * 100;
            if (share > 1.5) assert.ok(Math.abs(parseFloat(part.share) - share) <= .5 + 100 * .006 * part.piece.quantity / (row.adoptedMeso / 1e8), `${row.name} ${part.name}: 몫 ${part.share} 이 ${share.toFixed(1)}% 와 다르다`);
          });
        }
        for (const part of named) {
          const record = ledger.get(keyOf(part.piece.name));
          assert.ok(part.records[0].endsWith(soldText(part.piece.name)), `${part.name}: ${part.records[0]}`);
          if (record?.status === 'ok' && record.resultCount) assert.ok(part.records[0].startsWith(`매물 ${record.resultCount.toLocaleString('ko-KR')}건`), `${part.name}: ${part.records[0]}`);
          const last = record?.marketPriceFrom?.latestMeso;
          assert.strictEqual(part.records.length, last ? 2 : 1, part.name);
          if (!last || !part.value) continue;
          const [month, day] = record.marketPriceFrom.latestDate.split('-').slice(1).map(Number);
          assert.ok(part.records[1].startsWith(`마지막으로 팔린 값 ${month}월 ${day}일 ${(last / 1e8).toFixed(2)}억`), `${part.name}: ${part.records[1]}`);
          const drop = 1 - last / 1e8 / part.value;
          if (Math.abs(drop - .2) > .02) assert.strictEqual(part.low, drop > .2, `${part.name}: 낮게 팔린 표시가 다르다(${drop})`);
        }
      });
      assert.deepStrictEqual(await snapshot(page), initial);
    });

    await check('할인 버튼이 계산에 반영된다', async () => {
      const before = initial.settings.discountRate;
      const value = Number(before) === 8.5 ? 0 : 8.5;
      await page.click(`button[data-discount="${value}"]`);
      const after = await snapshot(page);
      assert.strictEqual(Number(after.settings.discountRate), value);
      assert.ok(await page.locator(`button[data-discount="${value}"]`).evaluate(el => el.classList.contains('is-active')), '누른 버튼이 켜진 표시가 아니다');
      // 마일리지를 안 쓰면 1억당 현금은 (1 - 할인율) 에 비례한다.
      const ratio = (1 - value / 100) / (1 - Number(before) / 100);
      const byName = new Map(after.rows.map(row => [row.name, row]));
      for (const row of initial.rows) {
        const next = byName.get(row.name);
        assert.ok(next, `${row.name} 이 할인 뒤 순위에서 사라졌다`);
        assert.ok(Math.abs(next.wonPerEok - row.wonPerEok * ratio) <= 0.15,
          `${row.name}: ${row.wonPerEok} × ${ratio.toFixed(4)} 이 아니라 ${next.wonPerEok}`);
      }
      await page.click('#restore-defaults');
      assert.deepStrictEqual(await snapshot(page), initial);
    });

    await check('누르는 동안에도 콘솔 오류가 없다', async () => assert.deepStrictEqual(errors, []));
    await context.close();

    // 나머지는 창이 따로라 서로 기다릴 필요가 없다.
    const groups = [];
    const group = run => {
      const own = resultsGroup();
      results.push(own.lines);
      groups.push(run(own.check));
    };

    // 새로 조사하지 않고 시간이 지난 뒤. 시계를 마지막 조사에서 15일 뒤, 30일 앞뒤 한 시간으로 옮겨 본다.
    const lastSurvey = Math.max(...initial.rows.filter(isOften).map(oftenAt));
    const pricedAt = new Map(initial.rows.map(row => [row.name, row.adoptedMeso]));
    for (const [label, after] of [['15일', 15 * DAY_MS], ['30일에서 한 시간 전', MONTH_MS - 3600000], ['30일에서 한 시간 뒤', MONTH_MS + 3600000]]) group(async check => {
      const at = new Date(lastSurvey + after);
      const later = await openPage(browser, server.url, { width: 1280, height: 900 }, { at });
      await check(`마지막 조사 ${label}에도 판매가가 그대로이고 흰 카드와 줄의 조사한 날이 맞는다`, async () => {
        const { page: lp } = later;
        const { rows } = await snapshot(lp);
        // 조사를 더 하지 않았으면 며칠이 지나도 판매가는 그대로다. 날짜만으로 순위가 뛰면 안 된다.
        const kept = rows.filter(row => pricedAt.has(row.name));
        assert.ok(kept.length, '날짜가 지나자 순위가 비었다');
        assert.deepStrictEqual(kept.map(row => [row.name, row.adoptedMeso]), kept.map(row => [row.name, pricedAt.get(row.name)]), '조사하지 않았는데 판매가가 달라졌다');
        const often = expectedOften(rows, at);
        assert.strictEqual(await lp.locator('.often-name').textContent(), often.name);
        assert.strictEqual(await lp.locator('.often-meta').textContent(), soldText(mainPiece(often), at));
        const more = lp.locator('#rank-more');
        if (await more.isVisible()) await more.click();
        assert.deepStrictEqual(await lp.locator('#rank-rows .row-sales').allTextContents(), rows.map(row => rowNote(row, at)));
        const green = await lp.locator('#rank-rows .list-row').evaluateAll(list => list.filter(row => row.querySelector('.is-often')).map(row => row.querySelector('.item-name').textContent));
        assert.deepStrictEqual(green, rows.filter(row => isOften(row) && at - oftenAt(row) <= MONTH_MS).map(row => row.name), '자주 팔리는 단품 표시가 다르다');
        // 흰 카드보다 싼데 한 달 안에 조사한 단품이 목록에 있으면 카드의 말이 틀린 것이다.
        if (green.length) assert.strictEqual(green[0], often.name);
        // 크레딧 1점 값을 모르면 토글을 켜도 '크레딧 포함'이라고 적지 않는다.
        await lp.locator('label.switch', { has: lp.locator('#credit-toggle') }).click();
        const known = (await snapshot(lp)).credit.rate > 0;
        assert.strictEqual(/지금은 켜도 순위가 그대로/.test(await lp.locator('#credit-basis').textContent()), !known);
        assert.strictEqual(/크레딧 포함/.test(await lp.locator('#settings-summary').textContent()), known);
        assert.strictEqual(/크레딧 포함/.test(await lp.locator('#rank-rows .list-row').first().textContent()), known);
        assert.deepStrictEqual(later.errors, []);
      });
      await later.context.close();
    });

    group(async check => {
      const detail = await openPage(browser, server.url, { width: 1280, height: 900 });
      await check('상세 탭은 단품마다 매물값을 썼는지 시세를 썼는지 맞게 적는다', async () => {
        const { page: dp } = detail;
        await dp.click('#tab-detail');
        await dp.selectOption('#page-size', '0');
        const pills = new Map(await dp.locator('#item-rows tr').evaluateAll(rows => rows.map(row => [row.querySelector('.item-name')?.textContent, row.querySelector('.price-line .source-pill')?.textContent])));
        const singles = initial.rows.filter(row => !row.components);
        assert.ok(singles.length, '단품이 없다');
        for (const row of singles) assert.strictEqual(pills.get(row.name), row.adoptedMeso === row.marketMeso ? '시세 반영' : '매물 최저가', row.name);
        assert.deepStrictEqual(detail.errors, []);
      });
      await check('상세 탭에서도 고친 칸이 그 자리에 있고 고친 값을 시세라고 적지 않는다', async () => {
        const { page: dp } = detail;
        const open = async name => {
          await dp.fill('#search-input', name);
          const row = dp.locator('#item-rows tr').filter({ has: dp.getByText(name, { exact: true }) }).first();
          await row.locator('button[data-component-toggle]').click();
          return row;
        };
        // 가장 비싼 물건을 가장 싸게 고치면 물건 차례가 바뀌어 칸이 맨 아래로 간다.
        const pack = initial.rows.find(row => row.topPart && piecesOf(row.name).length >= 4);
        await open(pack.name);
        const input = dp.locator(`#item-rows .sale-editor-input[data-sale-price-name="${pack.topPart.name}"]`).first();
        await input.scrollIntoViewIfNeeded();
        const { y } = await input.boundingBox();
        await input.fill('0.01');
        await input.press('Enter');
        const moved = (await input.boundingBox()).y - y;
        const { atEnd } = await dp.evaluate(() => ({ atEnd: scrollY + innerHeight >= document.documentElement.scrollHeight - 1 }));
        assert.ok(Math.abs(moved) <= 2 || atEnd, `고친 칸이 ${moved}px 밀렸다`);
        const single = initial.rows.find(row => !row.components && row.adoptedMeso > 0);
        const row = await open(single.name);
        await dp.locator(`#item-rows .sale-editor-input[data-sale-price-name="${single.name}"]`).first().fill('7.77');
        await dp.locator(`#item-rows button[data-sale-price-save="${single.name}"]`).first().click();
        assert.ok(/7\.77억/.test(await row.locator('.price-line').textContent()));
        assert.strictEqual(await row.locator('.price-line .source-pill').count(), 0, '내가 고친 값에 조사한 값이라는 표시가 붙었다');
        assert.ok(/내가 고친 값/.test(await row.textContent()));
        assert.deepStrictEqual(detail.errors, []);
      });
      await detail.context.close();
    });

    // 판매가 추이 그래프
    group(async check => {
    await check('그래프의 마지막 판매가가 순위의 판매가와 같다', async () => {
      // 원장이 먼저 올라가고 봇이 그래프 파일을 다시 만들기 전에는 견줄 수 없다.
      if (Date.parse(historyDoc.generatedAt) !== Date.parse(auction.generatedAt)) {
        console.log(`  건너뜀  그래프 파일(${historyDoc.generatedAt})이 원장(${auction.generatedAt})과 다른 회차다`);
        return;
      }
      const singles = initial.rows.filter(row => !row.components && salePoints(row.name).length >= 2);
      assert.ok(singles.length, '그래프가 있는 단품이 없다');
      assert.deepStrictEqual(singles.map(row => [row.name, salePoints(row.name).pop()[sKey]]), singles.map(row => [row.name, row.adoptedMeso]));
    });
    const graph = await openPage(browser, server.url, { width: 1280, height: 900 });
    await check('줄을 펼치면 판매가 그래프가 그려진다', async () => {
      const { page: gp } = graph;
      assert.deepStrictEqual(graph.historyRequests, [], '줄을 펼치기 전에 그래프 파일을 불렀다');
      const target = initial.rows.find(row => !row.components && salePoints(row.name).length >= 2);
      assert.ok(target, '그래프를 그릴 상품이 없다');
      const more = gp.locator('#rank-more');
      if (await more.isVisible()) await more.click();
      const row = gp.locator('#rank-rows .list-row').filter({ has: gp.locator('.item-name', { hasText: new RegExp(`^${target.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first();
      await row.locator('.list-row-main').click();
      await row.locator('.price-chart-plot .pc-line').waitFor({ timeout: 5000 });
      assert.strictEqual(graph.historyRequests.length, 1, '그래프 파일을 한 번만 불러야 한다');
      const points = salePoints(target.name);
      assert.strictEqual(await row.locator('.pc-dot').count(), points.length, '점 수가 파일과 다르다');
      const last = points[points.length - 1][sKey];
      assert.strictEqual((await row.locator('.price-chart-stats .is-now').textContent()).trim(), `${(last / 1e8).toFixed(2)}억`);
      // 점에 올리면 그날 매물과 팔린 값이 보인다
      const plot = row.locator('.price-chart-plot');
      await plot.scrollIntoViewIfNeeded();
      const box = await plot.boundingBox();
      await plot.hover({ position: { x: box.width - 60, y: box.height / 2 } });
      const tip = await row.locator('.pc-tip').innerText();
      assert.ok(/판매가/.test(tip) && /매물/.test(tip) && /팔린 값/.test(tip), `안내가 비었다: ${tip}`);
      // 판매가를 고쳐도 그래프는 공용 값 그대로
      await row.locator('.sale-editor-input').fill(String(Math.round(target.adoptedMeso * 3 / 1e6) / 100));
      await row.locator('.sale-editor-save').click();
      const edited = gp.locator('#rank-rows .list-row').filter({ has: gp.locator('.item-name', { hasText: new RegExp(`^${target.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first();
      assert.strictEqual((await edited.locator('.price-chart-stats .is-now').textContent()).trim(), `${(last / 1e8).toFixed(2)}억`, '고친 값이 그래프에 들어갔다');
      await edited.locator('button[data-sale-price-reset]').click();
      // 패키지는 그래프가 없다
      await gp.click('#tab-waiting');
      const pkg = gp.locator('#package-rows .list-row').first();
      if (await pkg.count()) {
        const name = (await pkg.locator('.item-name').textContent()).trim();
        await pkg.locator('.list-row-main').click();
        const single = initial.rows.find(r => r.name === name);
        if (!single || single.components > 1) assert.strictEqual(await pkg.locator('.price-chart').count(), 0, '패키지에 그래프가 그려졌다');
      }
      assert.deepStrictEqual(await snapshot(gp), initial, '그래프를 그린 뒤 스냅숏이 달라졌다');
      assert.deepStrictEqual(graph.errors, []);
    });
    await graph.context.close();
    });

    for (const mode of ['abort', 'broken']) group(async check => {
      const blocked = await openPage(browser, server.url, { width: 1280, height: 900 }, { blockHistory: mode });
      await check(`그래프 파일을 못 읽어도(${mode === 'abort' ? '네트워크 실패' : '깨진 내용'}) 계산기가 그대로 동작한다`, async () => {
        const { page: bp } = blocked;
        await bp.locator('#rank-rows .list-row-main').first().click();
        await bp.waitForTimeout(500);
        assert.strictEqual(blocked.historyRequests.length, 1, '그래프 파일을 부르지 않았다');
        assert.strictEqual(await bp.locator('.price-chart').count(), 0, '못 읽었는데 그래프 칸이 있다');
        assert.ok(await bp.locator('#rank-rows .sale-editor').count(), '펼친 줄이 그려지지 않았다');
        assert.deepStrictEqual(await snapshot(bp), initial);
        await bp.click('button[data-discount="8.5"]');
        assert.strictEqual(Number((await snapshot(bp)).settings.discountRate), 8.5, '못 읽은 뒤 계산이 멈췄다');
        assert.deepStrictEqual(blocked.errors, []);
      });
      await blocked.context.close();
    });

    group(async check => {
    const phone = await openPage(browser, server.url, { width: 390, height: 844 });
    const mp = phone.page;
    await check('폰 첫 화면에 결론 셋과 1위 줄이 다 보이고 2위가 이어진다', async () => {
      const toggle = mp.locator('#settings-toggle');
      assert.strictEqual(await toggle.getAttribute('aria-controls'), 'settings-body');
      assert.strictEqual(await toggle.getAttribute('aria-expanded'), 'false');
      assert.ok(await mp.locator('#settings-body').isHidden());
      const rows = mp.locator('#rank-rows .list-row');
      // 1위 이름이 길어지면 한 줄씩 밀리므로 2위는 이름까지만 본다.
      for (const [label, target] of [['결론', mp.locator('.verdict')], ['자주 팔리는 단품', mp.locator('.often')], ['메소마켓', mp.locator('#meso-market')],
        ['1위 줄', rows.nth(0)], ['2위 이름', rows.nth(1).locator('.item-name')]]) {
        const box = await target.boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= 844, `${label}이(가) 첫 화면을 벗어났다`);
      }
      assert.strictEqual(await mp.evaluate(() => document.documentElement.scrollWidth), 390);
      await toggle.click();
      assert.strictEqual(await toggle.getAttribute('aria-expanded'), 'true');
      assert.ok(await mp.locator('#settings-body').isVisible());
      assert.strictEqual(await toggle.locator('strong').textContent(), '접기');
      await mp.click('button[data-discount="0"]');
      assert.ok((await toggle.innerText()).includes('상품권 할인 없음'));
      assert.strictEqual(await mp.locator('#discount-note').textContent(), '할인 없이 충전한 값으로 계산합니다.');
      await mp.click('#restore-defaults');
      const received = rows.first().locator('.net-meso');
      const before = await received.textContent();
      await mp.click('button[data-fee="3"]');
      const after = await snapshot(mp);
      assert.strictEqual(after.settings.ahFeeRate, 3);
      assert.notStrictEqual(await received.textContent(), before);
      assert.strictEqual(await received.textContent(), `${(after.rows[0].adoptedMeso * .97 / 1e8).toFixed(2)}억`);
      await toggle.click();
      assert.strictEqual(await toggle.getAttribute('aria-expanded'), 'false');
      assert.ok(await mp.locator('#settings-body').isHidden());
      assert.ok((await toggle.innerText()).includes('수수료 3%'));
      assert.strictEqual(await toggle.locator('strong').textContent(), '바꾸기');
    });

    await check('판매가를 고치면 순위가 바뀌어도 고친 칸이 그 자리에 있고 폰 아래에 안내가 뜬다', async () => {
      const before = await snapshot(mp);
      const edit = async (target, factor, rankAfter) => {
        const row = mp.locator('#rank-rows .list-row').filter({ has: mp.getByText(target.name, { exact: true }) }).first();
        const input = row.locator('.sale-editor-input').first();
        await row.locator('.list-row-main').click();
        // 단품은 그래프가 그려지면서 줄이 길어진다. 다 그려진 뒤에 자리를 잰다.
        if (!target.components && salePoints(target.name).length >= 2) await row.locator('.price-chart-plot .pc-line').waitFor({ timeout: 10000 });
        const first = await input.inputValue();
        await input.fill(String(Math.max(.01, Math.round(Number(first) * factor * 100) / 100)));
        const save = row.locator('.sale-editor-save').first();
        await save.scrollIntoViewIfNeeded(); // 누를 때 도구가 화면을 굴리면 칸이 밀린 것처럼 보인다
        const part = await input.getAttribute('data-sale-price-name');
        const editor = row.locator(`.sale-editor-input[data-sale-price-name="${part}"]`);
        const [seen, note] = [(await editor.boundingBox()).y, mp.locator('.sync-card')];
        // 앞에서 띄운 안내는 저절로 사라져야 한다.
        await mp.waitForFunction(() => document.querySelector('.sync-card').getBoundingClientRect().width <= 1, null, { timeout: 6000 });
        const rankBefore = Number(await row.locator('.rank').textContent());
        await save.click();
        const rank = rankAfter((await snapshot(mp)).rows);
        assert.strictEqual(Number(await row.locator('.rank').textContent()), rank);
        assert.notStrictEqual(rank, rankBefore, `${target.name}: 순위가 안 바뀌어 시험이 안 된다`);
        assert.strictEqual(await row.locator('.row-rank').innerText().then(text => text.replace(/\s+/g, '')), `${rank}${rank < rankBefore ? '↑' : '↓'}${Math.abs(rank - rankBefore)}`, '몇 칸 움직였는지 안 보인다');
        assert.ok(Math.abs((await editor.boundingBox()).y - seen) <= 2, `${target.name}: 고친 칸이 ${(await editor.boundingBox()).y - seen}px 밀렸다`);
        // 목록을 새로 그려도 키보드 위치는 누른 단추에 남는다.
        assert.strictEqual(await mp.evaluate(() => document.activeElement.dataset.salePriceSave), part);
        const box = await note.boundingBox();
        assert.ok(box.width > 300 && box.y > 0 && box.y + box.height <= 844, '안내가 화면에 없다');
        assert.strictEqual(await mp.locator('#sync-state').textContent(), '판매가 적용');
        // 칸을 비우고 '적용'을 누르면 원래 값으로 돌아가고 칸에도 그 값이 보인다.
        await editor.scrollIntoViewIfNeeded();
        const { y } = await editor.boundingBox();
        await editor.fill('');
        await editor.press('Enter');
        assert.ok(Math.abs((await editor.boundingBox()).y - y) <= 2, `${target.name}: 되돌린 뒤 고친 칸이 밀렸다`);
        assert.strictEqual(await editor.inputValue(), first);
        // 두 번째부터는 목록이 그대로라 새로 그려지지 않는다.
        for (let again = 0; again < 2; again += 1) {
          await editor.fill('');
          await editor.press('Enter');
          assert.strictEqual(await editor.inputValue(), first, '고친 적 없는 칸을 비우고 적용하면 빈 칸이 남는다');
        }
        await row.locator('.list-row-main').click();
      };
      const rankOf = name => rows => rows.find(row => row.name === name).rank;
      // 위에서 10개만 보다가 맨 아래로 떨어지는 경우와, 가운데에서 맨 위로 올라오는 경우.
      const top = before.rows.find(row => row.rank > 1 && row.topPart?.sharePercent > 60);
      const singles = before.rows.filter(row => !row.components);
      const single = singles[Math.floor(singles.length / 2)];
      await edit(top, .001, rankOf(top.name));
      await edit(single, 100, rankOf(single.name));
      assert.deepStrictEqual(await snapshot(mp), before);
    });

    await check('판매 예정이면 순위 밖의 줄과 상세 표에 판매 전 가격임을 밝힌다', async () => {
      // 원장이 바뀌어도 시험할 상품이 있게 단품 하나의 판매 기간만 이 페이지에서 내일로 미룬다.
      const target = initial.rows.find(row => !row.components && row.adoptedMeso > 0);
      const changedDoc = JSON.parse(JSON.stringify(itemsDoc));
      const item = changedDoc.items.find(entry => entry.name === target.name);
      delete item.collection;
      item.availability = {
        startAt: new Date(PINNED_AT.getTime() + 86400000).toISOString(),
        endAt: new Date(PINNED_AT.getTime() + 172800000).toISOString()
      };
      await mp.route(/\/data\/items\.json/, route => route.fulfill({ json: changedDoc }));
      await mp.reload();
      await mp.waitForSelector('#rank-rows .list-row');
      await mp.click('#tab-waiting');
      const more = mp.locator('#waiting-more');
      if (await more.isVisible()) await more.click();
      const name = mp.getByText(target.name, { exact: true });
      const waiting = mp.locator('#waiting-rows .list-row').filter({ has: name });
      await mp.click('#tab-detail');
      await mp.fill('#search-input', target.name);
      const detail = mp.locator('#item-rows tr').filter({ has: name });
      for (const row of [waiting, detail]) {
        assert.strictEqual(await row.locator('.source-pill').first().textContent(), '판매 예정');
        assert.strictEqual(await row.locator('.eff-value.is-old').count(), 1);
        assert.strictEqual(await row.locator('.net-meso.is-old').count(), 1);
        assert.ok((await row.textContent()).includes('판매 전 가격 기준'));
      }
    });

    await check('없는 상품을 검색하면 교환할 수 없는 상품 안내가 나온다', async () => {
      await mp.click('#tab-detail');
      await mp.fill('#search-input', '__없는_상품__');
      assert.strictEqual(await mp.locator('#item-rows .empty').textContent(),
        '찾는 상품이 없습니다. 챌린저스 패스나 웰컴 메이플 패키지처럼 교환할 수 없는 상품은 되팔 수 없어 계산하지 않습니다.');
      const notice = await mp.locator('#item-rows .empty').boundingBox();
      const table = await mp.locator('#item-rows').boundingBox();
      assert.ok(notice.width >= table.width - 1, '검색 안내가 순위 칸에만 들어갔다');
      assert.deepStrictEqual(phone.errors, []);
    });
    await phone.context.close();
    });

    group(async check => {
    const narrow = await openPage(browser, server.url, { width: 320, height: 800 });
    await check('폭 320 에서 가로 스크롤이 없다', async () => {
      await narrow.page.locator('#rank-rows .list-row-main').first().click();
      await narrow.page.fill('#meso-market-point', '2300');
      for (const tab of ['rank', 'detail', 'waiting']) {
        await narrow.page.click(`#tab-${tab}`);
        const overflow = await narrow.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 0, `${tab} 탭이 ${overflow}px 넘친다`);
      }
      assert.deepStrictEqual(narrow.errors, []);
    });
    await check('뒤로 가기로 돌아오면 메소마켓 칸과 결과가 서로 맞는다', async () => {
      await narrow.page.goto(`${server.url}data/credit-shop.json`);
      await narrow.page.goBack();
      await narrow.page.waitForSelector('#rank-rows .list-row', { state: 'attached' });
      const [value, result] = await narrow.page.evaluate(() => [document.querySelector('#meso-market-point').value, document.querySelector('#meso-market-won').textContent]);
      assert.strictEqual(Boolean(value), Boolean(result), `칸에는 '${value}', 결과는 '${result}'`);
    });
    await narrow.context.close();
    });

    await Promise.all(groups);
  } finally {
    await browser.close();
    server.stop();
  }
  console.log(`화면 검사 (페이지 시계 ${PINNED_AT.toISOString()}, Asia/Seoul)`);
  console.log(results.flat().join('\n'));
  console.log(process.exitCode ? '화면 검사 실패' : '화면 검사 통과');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
