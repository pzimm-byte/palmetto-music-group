import { describe, expect, it } from 'vitest';
import { PEAK_COUNT, STATUS_LABEL, avatarTone, barHeights, clamp, computePeaks, dateTile, formatMB, formatTime, formatShortDate, greeting, initials, isStatus, timeAgo } from '@/lib/format';
import { isPublicPath } from '@/lib/auth/mode';

describe('formatTime', () => {
  it('formats seconds as m:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(58)).toBe('0:58');
    expect(formatTime(102)).toBe('1:42');
    expect(formatTime(258)).toBe('4:18');
    expect(formatTime(3600)).toBe('60:00');
  });
  it('floors fractions and clamps negatives', () => {
    expect(formatTime(101.9)).toBe('1:41');
    expect(formatTime(-5)).toBe('0:00');
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-11-09T15:00:00Z');
  it('handles recent and older dates', () => {
    expect(timeAgo(new Date('2026-11-09T14:59:40Z'), now)).toBe('Just now');
    expect(timeAgo(new Date('2026-11-09T14:30:00Z'), now)).toBe('30 min ago');
    expect(timeAgo(new Date('2026-11-09T10:00:00Z'), now)).toBe('5 hours ago');
    expect(timeAgo(new Date('2026-11-08T12:00:00Z'), now)).toBe('Yesterday');
    expect(timeAgo(new Date('2026-11-05T12:00:00Z'), now)).toBe('4 days ago');
    expect(timeAgo(new Date('2026-10-14T12:00:00Z'), now)).toBe('Oct 14');
  });
});

describe('dates are Greenville dates', () => {
  it('an evening upload keeps its own day', () => {
    expect(formatShortDate(new Date('2026-11-10T02:00:00Z'))).toBe('Nov 9'); // 9 PM ET on the 9th
  });
  it('"Yesterday" means the calendar day before', () => {
    const now = new Date('2026-11-09T14:00:00Z'); // 9 AM ET
    expect(timeAgo(new Date('2026-11-09T03:00:00Z'), now)).toBe('Yesterday'); // 10 PM ET the night before
    expect(timeAgo(new Date('2026-11-09T05:30:00Z'), now)).toBe('8 hours ago'); // 12:30 AM ET today
  });
  it('tile shows weekday and time within a week, month and day beyond', () => {
    const now = new Date('2026-11-09T15:00:00Z');
    expect(dateTile(new Date('2026-11-13T00:00:00Z'), now)).toEqual({ top: 'THU', main: '7 PM', long: 'Thursday, November 12 at 7 PM' });
    expect(dateTile(new Date('2026-12-14T17:30:00Z'), now)).toEqual({ top: 'DEC', main: '14', long: 'Monday, December 14 at 12:30 PM' });
    expect(dateTile(new Date('2026-10-01T23:00:00Z'), now).top).toBe('OCT');
  });
});

describe('status helpers', () => {
  it('labels every status', () => {
    expect(STATUS_LABEL.in_review).toBe('In review');
    expect(STATUS_LABEL.review_complete).toBe('Review complete');
    expect(isStatus('draft')).toBe(true);
    expect(isStatus('published')).toBe(false);
    expect(isStatus(undefined)).toBe(false);
  });
});

describe('misc', () => {
  it('initials, clamp, MB', () => {
    expect(initials('Sarah', 'Mitchell')).toBe('SM');
    expect(initials('Jonathan Alexander', 'Montgomery-Whitfield')).toBe('JM');
    expect(clamp(300, 0, 258)).toBe(258);
    expect(clamp(-3, 0, 258)).toBe(0);
    expect(formatMB(6.8 * 1024 * 1024)).toBe('6.8');
    expect(formatMB(100 * 1024 * 1024)).toBe('100');
  });
  it('greeting follows Greenville time', () => {
    expect(greeting(new Date('2026-11-09T13:00:00Z'))).toBe('Good morning'); // 8 AM ET
    expect(greeting(new Date('2026-11-09T19:00:00Z'))).toBe('Good afternoon'); // 2 PM ET
    expect(greeting(new Date('2026-11-10T01:00:00Z'))).toBe('Good evening'); // 8 PM ET
  });
  it('peaks follow the loudness of the recording', () => {
    const samples = Float32Array.from({ length: 6000 }, (_, i) => (i < 3000 ? 0.1 : 0.5) * Math.sin(i));
    const p = computePeaks(samples);
    expect(p).toHaveLength(PEAK_COUNT);
    expect(Math.max(...p)).toBe(100);
    expect(p[5]).toBeLessThan(30);
    expect(p[50]).toBeGreaterThan(90);
    for (const h of barHeights(p)) expect(h >= 6 && h <= 64).toBe(true);
  });
  it('silent, very short and unmeasured recordings still draw', () => {
    expect(computePeaks(new Float32Array(1000))).toEqual(Array(PEAK_COUNT).fill(0));
    expect(computePeaks(new Float32Array(3)).every(Number.isFinite)).toBe(true);
    expect(new Set(barHeights(null)).size).toBe(1);
  });
  it('avatar tone is stable', () => {
    expect(avatarTone('member-1')).toBe(avatarTone('member-1'));
  });
});

describe('public paths', () => {
  it('only auth screens are public', () => {
    expect(isPublicPath('/sign-in')).toBe(true);
    expect(isPublicPath('/forgot-password')).toBe(true);
    expect(isPublicPath('/reset-password')).toBe(true);
    expect(isPublicPath('/api/auth/get-session')).toBe(true);
    expect(isPublicPath('/')).toBe(false);
    expect(isPublicPath('/songs')).toBe(false);
    expect(isPublicPath('/upload')).toBe(false);
    for (const p of ['/admin', '/welcome', '/discuss/general', '/api/audio/x', '/api/chart/x']) expect(isPublicPath(p)).toBe(false);
    expect(isPublicPath('/sign-in-evil')).toBe(false);
  });
});
