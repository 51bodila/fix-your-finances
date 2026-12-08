import { download } from './ics.js';
import { parse } from '../../engine/parse.js';

export function downloadBackup(text) {
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
  download(`My Finances backup ${date}.txt`, text);
}

export async function readBackupFile(file) {
  const text = await file.text();
  if (!parse(text).some(event => event.type !== 'unknown')) {
    throw new Error('Expected a FORMAT v1 book with at least one known event line.');
  }
  return text;
}
