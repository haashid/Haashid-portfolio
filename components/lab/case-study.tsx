"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Trophy } from "lucide-react";
import { fonts } from "./fonts";
import { LabCanvas, type LabProgress } from "./lab-canvas";
import type { LabContent, Stop } from "./types";
import lab from "./lab.module.css";
import styles from "./case-study.module.css";

export interface CaseProject {
  slug: string;
  title: string;
  summary: string;
  overview: string | null;
  problem: string | null;
  solution: string | null;
  myRole: string | null;
  award: string | null;
  technologies: string[];
  state: string;
  cover: string;
  images: { id: string; url: string; alt: string }[];
  githubUrl: string | null;
  demoUrl: string | null;
  docsUrl: string | null;
  /** The side the light stands on, the same as on the home page. */
  side: Stop["side"];
}

/** Uploaded images live on another host, so only local ones are resized. */
const external = (src: string) => !src.startsWith("/");
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** One project up close. Its light breaks up as you read, then gathers into the next project's shape. */
export function CaseStudy({ project, next, animate }: { project: CaseProject; next: CaseProject | null; animate: boolean }) {
  const story = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState(false);
  const { slug, side } = project;
  const nextSlug = next?.slug;

  const content = useMemo<LabContent>(() => {
    const stop = (id: string, at: Stop["side"]): Stop => ({ kind: "project", id, label: "Projects", slug: id, side: at });
    return {
      stops: [stop(slug, side), ...(nextSlug ? [stop(nextSlug, side === 1 ? -1 : 1)] : [])],
      signs: { hero: "", champion: "", teaching: "" },
      drawers: [],
      photos: [],
      posters: [],
      trophyCount: 0,
    };
  }, [slug, side, nextSlug]);

  const read = useCallback((): LabProgress => {
    const box = story.current?.getBoundingClientRect();
    if (!box) return { progress: 0, hold: 0.5 };
    const view = window.innerHeight;
    // Scattered while the story fills the screen, whole again at either end.
    const leave = clamp((view * 0.9 - box.top) / (view * 0.6));
    const arrive = clamp((view * 0.7 - box.bottom) / (view * 0.6));
    return { progress: leave * 0.5 + arrive * 0.5, hold: 0.5 };
  }, []);

  useEffect(() => {
    const update = () => {
      const { progress } = read();
      setReading(progress > 0.35 && progress < 0.65);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [read, slug]);

  const facts = [
    ["Built with", project.technologies.join(", ")],
    ["My role", project.myRole],
    ["Where it stands", project.state],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));

  return (
    <main className={`${fonts} ${lab.lab}`} data-dim={reading || undefined}>
      <LabCanvas content={content} read={read} animate={animate} awake />

      <header className={lab.header}>
        <Link href="/" className={lab.brand}>Muhammad Haashid</Link>
        <nav className={styles.links} aria-label="Main">
          <Link href={`/#project-${slug}`}>Back</Link>
          <Link href="/projects">All projects</Link>
        </nav>
      </header>

      <section className={`${lab.room} ${styles.opening}`} data-side={side === 1 ? "left" : "right"} data-flow>
        <div className={lab.frame}>
          <div className={lab.copy}>
            <h1 className={project.title.length > 20 ? lab.longTitle : styles.title}>{project.title}</h1>
            {project.award && (
              <p className={lab.award}><Trophy size={18} aria-hidden="true" /> {project.award.replace(" — ", ", ")}</p>
            )}
            <p className={lab.lead}>{project.summary}</p>
            <div className={lab.actions}>
              {project.demoUrl && <a className={lab.primary} href={project.demoUrl} target="_blank" rel="noreferrer">Open the live demo</a>}
              {project.githubUrl && <a className={project.demoUrl ? lab.secondary : lab.primary} href={project.githubUrl} target="_blank" rel="noreferrer">View the code</a>}
              {project.docsUrl && <a className={lab.secondary} href={project.docsUrl} target="_blank" rel="noreferrer">Read the docs</a>}
            </div>
          </div>
        </div>
      </section>

      <div ref={story} className={styles.story}>
        <figure className={styles.cover}>
          <Image src={project.cover} alt={`${project.title} on screen`} width={1376} height={768} loading="eager" sizes="(max-width: 1200px) 94vw, 1180px" unoptimized={external(project.cover)} />
        </figure>
        <div className={styles.columns}>
          {project.problem && <section><h2>The problem</h2><p>{project.problem}</p></section>}
          {project.solution && <section><h2>The solution</h2><p>{project.solution}</p></section>}
        </div>
        <div className={styles.details}>
          {project.overview && <section><h2>More about it</h2><p>{project.overview}</p></section>}
          {facts.length > 0 && (
            <dl>
              {facts.map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          )}
        </div>
        {project.images.length > 0 && (
          <div className={styles.images}>
            {project.images.map((image) => (
              <figure key={image.id} className={styles.cover}>
                <Image src={image.url} alt={image.alt} width={960} height={640} sizes="(max-width: 760px) 94vw, 580px" unoptimized={external(image.url)} />
              </figure>
            ))}
          </div>
        )}
      </div>

      {next && (
        <section className={`${lab.room} ${styles.next}`} data-side={side === 1 ? "right" : "left"} data-flow>
          <div className={lab.frame}>
            <div className={lab.copy}>
              <h2 className={lab.longTitle}>Next up, {next.title}</h2>
              <p className={lab.lead}>{next.summary}</p>
              <div className={lab.actions}>
                <Link className={lab.primary} href={`/projects/${next.slug}`}>Read the case study</Link>
                <Link className={lab.secondary} href="/projects">See all projects</Link>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
