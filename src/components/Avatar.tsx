import { useMemo } from 'react';
import { marbleDataUrl } from '../game/effects/textures';

const cache = new Map<number, string>();
export function marbleImg(color: number) {
  if (!cache.has(color)) cache.set(color, marbleDataUrl(color, 96));
  return cache.get(color)!;
}

/** Preset avatars are glass marbles ("marble:N"); uploaded avatars are https URLs. */
export function Avatar({ src, size = 40, alt = '' }: { src?: string; size?: number; alt?: string }) {
  const url = useMemo(() => {
    const m = /^marble:(\d)$/.exec(src ?? '');
    if (m || !src) return marbleImg(m ? Number(m[1]) : 0);
    return src.startsWith('https://') ? src : marbleImg(0);
  }, [src]);
  return <img className="avatar" src={url} width={size} height={size} alt={alt} />;
}
