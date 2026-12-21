// A receipt photo's longest side once shrunk: enough to read it, ~250–400 KB as a JPEG (design README §7).
export const PHOTO_MAX_SIDE = 1600;

// How to resize a `width`×`height` photo so its longest side is at most `max` — one side only, so the
// other keeps the ratio (`{ width }` or `{ height }`) — or null when it's already small enough.
export function shrinkResize(width, height, max = PHOTO_MAX_SIDE) {
  if (Math.max(width, height) <= max) return null;
  return width >= height ? { width: max } : { height: max };
}
