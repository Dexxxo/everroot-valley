/**
 * 0.7.21: подсказка при наведении на рисунке ГПТ (Q37 ui_tooltip). Заменяет системный title
 * у ячеек и кнопок: системная подсказка серая, мелкая и выпадает из стиля игры.
 * Только мышь: на телефоне и геймпаде подсказки показывают сами окна (описание предмета).
 */
const tip = document.createElement('div');
tip.className = 'kit-tip';
tip.hidden = true;
let current: HTMLElement | null = null;
let timer = 0;

function textOf(el: HTMLElement): string {
  const t = el.getAttribute('title');
  if (t) {
    el.dataset.tip = t;
    el.removeAttribute('title');
  }
  return el.dataset.tip ?? '';
}

function show(el: HTMLElement, x: number, y: number): void {
  const text = textOf(el);
  if (!text) return;
  const [head, ...rest] = text.split(' — ');
  tip.replaceChildren();
  if (rest.length) {
    const b = document.createElement('b');
    b.textContent = head;
    tip.append(b, rest.join(' — '));
  } else tip.textContent = text;
  tip.hidden = false;
  place(x, y);
}

function place(x: number, y: number): void {
  const r = tip.getBoundingClientRect();
  const nx = Math.min(window.innerWidth - r.width - 8, x + 14);
  const ny = y + 18 + r.height > window.innerHeight - 8 ? y - r.height - 10 : y + 18;
  tip.style.left = `${Math.max(8, nx)}px`;
  tip.style.top = `${Math.max(8, ny)}px`;
}

// Сенсорные экраны без наведения: подсказку не показываем вовсе (ISS-018).
const NO_HOVER = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;

export function installKitTooltip(): void {
  document.body.appendChild(tip);
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || NO_HOVER) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[title], [data-tip]');
    if (!el || el === current) return;
    current = el;
    textOf(el);
    clearTimeout(timer);
    tip.hidden = true;
    timer = window.setTimeout(() => current === el && show(el, e.clientX, e.clientY), 350);
  });
  document.addEventListener('pointermove', (e) => {
    if (!tip.hidden) place(e.clientX, e.clientY);
  });
  document.addEventListener('pointerout', (e) => {
    const to = e.relatedTarget as HTMLElement | null;
    if (current && to && current.contains(to)) return;
    current = null;
    clearTimeout(timer);
    tip.hidden = true;
  });
  document.addEventListener('pointerdown', () => {
    clearTimeout(timer);
    tip.hidden = true;
  });
}
