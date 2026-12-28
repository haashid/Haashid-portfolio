"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Photo } from "./build-stops";
import styles from "./lab.module.css";

interface Props {
  photos: Photo[];
  /** Which photo is open, or null when closed. */
  index: number | null;
  onChange: (index: number | null) => void;
}

/** One photo at full size, with the arrow keys and buttons moving through the rest. */
export function Lightbox({ photos, index, onChange }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = index !== null;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const photo = index === null ? null : photos[index];
  const step = (by: number) => index !== null && onChange((index + by + photos.length) % photos.length);

  return (
    <dialog
      ref={dialog}
      className={styles.lightbox}
      aria-label="Photo viewer"
      onClose={() => onChange(null)}
      onClick={(event) => event.target === event.currentTarget && onChange(null)}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") step(1);
        if (event.key === "ArrowLeft") step(-1);
      }}
    >
      {photo && index !== null && (
        <figure>
          <Image key={photo.src} src={photo.src} alt={photo.alt} width={960} height={Math.round(960 / photo.ratio)} style={{ aspectRatio: photo.ratio, "--ratio": photo.ratio } as React.CSSProperties} unoptimized />
          <figcaption aria-live="polite">
            <span>{photo.caption}</span>
            <span>{index + 1} of {photos.length}</span>
          </figcaption>
          <button type="button" className={styles.round} data-at="previous" aria-label="Previous photo" onClick={() => step(-1)}><ChevronLeft size={22} /></button>
          <button type="button" className={styles.round} data-at="next" aria-label="Next photo" onClick={() => step(1)}><ChevronRight size={22} /></button>
          <button type="button" className={styles.round} data-at="close" aria-label="Close photo" onClick={() => onChange(null)}><X size={20} /></button>
        </figure>
      )}
    </dialog>
  );
}
