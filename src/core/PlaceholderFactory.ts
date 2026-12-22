import type { AssetEntry, FrameLayout } from "../data/types";

/**
 * Технические заглушки для отсутствующих ассетов.
 *
 * ВАЖНО: это не графика игры. Заглушки нужны только чтобы игра запускалась и механики
 * можно было проверять до прихода оригинальных ассетов. Каждая заглушка помечена:
 * диагональная штриховка, пурпурная метка в углу и подпись «ЗАГЛУШКА» на крупных изображениях.
 * Как только файл с путём из манифеста появляется в public/, он автоматически заменяет заглушку.
 */
export const STUB_MARK = "#ff2bd6";

export type Painter = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
) => void;

export function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Нарисовать заглушку для ассета. Крупные «иллюстративные» ассеты рисуются в уменьшенном размере. */
export function paintPlaceholder(
  entry: AssetEntry,
  layout?: FrameLayout,
  custom?: Painter,
): HTMLCanvasElement {
  const downscale =
    entry.filter === "linear"
      ? Math.min(1, 640 / Math.max(entry.width, entry.height))
      : 1;
  const w = Math.round(entry.width * downscale);
  const h = Math.round(entry.height * downscale);
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  const color = entry.placeholder?.color ?? "#8a7a5c";
  const kind = entry.placeholder?.kind ?? (entry.frames > 1 ? "icons" : "box");

  if (custom) {
    custom(ctx, w, h);
    return canvas;
  }

  switch (kind) {
    case "gradient": {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, shade(color, 0.25));
      g.addColorStop(1, shade(color, -0.2));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      hatch(ctx, 0, 0, w, h, Math.max(6, Math.round(w / 60)));
      label(ctx, entry.id, w, h);
      break;
    }
    case "band": {
      const [a, b] = entry.placeholder?.band ?? [0.5, 1];
      const y0 = Math.round(a * h);
      const y1 = Math.round(b * h);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = color;
      ctx.fillRect(0, y0, w, y1 - y0);
      ctx.globalAlpha = 1;
      hatch(ctx, 0, y0, w, y1 - y0, Math.max(6, Math.round(w / 60)));
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.font = `${Math.max(8, Math.round(h / 30))}px monospace`;
      ctx.fillText(
        `ЗАГЛУШКА  ${entry.id}`,
        6,
        y0 + Math.max(10, Math.round(h / 24)),
      );
      break;
    }
    case "humanoid":
      paintHumanoidSheet(ctx, entry, layout, color);
      break;
    case "icons":
      paintFrames(ctx, entry, color);
      break;
    default: {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      hatch(ctx, 0, 0, w, h, w >= 64 ? 6 : 4);
      ctx.strokeStyle = shade(color, -0.35);
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
      if (w >= 48 && h >= 32) label(ctx, entry.id, w, h);
    }
  }
  mark(ctx);
  return canvas;
}

/** Набор тайлов-заглушек: каждый тайл — плоский цвет из свойств тайлсета + лёгкий узор. */
export function paintTilesetPlaceholder(
  ctx: CanvasRenderingContext2D,
  tileSize: number,
  columns: number,
  tiles: { id: number; color: string; pattern?: string }[],
): void {
  for (const t of tiles) {
    const x = (t.id % columns) * tileSize;
    const y = Math.floor(t.id / columns) * tileSize;
    ctx.fillStyle = t.color;
    ctx.fillRect(x, y, tileSize, tileSize);
    const dark = shade(t.color, -0.18);
    const light = shade(t.color, 0.12);
    // Детерминированный «шум», чтобы участки карты читались, а не сливались.
    for (let i = 0; i < 10; i++) {
      const px = (t.id * 7 + i * 5) % tileSize;
      const py = (t.id * 3 + i * 11) % tileSize;
      ctx.fillStyle = i % 2 ? dark : light;
      ctx.fillRect(x + px, y + py, 1, 1);
    }
    if (t.pattern === "solid-edge") {
      ctx.fillStyle = dark;
      ctx.fillRect(x, y + tileSize - 2, tileSize, 2);
    } else if (t.pattern === "stripes-h") {
      ctx.fillStyle = dark;
      ctx.fillRect(x, y + 6, tileSize, 2);
      ctx.fillRect(x, y + 11, tileSize, 2);
    } else if (t.pattern === "stripes-v") {
      ctx.fillStyle = dark;
      ctx.fillRect(x + 6, y, 2, tileSize);
      ctx.fillRect(x + 10, y, 2, tileSize);
    } else if (t.pattern === "dots") {
      ctx.fillStyle = light;
      for (const [dx, dy] of [
        [3, 4],
        [10, 2],
        [7, 9],
        [12, 12],
        [2, 12],
      ])
        ctx.fillRect(x + dx, y + dy, 2, 2);
    } else if (t.pattern === "waves") {
      ctx.fillStyle = light;
      ctx.fillRect(x + 2, y + 4, 5, 1);
      ctx.fillRect(x + 9, y + 10, 5, 1);
    } else if (t.pattern === "bricks") {
      ctx.fillStyle = dark;
      ctx.fillRect(x, y + 7, tileSize, 1);
      ctx.fillRect(x + 7, y, 1, 7);
      ctx.fillRect(x + 3, y + 8, 1, 8);
      ctx.fillRect(x + 12, y + 8, 1, 8);
    }
  }
}

function paintHumanoidSheet(
  ctx: CanvasRenderingContext2D,
  entry: AssetEntry,
  layout: FrameLayout | undefined,
  color: string,
): void {
  const fw = entry.frameWidth;
  const fh = entry.frameHeight;
  const [pivotX, pivotY] = layout?.pivot ?? [fw / 2, fh - 2];
  const skin = "#e3c19a";
  const hair = shade(color, -0.45);
  const dirs = ["down", "left", "right", "up"] as const;
  for (const [name, clip] of Object.entries(layout?.animations ?? {})) {
    const rows: [number, string][] =
      clip.rows.all !== undefined
        ? [[clip.rows.all, "down"]]
        : dirs
            .filter((d) => clip.rows[d] !== undefined)
            .map((d) => [clip.rows[d]!, d]);
    for (const [row, dir] of rows) {
      clip.frames.forEach((col, i) => {
        const ox = col * fw;
        const oy = row * fh;
        const fx = ox + pivotX;
        const fy = oy + pivotY;
        const cyc = i % 2;
        const moving = name === "walk" || name === "run";
        const bob = moving
          ? cyc
          : name === "idle"
            ? i === 1 || i === 2
              ? 1
              : 0
            : 0;
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.fillRect(fx - 6, fy - 1, 12, 2); // тень у ног
        if (name === "sleep") {
          ctx.fillStyle = color;
          ctx.fillRect(fx - 12, fy - 9, 20, 7);
          ctx.fillStyle = skin;
          ctx.fillRect(fx + 8, fy - 10, 7, 7);
          ctx.fillStyle = STUB_MARK;
          ctx.fillRect(ox, oy, 2, 2);
          return;
        }
        const sit = name === "sit" ? 5 : 0;
        // Ноги
        ctx.fillStyle = shade(color, -0.3);
        const step = moving ? (i % 3) - 1 : 0;
        ctx.fillRect(fx - 4, fy - 8 + sit, 3, 8 - sit - (step > 0 ? 1 : 0));
        ctx.fillRect(fx + 1, fy - 8 + sit, 3, 8 - sit - (step < 0 ? 1 : 0));
        // Тело
        ctx.fillStyle = color;
        ctx.fillRect(fx - 5, fy - 20 + bob + sit, 10, 13);
        // Голова
        ctx.fillStyle = skin;
        ctx.fillRect(fx - 4, fy - 29 + bob + sit, 8, 9);
        ctx.fillStyle = hair;
        ctx.fillRect(fx - 4, fy - 30 + bob + sit, 8, dir === "up" ? 8 : 3);
        ctx.fillStyle = "#2a1d14";
        if (dir === "down") {
          ctx.fillRect(fx - 2, fy - 25 + bob + sit, 1, 2);
          ctx.fillRect(fx + 1, fy - 25 + bob + sit, 1, 2);
        } else if (dir === "left")
          ctx.fillRect(fx - 3, fy - 25 + bob + sit, 1, 2);
        else if (dir === "right")
          ctx.fillRect(fx + 2, fy - 25 + bob + sit, 1, 2);
        // Действия: условный «инструмент» / «вспышка» — только чтобы видеть фазу клипа.
        const t = clip.frames.length > 1 ? i / (clip.frames.length - 1) : 0;
        if (name === "tool_swing" || name === "water" || name === "interact") {
          const sx = dir === "left" ? -1 : dir === "right" ? 1 : 0;
          const sy = dir === "up" ? -1 : dir === "down" ? 1 : 0;
          ctx.fillStyle = name === "water" ? "#6fb0e0" : "#c8c0b0";
          const reach = Math.round(4 + t * 8);
          ctx.fillRect(
            fx + sx * reach - 2,
            fy - 14 + sy * reach - Math.round((1 - t) * 8),
            4,
            4,
          );
        } else if (name === "cast_magic" || name === "receive_effect") {
          ctx.fillStyle = name === "cast_magic" ? "#a8e0ff" : "#f8e08a";
          const r = Math.round(2 + t * 6);
          ctx.fillRect(fx - r, fy - 34 - r, r * 2, 2);
          ctx.fillRect(fx - 1, fy - 34 - r * 2, 2, r * 2);
        }
        ctx.fillStyle = STUB_MARK;
        ctx.fillRect(ox, oy, 2, 2);
      });
    }
  }
}

function paintFrames(
  ctx: CanvasRenderingContext2D,
  entry: AssetEntry,
  color: string,
): void {
  const fw = entry.frameWidth;
  const fh = entry.frameHeight;
  const cols = Math.max(1, Math.floor(entry.width / fw));
  for (let i = 0; i < entry.frames; i++) {
    const x = (i % cols) * fw;
    const y = Math.floor(i / cols) * fh;
    ctx.fillStyle = shade(color, (i % 3) * 0.08 - 0.08);
    ctx.fillRect(x + 1, y + 1, fw - 2, fh - 2);
    hatch(ctx, x + 1, y + 1, fw - 2, fh - 2, 4);
    ctx.fillStyle = STUB_MARK;
    ctx.fillRect(x, y, 2, 2);
    if (fw >= 16) {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.font = `${Math.max(6, Math.floor(fh / 2.5))}px monospace`;
      ctx.fillText(String(i), x + 3, y + fh - 4);
    }
  }
}

function hatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  step: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = "rgba(0,0,0,0.16)";
  ctx.lineWidth = Math.max(1, step / 4);
  ctx.beginPath();
  for (let d = -h; d < w; d += step) {
    ctx.moveTo(x + d, y + h);
    ctx.lineTo(x + d + h, y);
  }
  ctx.stroke();
  ctx.restore();
}

function label(
  ctx: CanvasRenderingContext2D,
  id: string,
  w: number,
  h: number,
): void {
  const size = Math.max(7, Math.min(28, Math.round(Math.min(w, h) / 10)));
  ctx.font = `${size}px monospace`;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  const lines = ["ЗАГЛУШКА", id];
  lines.forEach((line, i) => {
    const tw = ctx.measureText(line).width;
    ctx.fillText(
      line,
      Math.max(2, (w - tw) / 2),
      h / 2 + (i - 0.5) * size * 1.3 + size / 2,
    );
  });
}

function mark(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = STUB_MARK;
  ctx.fillRect(0, 0, 3, 3);
}

/** Осветлить (amount > 0) или затемнить (amount < 0) цвет #rrggbb. */
export function shade(hex: string, amount: number): string {
  const v = hex.replace("#", "");
  const n = parseInt(
    v.length === 3
      ? v
          .split("")
          .map((c) => c + c)
          .join("")
      : v,
    16,
  );
  const ch = (shift: number) => {
    const c = (n >> shift) & 255;
    const t = amount >= 0 ? c + (255 - c) * amount : c * (1 + amount);
    return Math.max(0, Math.min(255, Math.round(t)));
  };
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Заглушка света и мягких теней: радиальный градиент. Это техническая маска яркости,
 * а не графика — нужна, чтобы проверять ночное освещение до прихода ассетов.
 */
export function radialPainter(color: string, ellipse = false): Painter {
  return (ctx, w, hgt) => {
    ctx.save();
    if (ellipse) ctx.scale(1, hgt / w);
    const r = w / 2;
    const cy = ellipse ? r : hgt / 2;
    const g = ctx.createRadialGradient(r, cy, 0, r, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, ellipse ? w : hgt);
    ctx.restore();
  };
}
