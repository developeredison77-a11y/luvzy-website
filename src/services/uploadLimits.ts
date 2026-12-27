/**
 * Member upload limits and accepted formats. The server publishes them as `upload_limits` (story settings and profile
 * photo status); the only hardcoded values here are the fallback for an older server that does not send the field.
 */
export type MemberUploadLimits = {
  max_image_bytes?: number | null; max_video_bytes?: number | null; max_video_seconds?: number | null;
  image_types?: string[]; image_extensions?: string[]; video_types?: string[]; video_extensions?: string[];
};
/** The same limits after validation: lists always present, sizes undefined when the server did not say. */
export type ResolvedUploadLimits = {
  maxImageBytes?: number; maxVideoBytes?: number; maxVideoSeconds?: number;
  imageTypes: string[]; imageExtensions: string[]; videoTypes: string[]; videoExtensions: string[];
};
export type UploadKind = 'image' | 'video';

/** What an older server (no `upload_limits`) always allowed. */
const FALLBACK_LISTS = {
  imageTypes: ['image/jpeg', 'image/png', 'image/webp'],
  imageExtensions: ['jpg', 'jpeg', 'png', 'webp'],
  videoTypes: ['video/mp4', 'video/webm'],
  videoExtensions: ['mp4', 'webm'],
};
const LABELS: Record<string, string> = { jpg: 'JPG', png: 'PNG', webp: 'WebP', gif: 'GIF', heic: 'HEIC', mp4: 'MP4', webm: 'WebM' };

const positive = (value: unknown): number | undefined => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
const stringList = (value: unknown, fallback: string[]): string[] => {
  if (!Array.isArray(value)) return fallback;
  const list = value.filter((item): item is string => typeof item === 'string' && item !== '').map((item) => item.toLowerCase());
  return list.length > 0 ? list : fallback;
};

/** `raw` is the server's `upload_limits`; `flat` supplies the older flat story fields when `raw` has no size. */
export function resolveLimits(raw?: MemberUploadLimits | null, flat?: { max_image_bytes?: number | null; max_video_bytes?: number | null; max_video_seconds?: number | null } | null): ResolvedUploadLimits {
  return {
    maxImageBytes: positive(raw?.max_image_bytes) ?? positive(flat?.max_image_bytes),
    maxVideoBytes: positive(raw?.max_video_bytes) ?? positive(flat?.max_video_bytes),
    maxVideoSeconds: positive(raw?.max_video_seconds) ?? positive(flat?.max_video_seconds),
    imageTypes: stringList(raw?.image_types, FALLBACK_LISTS.imageTypes),
    imageExtensions: stringList(raw?.image_extensions, FALLBACK_LISTS.imageExtensions),
    videoTypes: stringList(raw?.video_types, FALLBACK_LISTS.videoTypes),
    videoExtensions: stringList(raw?.video_extensions, FALLBACK_LISTS.videoExtensions),
  };
}

/**
 * Image or video by the browser's MIME type; by extension when the browser gave none (Chrome and Windows often leave a
 * HEIC file's type empty). A file with a different, known type is refused whatever its name says.
 */
export function fileKind(file: { name: string; type: string }, limits: ResolvedUploadLimits): UploadKind | null {
  const type = file.type.toLowerCase();
  if (limits.imageTypes.includes(type)) return 'image';
  if (limits.videoTypes.includes(type)) return 'video';
  if (type !== '' && type !== 'application/octet-stream') return null;
  const extension = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
  if (limits.imageExtensions.includes(extension)) return 'image';
  if (limits.videoExtensions.includes(extension)) return 'video';
  return null;
}

/** The `accept` attribute for a file input: MIME types plus extensions (so HEIC shows up where the browser has no type for it). */
export function acceptAttribute(limits: ResolvedUploadLimits, options: { video?: boolean } = {}): string {
  const types = [...limits.imageTypes, ...(options.video ? limits.videoTypes : [])];
  const extensions = [...limits.imageExtensions, ...(options.video ? limits.videoExtensions : [])];
  return [...types, ...extensions.map((extension) => `.${extension}`)].join(',');
}

/** Display names for extensions: `jpeg` is dropped when `jpg` is there and `heif` when `heic` is; unknown ones are upper-cased. */
export function formatLabels(extensions: string[]): string[] {
  const names = new Set<string>();
  for (const extension of extensions) {
    if (extension === 'jpeg' && extensions.includes('jpg')) continue;
    if (extension === 'heif' && extensions.includes('heic')) continue;
    const key = extension === 'jpeg' ? 'jpg' : extension === 'heif' ? 'heic' : extension;
    names.add(LABELS[key] ?? key.toUpperCase());
  }
  return [...names];
}

/** "JPG, PNG or WebP"; with `oxford`, "JPG, PNG, or WebP". Two items read "JPG or PNG" either way. */
export function formatLabel(extensions: string[], options: { oxford?: boolean } = {}): string {
  const names = formatLabels(extensions);
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} or ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}${options.oxford ? ',' : ''} or ${names[names.length - 1]}`;
}

/** "a" or "an" for a format list, by its first name read letter by letter ("an MP4", "an HEIC", "a JPG"). */
export const formatArticle = (label: string) => { const first = label.split(/[ ,]/)[0]; return (/^[AEFHILMNORSX]/.test(first) && first === first.toUpperCase()) || /^[AEIOU]/i.test(first) ? 'an' : 'a'; };

/** Same rounding as the server's `StoryUploadLimits::megabytes()`: one decimal under 10 MB (a trailing ".0" dropped), whole numbers from there. */
export function megabytes(bytes: number): string {
  const value = bytes / 1024 / 1024;
  const factor = value < 10 ? 10 : 1;
  return String(Math.round(value * factor) / factor);
}
