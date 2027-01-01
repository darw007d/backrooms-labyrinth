// The four key shapes. Each has its own colour as well as its own outline,
// so they can be told apart without relying on colour.
export const SHAPE_COLORS = ['#ffd43b', '#74c0fc', '#ff6b81', '#69db7c'];

export function shapePath(p, shape, x, y, r) {
  if (shape === 0) {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r;
      p[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
  } else if (shape === 1) {
    p.arc(x, y, r, Math.PI * 0.25, Math.PI * 1.45);
    p.arc(x + r * 0.42, y - r * 0.18, r * 0.76, Math.PI * 1.3, Math.PI * 0.36, true);
  } else if (shape === 2) {
    p.moveTo(x, y + r * 0.9);
    p.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.7, y - r * 1.25, x, y - r * 0.4);
    p.bezierCurveTo(x + r * 0.7, y - r * 1.25, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
  } else {
    p.moveTo(x, y - r); p.lineTo(x + r * 0.72, y); p.lineTo(x, y + r); p.lineTo(x - r * 0.72, y);
  }
  p.closePath();
}

export function drawShape(ctx, shape, x, y, r, fill = SHAPE_COLORS[shape], stroke = '#1d1808') {
  ctx.beginPath();
  shapePath(ctx, shape, x, y, r);
  if (stroke) { ctx.lineWidth = Math.max(1, r * 0.2); ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.stroke(); }
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}
