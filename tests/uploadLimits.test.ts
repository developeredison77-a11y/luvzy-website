import { describe, expect, it } from 'vitest';
import { acceptAttribute, fileKind, formatArticle, formatLabel, megabytes, resolveLimits } from '../src/services/uploadLimits';

const MB = 1024 * 1024;
const full = {
  max_image_bytes: 10 * MB, max_video_bytes: 40 * MB, max_video_seconds: 60,
  image_types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'],
  image_extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'],
  video_types: ['video/mp4', 'video/webm'], video_extensions: ['mp4', 'webm'],
};
const file = (name: string, type: string) => ({ name, type });

describe('resolveLimits', () => {
  it('uses the server upload_limits', () => {
    const limits = resolveLimits(full, { max_image_bytes: 1 });
    expect(limits).toMatchObject({ maxImageBytes: 10 * MB, maxVideoBytes: 40 * MB, maxVideoSeconds: 60, imageExtensions: full.image_extensions });
  });

  it('falls back to today\'s formats and the flat story sizes when upload_limits is missing', () => {
    const limits = resolveLimits(undefined, { max_image_bytes: 6 * MB, max_video_bytes: 7 * MB, max_video_seconds: 30 });
    expect(limits).toEqual({
      maxImageBytes: 6 * MB, maxVideoBytes: 7 * MB, maxVideoSeconds: 30,
      imageTypes: ['image/jpeg', 'image/png', 'image/webp'], imageExtensions: ['jpg', 'jpeg', 'png', 'webp'],
      videoTypes: ['video/mp4', 'video/webm'], videoExtensions: ['mp4', 'webm'],
    });
  });

  it('has no size when nothing says one (profile photo on an old server)', () => {
    expect(resolveLimits().maxImageBytes).toBeUndefined();
  });

  it('ignores malformed values', () => {
    const limits = resolveLimits({ max_image_bytes: -1, image_types: [], image_extensions: 'jpg' as never, video_extensions: [3, 'MP4'] as never });
    expect(limits.maxImageBytes).toBeUndefined();
    expect(limits.imageTypes).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(limits.imageExtensions).toEqual(['jpg', 'jpeg', 'png', 'webp']);
    expect(limits.videoExtensions).toEqual(['mp4']);
  });
});

describe('fileKind', () => {
  const limits = resolveLimits(full);
  it('reads the MIME type first', () => {
    expect(fileKind(file('a.bin', 'image/gif'), limits)).toBe('image');
    expect(fileKind(file('a.bin', 'video/webm'), limits)).toBe('video');
  });
  it('uses the extension when the browser gives no type (HEIC)', () => {
    expect(fileKind(file('IMG_1.HEIC', ''), limits)).toBe('image');
    expect(fileKind(file('clip.MP4', 'application/octet-stream'), limits)).toBe('video');
  });
  it('refuses a known foreign type whatever the name says, and unknown names', () => {
    expect(fileKind(file('x.png', 'application/pdf'), limits)).toBeNull();
    expect(fileKind(file('notes', ''), limits)).toBeNull();
    expect(fileKind(file('x.gif', ''), resolveLimits())).toBeNull();
  });
});

describe('labels and attributes', () => {
  it('prints today\'s exact hints for the fallback lists', () => {
    const limits = resolveLimits();
    expect(formatLabel(limits.imageExtensions)).toBe('JPG, PNG or WebP');
    expect(formatLabel(limits.imageExtensions, { oxford: true })).toBe('JPG, PNG, or WebP');
    expect(formatLabel(limits.videoExtensions)).toBe('MP4 or WebM');
  });
  it('drops jpeg when jpg is present and heif when heic is, and upper-cases unknown ones', () => {
    expect(formatLabel(full.image_extensions)).toBe('JPG, PNG, WebP, GIF or HEIC');
    expect(formatLabel(['jpg', 'jpeg', 'avif'], { oxford: true })).toBe('JPG or AVIF');
    expect(formatLabel(['jpeg'])).toBe('JPG');
    expect(formatLabel([])).toBe('');
  });
  it('picks a or an', () => {
    expect(['JPG', 'MP4', 'HEIC', 'WebM', 'GIF'].map(formatArticle)).toEqual(['a', 'an', 'an', 'a', 'a']);
  });
  it('builds accept from types and extensions', () => {
    const limits = resolveLimits(full);
    expect(acceptAttribute(limits)).toBe('image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif');
    expect(acceptAttribute(limits, { video: true })).toContain('video/mp4,video/webm,.jpg');
    expect(acceptAttribute(limits, { video: true })).toMatch(/\.mp4,\.webm$/);
  });
  it('formats megabytes', () => {
    expect(megabytes(10 * MB)).toBe('10');
    expect(megabytes(6.5 * MB)).toBe('6.5');
    expect(megabytes(10500 * 1024)).toBe('10');
    expect(megabytes(40959 * 1024)).toBe('40');
    expect(megabytes(9.96 * MB)).toBe('10');
    expect(megabytes(1.25 * MB)).toBe('1.3');
    expect(megabytes(MB + 1)).toBe('1');
  });
});
