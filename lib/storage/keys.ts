import { randomUUID } from 'node:crypto';

export type UploadKind = 'audio' | 'chart';

/** File types we store, by extension. The stored content type always comes from this table, never from the browser. */
const TYPES: Record<UploadKind, Record<string, string>> = {
  audio: { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav' },
  chart: { pdf: 'application/pdf' },
};

export function extensionOf(fileName: string): string {
  return /\.([a-z0-9]{1,5})$/i.exec(fileName.trim())?.[1].toLowerCase() ?? '';
}

export function contentTypeFor(kind: UploadKind, fileName: string): string | null {
  return TYPES[kind][extensionOf(fileName)] ?? null;
}

export function newKey(kind: UploadKind, fileName: string): string {
  return `${kind}/${randomUUID()}.${extensionOf(fileName)}`;
}

export function isStorageKey(key: string): boolean {
  return /^(audio|chart)\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/.test(key);
}

export function contentTypeOfKey(key: string): string {
  return contentTypeFor(key.startsWith('chart/') ? 'chart' : 'audio', key) ?? 'application/octet-stream';
}
