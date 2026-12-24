/**
 * Playable stand-in recordings and chord charts for the sample songs, so the player can be
 * tried and tested without anyone's real recording. Plain synthesised plucked chords.
 */
import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { computePeaks } from '../lib/format';
import type { SeedSong } from './seed-data';

const RATE = 11025;
const ROOTS: Record<string, number> = { C: 48, D: 50, Eb: 51, E: 52, F: 53, G: 55, A: 57, Bb: 58, B: 59 };
const PROGRESSION = [[0, 4, 7, 12], [9, 12, 16, 21], [5, 9, 12, 17], [7, 11, 14, 19]]; // I vi IV V
const SECTIONS = [0.45, 0.6, 1, 0.55, 0.65, 1, 0.8, 1, 0.5]; // intro, verse, chorus … outro

export function synthesise(seconds: number, key: string, tempo: number): Float32Array {
  const out = new Float32Array(seconds * RATE);
  const root = ROOTS[key.replace(/m$/, '')] ?? 55;
  const step = Math.max(1, Math.round((60 / tempo / 2) * RATE)); // eighth notes
  const ring = Math.round(1.1 * RATE);
  for (let n = 0, at = 0; at < out.length; n++, at += step) {
    const chord = PROGRESSION[Math.floor(n / 8) % 4];
    const freq = 440 * 2 ** ((root + chord[[0, 2, 1, 3, 2, 1, 3, 2][n % 8]] - 69) / 12);
    const place = at / out.length;
    const loud = SECTIONS[Math.min(SECTIONS.length - 1, Math.floor(place * SECTIONS.length))] * (n % 8 === 0 ? 1 : 0.7);
    for (let i = 0; i < ring && at + i < out.length; i++) {
      const t = i / RATE;
      const w = 2 * Math.PI * freq * t;
      const attack = Math.min(1, i / 60);
      out[at + i] += loud * attack * Math.exp(-3.2 * t) * 0.16 * (Math.sin(w) + 0.45 * Math.sin(2 * w) + 0.2 * Math.sin(3 * w));
    }
  }
  return out;
}

export function wavFile(samples: Float32Array, rate = RATE): Buffer {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32000), 44 + i * 2);
  return b;
}

/** A one-page PDF with a few lines of text. */
export function chartPdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&');
  const stream = `BT /F1 20 Tf 60 720 Td (${esc(lines[0])}) Tj /F1 13 Tf ${lines.slice(1).map((l) => `0 -26 Td (${esc(l)}) Tj`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
  ];
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => {
    const pos = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return pos;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** Writes the files into a STORAGE_MODE=local folder and returns the SQL that attaches them. */
export function writeDemoFiles(dir: string, songs: SeedSong[]): string[] {
  mkdirSync(join(dir, 'audio'), { recursive: true });
  mkdirSync(join(dir, 'chart'), { recursive: true });
  const sql: string[] = [];
  for (const s of songs) {
    const made = new Map<number, { path: string; peaks: number[] }>(); // versions of equal length share bytes on disk
    for (const v of s.versions) {
      const key = `audio/${randomUUID()}.wav`;
      const path = join(dir, key);
      const same = made.get(v.duration);
      let peaks = same?.peaks;
      if (same) linkSync(same.path, path);
      else {
        const samples = synthesise(v.duration, s.key, s.tempo);
        peaks = computePeaks(samples);
        writeFileSync(path, wavFile(samples));
        made.set(v.duration, { path, peaks });
      }
      sql.push(`update song_versions set audio_key = '${key}', file_size = ${statSync(path).size}, peaks = '{${peaks!.join(',')}}' where id = '${v.id}';`);
    }
    if (s.chart) {
      const key = `chart/${randomUUID()}.pdf`;
      const pdf = chartPdf([s.title, `Key of ${s.key}   ${s.tempo} BPM`, '', '| G      | Em7    | C      | D      |', '| G/B    | C      | Dsus4  | D      |', '| Em7    | C      | G      | D/F#   |']);
      writeFileSync(join(dir, key), pdf);
      sql.push(`update songs set chord_chart_key = '${key}', chord_chart_size = ${pdf.length}, chord_chart_pages = 1 where id = '${s.id}';`);
    }
  }
  return sql;
}
