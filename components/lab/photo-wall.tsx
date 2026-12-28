"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Photo } from "./build-stops";
import styles from "./lab.module.css";

/** Splits photos, in order, into rows of nearly equal total width, so every row fills the wall. */
function balance(ratios: number[], count: number) {
  const n = ratios.length;
  const rows = Math.min(Math.max(1, count), n);
  const sums = [0];
  ratios.forEach((r) => sums.push(sums[sums.length - 1] + r));
  const ideal = sums[n] / rows;
  const cost = Array.from({ length: rows + 1 }, () => new Array<number>(n + 1).fill(Infinity));
  const cut = Array.from({ length: rows + 1 }, () => new Array<number>(n + 1).fill(0));
  cost[0][0] = 0;
  for (let row = 1; row <= rows; row++)
    for (let end = row; end <= n; end++)
      for (let from = row - 1; from < end; from++) {
        const total = cost[row - 1][from] + (sums[end] - sums[from] - ideal) ** 2;
        if (total < cost[row][end]) {
          cost[row][end] = total;
          cut[row][end] = from;
        }
      }
  const result: [number, number][] = [];
  for (let row = rows, end = n; row > 0; row--) {
    result.unshift([cut[row][end], end]);
    end = cut[row][end];
  }
  return result;
}

/** Every photo at once, uncropped, sized so the whole wall fits the screen where it can. */
export function PhotoWall({ photos, onOpen }: { photos: Photo[]; onOpen: (index: number) => void }) {
  const wall = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(3);
  const ratios = useMemo(() => photos.map((p) => p.ratio), [photos]);

  useEffect(() => {
    const element = wall.current;
    if (!element) return;
    const total = ratios.reduce((a, b) => a + b, 0);
    const measure = () => {
      const target = element.clientWidth < 480 ? 145 : Math.min(240, Math.max(165, window.innerHeight * 0.25));
      setCount(Math.max(1, Math.round((total * target) / element.clientWidth)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ratios]);

  return (
    <div ref={wall} className={styles.wall}>
      {balance(ratios, count).map(([from, to]) => (
        <div key={from} className={styles.wallRow}>
          {photos.slice(from, to).map((photo, i) => (
            <button
              key={photo.src}
              type="button"
              className={styles.photo}
              style={{ flexGrow: photo.ratio, aspectRatio: photo.ratio }}
              aria-label={`Open photo: ${photo.caption}`}
              onClick={() => onOpen(from + i)}
            >
              <Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 760px) 60vw, 30vw" unoptimized={photo.external} />
              <span aria-hidden="true">{photo.caption}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
