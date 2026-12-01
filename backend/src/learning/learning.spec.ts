import { describe, expect, it } from 'vitest';
import { parseYouTubeId } from './youtube';
import { cleanRanges, mergeRanges, readRanges, totalSeconds } from './watch-ranges';

describe('parseYouTubeId', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s&list=x', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?si=abc', 'dQw4w9WgXcQ'],
    ['youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('reads %s', (input, id) => {
    expect(parseYouTubeId(input)).toBe(id);
  });

  it.each(['https://vimeo.com/123', 'https://www.youtube.com/watch?v=short', 'https://evil.com/watch?v=dQw4w9WgXcQ', 'not a link', ''])(
    'rejects %s',
    (input) => {
      expect(parseYouTubeId(input)).toBeNull();
    },
  );
});

describe('watch ranges', () => {
  it('cleans, clamps and rounds outwards', () => {
    expect(cleanRanges([[-5, 3.2], [10.7, 12], [20, 20], [95, 120]], 100)).toEqual([[0, 4], [10, 12], [95, 100]]);
  });

  it('merges overlapping and touching ranges', () => {
    const merged = mergeRanges([[30, 40], [0, 10], [5, 15], [15, 20], [39, 45]]);
    expect(merged).toEqual([[0, 20], [30, 45]]);
    expect(totalSeconds(merged)).toBe(35);
  });

  it('counts re-watched seconds once', () => {
    expect(totalSeconds(mergeRanges([[0, 60], [0, 60], [30, 90]]))).toBe(90);
  });

  it('ignores malformed stored data', () => {
    expect(readRanges([[0, 10], [5, 2], 'x', [1.5, 3], null])).toEqual([[0, 10]]);
    expect(readRanges({})).toEqual([]);
  });
});
