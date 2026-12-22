/** Строки интерфейса загружаются из public/data/locale/<язык>.json. */
let strings: Record<string, string> = {};

export async function loadLocale(baseUrl: string, lang = "ru"): Promise<void> {
  const res = await fetch(`${baseUrl}data/locale/${lang}.json`);
  strings = await res.json();
}

export function setStrings(s: Record<string, string>): void {
  strings = s;
}

/** t('menu.lastSave', { farm: 'Ручей' }) — подстановка {имя}. Неизвестный ключ возвращается как есть. */
export function t(
  key: string,
  vars: Record<string, string | number> = {},
): string {
  const s = strings[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, k: string) =>
    k in vars ? String(vars[k]) : m,
  );
}
