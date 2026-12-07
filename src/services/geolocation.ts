export type Position = { latitude: number; longitude: number };

/** Two decimals (about 1 km): enough to pick the nearest city, no more precise than the privacy policy promises. */
const roundTo1Km = (value: number) => Math.round(value * 100) / 100;

/**
 * One coarse browser position, used once to suggest the member's city. Never stored or logged.
 * Resolves to null when the API is missing, permission is denied, or no fix arrives in time.
 */
export function detectPosition(timeoutMs = 8000): Promise<Position | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { resolve(null); return; }
    // Some browsers never call back when the permission prompt is ignored, so back the option timeout with our own.
    const guard = setTimeout(() => resolve(null), timeoutMs + 500);
    const done = (position: Position | null) => { clearTimeout(guard); resolve(position); };
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => done(Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude) ? { latitude: roundTo1Km(coords.latitude), longitude: roundTo1Km(coords.longitude) } : null),
        () => done(null),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 600000 },
      );
    } catch {
      done(null);
    }
  });
}
