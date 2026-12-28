"use client";

import { useEffect, useRef, useState } from "react";
import type { Lab } from "./scene/create-lab";
import type { LabContent } from "./types";
import styles from "./lab.module.css";

export interface LabProgress {
  progress: number;
  hold: number;
}

interface Props {
  content: LabContent;
  /** Reads where the visitor is. Called on every scroll. */
  read: () => LabProgress;
  /** The admin theme can switch animation off. */
  animate: boolean;
  /** Start with the lights already on, for pages opened from inside the hall. */
  awake?: boolean;
}

/** The 3D hall behind the page. Decorative: everything it shows is also in the HTML. */
export function LabCanvas({ content, read, animate, awake = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let lab: Lab | null = null;
    let cancelled = false;
    const canvas = document.createElement("canvas");
    element.appendChild(canvas);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      const { progress, hold } = read();
      lab?.setProgress(progress, hold);
    };
    const resize = () => {
      lab?.resize(element.clientWidth, element.clientHeight);
      update();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "mouse")
        lab?.setPointer((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
    };

    async function start() {
      const family = getComputedStyle(element as HTMLElement).fontFamily;
      const textFont = getComputedStyle((element as HTMLElement).parentElement ?? document.body).fontFamily;
      const [{ createLab }] = await Promise.all([
        import("./scene/create-lab"),
        document.fonts.load(`800 40px ${family}`).catch(() => []),
        document.fonts.load(`600 40px ${textFont}`).catch(() => []),
      ]);
      if (cancelled) return;
      lab = createLab(canvas, {
        content,
        font: family,
        textFont,
        still: reduced.matches || !animate,
        light: window.matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 8) <= 4,
        progress: read().progress,
        awake,
      });
      resize();
      setReady(true);
    }
    // Without WebGL the page keeps its plain dark background and all of its content.
    start().catch((error) => console.warn("The 3D lab could not start.", error));

    const observer = new ResizeObserver(resize);
    observer.observe(element);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelled = true;
      observer.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("pointermove", move);
      lab?.dispose();
      canvas.remove();
    };
  }, [content, read, animate, awake]);

  return <div ref={host} className={styles.canvas} data-ready={ready} aria-hidden="true" />;
}
