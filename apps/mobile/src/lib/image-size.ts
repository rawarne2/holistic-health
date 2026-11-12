export type Size = { width: number; height: number };

/**
 * Returns the size an image should be scaled down to so its longest edge is at
 * most maxEdge, keeping the aspect ratio. Returns null when it already fits.
 */
export function fitWithin(size: Size, maxEdge: number): Size | null {
  const longest = Math.max(size.width, size.height);
  if (longest <= maxEdge) return null;
  const scale = maxEdge / longest;
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
}
