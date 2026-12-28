import { arc, grooves, LABEL, OUTER, sectorAngles, wedge, loadWidth, type DiscPart } from './disc';
import { inkOn } from './color';
import { MARK_HOLE, MARK_RING } from './mark';

/** The picture people share: one exercise as a poster, 1080 x 1350. Drawn in the browser; nothing is uploaded. */
export interface CardGym {
  name: string;
  color: string;
  /** Best weight as text without the unit, and as a fraction of the best of all gyms. */
  value: string;
  fraction: number;
}
export interface Card {
  title: string;
  line: string;
  unit: string;
  parts: DiscPart[];
  /** Same order as `parts`. */
  gyms: CardGym[];
  site: string;
}

export const CARD_W = 1080;
export const CARD_H = 1350;
const ART_H = 980;
const PAD = 56;
const FAMILY = "'Archivo Variable', Arial, sans-serif";

/** Canvas knows widths by name only. Browsers without this draw the normal width. */
function stretch(ctx: CanvasRenderingContext2D, percent: number): void {
  if (!('fontStretch' in ctx)) return;
  ctx.fontStretch = percent >= 119 ? 'expanded' : percent >= 106 ? 'semi-expanded' : percent >= 94 ? 'normal' : percent >= 81 ? 'semi-condensed' : percent >= 69 ? 'condensed' : 'extra-condensed';
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, weight: number, width = 100, align: CanvasTextAlign = 'left'): number {
  ctx.font = `${weight} ${size}px ${FAMILY}`;
  stretch(ctx, width);
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}

/** Largest size at which `s` fits in `max` pixels, between `min` and `size`. */
function fit(ctx: CanvasRenderingContext2D, s: string, max: number, size: number, min: number, weight: number, width: number): number {
  ctx.font = `${weight} ${size}px ${FAMILY}`;
  stretch(ctx, width);
  const w = ctx.measureText(s).width;
  return w <= max ? size : Math.max(min, Math.floor((size * max) / w));
}

function clip(ctx: CanvasRenderingContext2D, s: string, max: number): string {
  if (ctx.measureText(s).width <= max) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > max) out = out.slice(0, -1);
  return `${out.trimEnd()}…`;
}

function disc(ctx: CanvasRenderingContext2D, parts: DiscPart[], cx: number, cy: number, radius: number): void {
  parts.forEach((p, i) => {
    const [from, to] = sectorAngles(i, parts.length);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale((radius / OUTER) * p.ratio, (radius / OUTER) * p.ratio);
    ctx.fillStyle = '#000';
    const body = new Path2D(wedge(OUTER, from, to));
    ctx.fill(body);
    ctx.save();
    ctx.clip(body);
    ctx.rotate((38 * Math.PI) / 180);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (const w of [26, 21, 17, 13, 9, 6, 3]) {
      ctx.fill(new Path2D(wedge(OUTER, -w, w)));
      ctx.fill(new Path2D(wedge(OUTER, 180 - w, 180 + w)));
    }
    ctx.restore();
    for (const g of grooves(p.sessions, p.recordId, Math.max(5, 56 * Math.max(p.ratio, 0.3)))) {
      ctx.strokeStyle = g.isRecord ? '#fff' : p.color;
      ctx.lineWidth = g.isRecord ? Math.max(g.width, 1.1) : g.width;
      ctx.stroke(new Path2D(arc(g.r, from, to)));
    }
    ctx.restore();
  });
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(cx, cy, (radius * LABEL * 0.18) / OUTER, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCard(ctx: CanvasRenderingContext2D, c: Card): void {
  const two = c.parts.length === 2;
  const many = c.parts.length > 2;
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Fields
  const cx = CARD_W / 2;
  const cy = many ? 410 : 455;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, CARD_W, ART_H);
  ctx.clip();
  c.parts.forEach((p, i) => {
    ctx.fillStyle = p.color;
    if (!many) ctx.fillRect(two ? i * cx : 0, 0, two ? cx + 1 : CARD_W, ART_H);
    else {
      const [from, to] = sectorAngles(i, c.parts.length);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fill(new Path2D(wedge(1600, from, to + 0.2)));
      ctx.restore();
    }
  });
  ctx.restore();
  disc(ctx, c.parts, cx, cy, many ? 320 : 330);

  // Numbers
  if (many) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 800, CARD_W, ART_H - 800);
    const shown = c.gyms.slice(0, 4);
    const w = (CARD_W - PAD * 2) / shown.length;
    shown.forEach((g, i) => {
      const x = PAD + i * w;
      ctx.fillStyle = g.color;
      ctx.fillRect(x, 838, 26, 26);
      ctx.fillStyle = '#fff';
      ctx.font = `650 28px ${FAMILY}`;
      stretch(ctx, 100);
      text(ctx, clip(ctx, g.name, w - 60), x + 38, 861, 28, 650);
      const n = text(ctx, g.value, x, 944, 72, 850, loadWidth(g.fraction));
      text(ctx, c.unit, x + n + 8, 944, 28, 700);
    });
  } else {
    c.gyms.forEach((g, i) => {
      const right = two && i === 1;
      const x = right ? CARD_W - PAD : PAD;
      const align = right ? 'right' : 'left';
      ctx.fillStyle = inkOn(g.color);
      ctx.font = `700 40px ${FAMILY}`;
      stretch(ctx, 100);
      text(ctx, clip(ctx, g.name, (two ? cx : CARD_W) - PAD * 1.5), x, PAD + 34, 40, 700, 100, align);
      const width = loadWidth(g.fraction);
      const size = fit(ctx, g.value, (two ? cx : CARD_W) - PAD * 2 - 60, 170, 80, 850, width);
      if (right) {
        const u = text(ctx, c.unit, x, ART_H - PAD, 48, 700, 100, 'right');
        text(ctx, g.value, x - u - 10, ART_H - PAD, size, 850, width, 'right');
      } else {
        const n = text(ctx, g.value, x, ART_H - PAD, size, 850, width);
        text(ctx, c.unit, x + n + 10, ART_H - PAD, 48, 700);
      }
    });
  }

  // Caption
  ctx.fillStyle = '#000';
  const size = fit(ctx, c.title, CARD_W - PAD * 2, 92, 46, 850, 119);
  ctx.font = `850 ${size}px ${FAMILY}`;
  stretch(ctx, 119);
  text(ctx, clip(ctx, c.title, CARD_W - PAD * 2), PAD, ART_H + 116, size, 850, 119);
  text(ctx, c.line, PAD, ART_H + 176, 34, 450);
  ctx.save();
  ctx.translate(PAD - 5, CARD_H - 122);
  ctx.fill(new Path2D(MARK_RING));
  ctx.fill(new Path2D(MARK_HOLE), 'evenodd');
  ctx.restore();
  text(ctx, 'True PR', PAD + 58, CARD_H - 74, 42, 850, 125);
  text(ctx, c.site, CARD_W - PAD, CARD_H - 76, 30, 650, 100, 'right');
  ctx.restore();
}
