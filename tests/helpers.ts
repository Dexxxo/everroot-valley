import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const ROOT = resolve(__dirname, '..');
export function readJson<T = any>(rel: string): T {
  return JSON.parse(readFileSync(resolve(ROOT, 'public', rel), 'utf8')) as T;
}
