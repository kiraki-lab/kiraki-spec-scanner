import { byRank } from "./boss-order.mjs";
import { bossLabel } from "./build-extra.mjs";
import { levelText, number as n } from "./view-model.mjs";

export function drawCard(canvas, build, info, plan) {
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  const ink = "#17162b";
  const sub = "#565a6e";
  const purple = "#202638";
  const { score, current, coins, goal } = info;
  const { row, picks, character, pair } = plan;

  function box(y, height, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(58, y, 964, height, 32);
    ctx.fill();
  }
  function text(value, x, y, size, color = ink, right = false, width = 890) {
    ctx.font = `700 ${size}px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = right ? "right" : "left";
    ctx.fillText(value, x, y, width);
  }

  ctx.fillStyle = "#e9ebf1";
  ctx.fillRect(0, 0, 1080, 1350);
  text("KIRAKI CHALLENGERS  ·  시즌5", 68, 78, 27, purple);
  text("챌린저스 빌드 계산기", 64, 156, 60);
  box(201, 236, purple);
  text(levelText(build.character) + "  ·  " + current.name, 99, 264, 35, "#ffffff");
  text(n(score.total) + "점", 96, 354, 74, "#ffffff", false, 425);
  text(score.status === "reached" ? `${goal.name} 달성` : `${goal.name}까지 ${n(score.remaining)}점`,
    980, 349, 36, "#ffffff", true, 451);
  text(score.hildeMet ? `챌린저스 코인 ${n(coins.total)}개  ·  상급 코인 ${n(coins.advCoins)}개`
    : goal.requirement + " 솔격 필요", 99, 404, 28, "#ffffff");
  box(467, 766, "#ffffff");
  text(levelText(character) + "  ·  잡을 보스 순서", 100, 539, 39);
  const first = byRank(picks).slice(0, 8);
  first.forEach((item, index) => {
    const y = 630 + 68 * index;
    text(String(index + 1).padStart(2, "0"), 102, y, 28, purple);
    text(pair?.chosen === item.id ? "하드 스우·데미안 중 하나" : bossLabel(item.id), 182, y, 33, ink, false, 565);
    text("+" + n(item.points) + "점", 974, y, 31, sub, true);
  });
  if (!first.length) text(row.feasible ? "더 잡을 보스가 없어요." : row.reason, 100, 635, 34, sub);
  if (picks.length > first.length) text(`외 ${picks.length - first.length}종`, 980, 1160, 27, sub, true);
  if (row.feasible) {
    const status = row.now && score.status === "reached" ? "달성" : "달성 예상";
    text(`${goal.name} ${status} · ${n(row.projectedTotal)}점`, 99, 1160, 33, purple, false, 710);
  } else if (first.length) {
    text(row.reason, 99, 1160, 33, purple, false, 710);
  }
  text((build.order === "easy" ? "쉬운 보스부터" : "적은 횟수로") + "  ·  " +
    (build.lowerDifficulty === "include" ? "낮은 난이도 점수 포함" : "최고 난이도 점수만"), 69, 1301, 27, sub);
}
