# 과금계산기 규칙·코드 정합 체크리스트

대상: `maple-cash-value/PRICE_VERIFICATION.md` 와 그 규칙을 구현하는
`maple-cash-value/app.js`, `maple-cash-value/scripts/price_audit.py`,
`maple-cash-value/scripts/apply_market_basis.py`, 판매 회차 데이터
`maple-cash-value/data/collections.json`, 회차 추가 도구
`maple-cash-value/scripts/add_collection_run.py`, 대조 도구
`maple-cash-value/scripts/crosscheck_adoption.js` 와 사례 `scripts/adoption-cases.json`.

문서가 규칙의 정본이다. **문서와 코드가 갈라지면 어느 쪽이 틀렸는지는 단정하지 말고,
갈라졌다는 사실과 두 값을 함께** 적는다. 세 파일을 한 사람이 번갈아 고쳐 왔으므로
조용히 어긋나는 것이 이 검증의 주된 표적이다.

## 1. 임계값이 세 곳에서 같은가

문서 3·5절의 숫자와 코드의 상수를 대조한다.

| 항목 | 문서 | app.js | price_audit.py |
|---|---|---|---|
| 낡음 기준(일) | 14 | `EVIDENCE_STALE_DAYS` | `STALE_DAYS` |
| 신선 기준(일) | 3 | (미사용) | `FRESH_DAYS` |
| 저매물 건수 | 2 | `THIN_LISTING_COUNT` | `THIN_LISTINGS` |
| 괴리 허용(%) | 30 / 60 | (미사용) | `GAP_OK` / `GAP_WARN` |
| 급변 배수 | 2.0 / 0.5 | (미사용) | `SPIKE_UP` / `SPIKE_DOWN` |
| 상위권 게이트 | 20위 | (미사용) | `TOP_RANK_GUARD` |
| 대역 유지 목표 | 20위/3일, 40위/7일, 80위/21일(매물만. 시세가 판매가를 정했으면 시세도) | (미사용) | `BANDS` · `calcBasis` |
| 휴면 표본 | 회차당 5건 | (미사용) | `build_run_plan.py --sample` |
| 휴지기 대역 | 참고 40위 · 30일 · 매물만(시세가 판매가를 정했으면 시세도) | (미사용) | `RESTING_TOP` / `RESTING_DAYS` |
| 판매 창 하한 | 1970 년 | `windowBound` | `window_bound` |

하나라도 다르면 finding. 코드에만 있고 문서에 없는 임계값이 새로 생겼으면
그것도 finding(문서 미갱신).

## 2. 채택 규칙이 문서 4절대로인가 (`app.js` `priceFor`)

1. 매물가와 시세 가운데 **있는 값끼리 견줘 낮은 쪽**을 쓰는가. 조사하거나 팔린 지 14일이
   지났다는 이유로 판매가에서 빼고 있으면 finding(2026-12-27 대표 결정: 팔린 지 2주가 지나도
   둘 중 낮은 값을 쓴다). 둘 다 낡았을 때 시세를 먼저 쓰는 것도 옛 규칙이다.
   예외는 하나다: 구글 시트에 적은 시세 보정은 적은 지 14일이 지나면 매물이나 시세를 조사해 둔 상품에
   값도 표시도 합치지 않는다(`mergeSheetMarketRows`). 조사한 값이 하나도 없는 상품에는 그대로 쓴다.
2. 있는 근거가 모두 14일을 넘었다는 사실을 `evidenceStale` 로 넘기는가. 크레딧 1점의 값(11절)에서만 쓴다.
3. 시세는 `marketPriceMeso` 를 먼저 보고, 없을 때만 `marketHistoryMaxMeso` 로
   물러나는가(9절).
4. 신선도 판정에 `marketPriceAt` 을 쓰는가. `marketHistoryCollectedAt` 만 보고
   있으면 새 기준으로 옮긴 행의 나이를 잘못 재는 것이므로 finding.

## 3. 순위 제외 규칙 (문서 5·10절)

1. **판매 종료** — `availability.endAt` 이 지났거나 `startAt` 이 아직이거나
   `rankEligible: false` 인 상품에 순위를 매기지 않는가.
2. **저매물 단독 근거** — 매물 호가가 곧 판매가인데 매물이 `THIN_LISTING_COUNT` 이하이고
   14일 이내 시세로 확인되지도 않은 **단독 상품**(구성품 없는 상품)을 순위에서 빼는가. 패키지는 빼지 않고
   뱃지만 다는가.
3. **근거 없음** — 채택가가 0 인 행(매물도 시세도 없음)을 순위에서 빼는가.
   `calculateEfficiency` 가 메소 값 0 일 때 `Infinity` 를 돌려주는가. 마일리지
   적립만으로 유한한 효율이 나오면 finding.
4. 세 경우 모두 목록에서 지우지 않고 순위 자리에 사유를 표시하는가.
5. `price_audit.py` 의 `approx_ranking` 도 같은 규칙으로 판매 종료 상품, 값 0 인
   행, 저매물 단독 상품을 **순위에서** 제외하는가(`is_purchasable`,
   `if not value`, `thinOnly`). 계산기와 감사가 다르게 판단하면 finding.
6. **검증 큐는 반대다.** 판매 중인 상품을 떠받치는데 값이 0 인 행은 큐에서
   빼지 말고 `bootstrap` 으로 맨 앞에 두어야 한다. 값이 없으면 순위가 안 잡히고
   순위가 없으면 우선순위도 안 잡히기 때문이다. 큐에서 빠져 있으면 finding.

### 3-1. 판매 상태 (문서 10절 컬렉션 모델)

1. `app.js` `saleStatus` 와 `price_audit.py` `sale_status` 가 같은 입력에 같은 여섯 값
   (`on`·`always`·`upcoming`·`resting`·`ended`·`unknown`) 을 내는가. 창 해석(`windowBound`
   ↔ `window_bound`), 컬렉션 조회(`saleWindows` ↔ `sale_windows`), 참거짓 판단이 갈라지는
   입력을 찾으면 finding. 브라우저(V8)와 파이썬의 날짜 해석 차이를 특히 본다
2. 판매 창을 읽을 수 없는 경우(없는 컬렉션, 모양이 틀린 회차, 형식 밖 시각)가 **열린 창으로
   새지 않고** `unknown` 이 되는가. 새는 입력이 있으면 finding
3. 순위에 올리는 것은 `on`·`always` 뿐인가. `휴지기 포함` 보기를 켰을 때만 `resting` 이
   참고 순위에 들어가고, 요약의 「최고 효율」에는 들어가지 않는가
4. `collections.json` 의 회차가 문서 10절 표·공지 번호와 맞는가. 각 회차에 `notice` 가 있는가
5. `items.json` 에서 `collection` 을 가진 상품이 `availability` 를 함께 갖고 있지 않은가
   (두 근거가 있으면 어느 쪽이 이기는지 헷갈린다. 컬렉션이 이긴다)
6. `add_collection_run.py` 가 공지 번호 없는 회차·겹치는 회차를 거부하고, 기본이
   미리보기이며 `--apply` 에서만 파일을 바꾸는가. 시각 해석을 감사와 같은 함수로 하는가
7. 감사의 `휴지기` 대역이 지금 살 수 있는 상품의 대역보다 **뒤에** 정렬되는가

### 3-2. 낮게 낡은 값이 갇히지 않는가 (문서 6절 「판매가를 정한 축」)

1. 시세가 판매가를 정한 행(`calcBasis` 가 `market`)은 매물만 보는 대역(41~80위 · 휴지기)에서도
   시세 축이 같은 기한으로 큐에 오르는가. 기한을 조사한 날(`marketSeenDays`)로 세는가
2. 81위 이하 표본(`dormantRows` → `build_run_plan.py`)이 판매가를 정한 축을 보는가
3. `crosscheck_adoption.js` 의 「조사 목록이 계산기로 따로 만든 것과 다른 곳」이 0개인가. 바로 아래 「맞춰 본 행」에
   대역마다 행 수가 있는가(크레딧샵 대역만, 크레딧샵에서만 파는 상품이 하나도 없을 때 빠진다. 다른 대역이 비면 실패로 끝난다)

## 4. 등급 판정 (문서 3절)

`grade_row` 가 문서의 A~F 정의와 같은가. 특히

- A 는 두 근거가 **모두** `FRESH_DAYS` 이내이고 괴리가 `GAP_OK` 이내일 때만.
- `legacyMax` 는 교차검증으로 인정하지 않는가(9절). 인정하면 등급이 부풀려진다.
- 등급은 14일 이내 근거만 세는가. 판매가(`calcAdoptedMeso`)는 날짜를 보지 않으므로 둘을 혼동하지 않는다.
- 저매물 판정이 "매물 호가가 판매가이고 14일 이내 시세가 확인해 주지 않을 때" 걸리는가. 못 쓰는
  시세(낡음·`legacyMax`)가 있다는 이유로 빠져나가면 finding. 낡은 시세가 호가보다 낮아 그것이
  판매가가 된 행은 저매물이 아니다.

## 5. 시세 채택 계산 (`apply_market_basis.py`, 문서 9절)

1. `marketPriceMeso` 가 **최근 체결가와 최근 3건 중앙값 중 높은 쪽**인가.
2. 체결 내역이 없는 행을 `legacyMax` 로 표시하고, 그 값이 3개월 최고가임을
   `marketPriceFrom` 에 남기는가.
3. 체결 내역이 생긴 행이 `legacyMax` 로 남아 있지 않은가.

## 6. 두 구현이 같은 값을 쓰는가 — 기계로 센다

`node scripts/crosscheck_adoption.js <기준일>` 이 `app.js` 의 `priceFor` 를 떼어
원장 전 행에 돌리고 감사 결과의 `calcAdoptedMeso`·`thinOnly` 와 대조한다.
불일치가 있으면 종료 코드 1 이다.

- 불일치 0 이 아니면 어느 쪽이 틀렸는지 단정하지 말고 **두 값과 행 이름**을 적는다
- 이 스크립트가 0 을 돌려주는 것은 채택 규칙이 같다는 뜻일 뿐, 규칙이 옳다는 뜻은 아니다
- 원장 전 행에 더해 `scripts/adoption-cases.json` 의 **합성 사례**도 함께 돈다.
  코덱스가 잡은 결함 중 둘은 원장에 없는 조합이었다. 전수 대조만으로는 못 본다
- 새로 발견한 갈라짐은 사례로 남긴다. 사례를 안 늘리면 같은 자리가 다시 갈라진다
- 사례에 `expect` 가 있으면 두 구현의 값을 기대값과도 맞춰 본다. 같이 틀린 것은 대조로는 안 보인다
- 2026-12-27 기준 원장 613행 + 합성 34사례 전부 일치

`adoptedMeso` 와 `calcAdoptedMeso` 를 혼동하지 않는다. 계산기와 맞춰야 하는 것은
`calcAdoptedMeso` 이고, `adoptedMeso` 는 등급 판정용이다(문서 9절).

## 6-1. 메이플크레딧 적립 (문서 11절, `app.js` `calculateEfficiency` · `creditMesoRate`)

- 크레딧 1점의 값이 문서 표대로 정해지는가: 크레딧샵 상품 중 `채택가 ÷ 크레딧 가격` 최고값,
  후보는 체결가가 확인된 행만(초기값 · 저매물 단독 · 체결 대기 · 낡은 값 제외), 후보가 없으면 0
- 적립량이 넥슨캐시로 낸 금액의 5% 이고 10캐시 미만이면 0 인가. 적립 수익에도 수수료를 떼는가
- 마일리지 30% · 전액 계산이 `mileageEndsAt` 전까지만 적용되는가(경계 시각 포함)
- `data/credit-shop.json` 이 없거나 모양이 이상해도 계산이 서는가
- `node scripts/test_credit.js` 를 돌려 통과하는지 확인한다(파일을 쓰지 않는다)
- 수집 → 회차 파일 변환(`scripts/ingest_run.py`)과 병합(`scripts/merge_run.py`)은
  `python -B -m unittest` 대신 코드를 읽어 판정한다. 읽기 전용 샌드박스에서 캐시 파일을 못 쓴다.
  허비한 검색 · 자정 넘김 · 자동완성 없음이 `AUTOMATION.md` 와 문서 7·8절대로 기록되는지 본다

## 6-2. 영상에 쓸 때의 기준 (문서 12절)

- 기본 숫자와 순위가 크레딧을 뺀 값인가. 크레딧 포함 값은 따로 계산돼 표시만 되는가(`calculateEfficiency` 의 `includeCredit`)
- `남은 마일리지 사용`이 꺼져 있으면 30%·전액 상품도 넥슨캐시 전액 결제로 계산되는가. 켜도 `mileageEndsAt` 뒤에는 꺼진 것과 같은가
- `교환 확인된 상품만`(옛 이름 `공식 근거만`)을 켜면 `exchangeEvidence.level` 이 `observed` 이거나 없는 상품이 목록과 순위에서
  모두 빠지는가. 순위에 넣지 않고 보여 주기만 하는 `마일리지 구매 참고` 목록은 예외다
- `거래 적음` 기준(3개월 체결 1건 이상 200건 미만 또는 매물 1~2건, 건수를 모르는 0 은 제외)이 문서와 코드에서 같은가. 순위에서 빼지는 않는가
- `kirakiSnapshot()` 이 화면과 같은 순위·효율을 내보내는가. `scripts/make_snapshot.py` 가 순위 연속성과 정렬을 확인하고,
  마일리지·재판매 대기를 켠 화면의 값은 거부하는가
- `data/items.json` 의 새 상품 7종(id 688~694) 캐시가·판매기간·교환 근거 등급이 문서 12절 표와 같은가

## 7. 문서가 사실과 맞는가

문서 9절 「이행 상태」의 행 수(`recentSale` / `legacyMax` / 없음)가
현재 `auction-prices.json` 과 맞는가. 회차를 돌릴 때마다 바뀌므로 오래된 숫자가
남아 있으면 low finding 으로 적는다.

## 8. 이 파일들에는 적용하지 않는 것

`generic.md` 의 공통 체크리스트는 **사람이 읽는 산출물 문서**를 전제로 한다.
여기서 다루는 것은 실행되는 코드와 규칙 문서이므로 다음은 finding 이 아니다.

- 과제 ID·레인·소유자·검토자·「사실/해석/제안」 구분 같은 계약 필드가 없는 것
- 외부 행동 횟수·미확인 항목 필드가 파일 안에 없는 것
  (이 저장소의 외부 행동 기록은 `verification/` 의 판정 파일과 원장에 남는다)
- 음성·영상 관련 미확인 항목 (해당 없음)

## 9. 하지 말아야 할 것

- 규칙 자체가 옳은지(예: 최고가 대신 최근 체결가를 쓰는 것이 맞는지)는 판정하지
  않는다. 그것은 대표가 정한 것이다. **문서와 코드가 같은 말을 하는지**만 본다.
- 코드 스타일·성능은 대상이 아니다.
