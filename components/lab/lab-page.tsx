"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Github, Linkedin, Mail, Menu, MessageCircle, Trophy, X } from "lucide-react";
import { AiTwinWidget } from "../ai-twin-widget";
import type { PortfolioData } from "../portfolio-page";
import { buildLab } from "./build-stops";
import { period, type Role } from "./experience";
import { fonts } from "./fonts";
import { LabCanvas, type LabProgress } from "./lab-canvas";
import { Lightbox } from "./lightbox";
import { PhotoWall } from "./photo-wall";
import type { Stop } from "./types";
import styles from "./lab.module.css";

const year = (value?: Date | string | null) => (value ? String(new Date(value).getFullYear()) : "");
const span = (start?: Date | string | null, end?: Date | string | null) =>
  [year(start), year(end)].filter((v, i, all) => v && all.indexOf(v) === i).join(" to ");

function Room({
  stop,
  flow,
  wide,
  beside,
  children,
}: {
  stop: Stop;
  /** Long lists scroll normally instead of holding still on screen. */
  flow?: boolean;
  /** Fills the width with cards or photos. The hall dims behind it. */
  wide?: boolean;
  /** Sits next to the words, or above them on phones. */
  beside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={stop.id} data-stop className={styles.room} data-side={stop.side === 1 ? "left" : "right"} data-flow={flow || wide || undefined} data-wide={wide || undefined} data-kind={stop.kind}>
      <div className={styles.frame}>
        <div className={wide ? styles.wide : styles.copy}>{children}</div>
        {beside}
      </div>
    </section>
  );
}

/** The building's floor plan. Doubles as navigation and shows where you are. */
function FloorPlan({ stops, current, dot }: { stops: Stop[]; current: number; dot: React.RefObject<HTMLSpanElement | null> }) {
  const rooms = useMemo(() => {
    const list: { label: string; id: string; from: number; count: number }[] = [];
    stops.forEach((stop, i) => {
      const last = list[list.length - 1];
      if (last?.label === stop.label) last.count++;
      else list.push({ label: stop.label, id: stop.id, from: i, count: 1 });
    });
    return list;
  }, [stops]);
  return (
    <nav className={styles.plan} aria-label="Floor plan">
      {rooms.map((room) => (
        <a
          key={room.id}
          href={`#${room.id}`}
          style={{ flexGrow: room.count }}
          aria-current={current >= room.from && current < room.from + room.count ? "location" : undefined}
        >
          <span>{room.label}</span>
        </a>
      ))}
      <span ref={dot} className={styles.planDot} aria-hidden="true" />
    </nav>
  );
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where each role sits on the timeline, in percent. */
function buildTimeline(roles: Role[]) {
  const start = Math.min(...roles.map((r) => r.from));
  // A role that is still going reaches the end of the bar.
  const end = Math.max(...roles.map((r) => r.to ?? r.from + 1)) + 1;
  const place = (m: number) => ((m - start) / (end - start)) * 100;
  // The first year is labelled where the bar begins. Labels too close to the next one or the end are left out.
  const first = Math.floor(start / 12);
  const years = Array.from({ length: Math.ceil(end / 12) - first }, (_, i) => ({ year: first + i, at: Math.max(start, (first + i) * 12) }))
    .filter(({ at, year }) => Math.min(end, (year + 1) * 12) - at > (end - start) * 0.12)
    .map(({ year, at }) => ({ year, at: place(at) }));
  return { years, bars: roles.map((r) => [place(r.from), r.to === null ? 100 : place(r.to + 1)] as const) };
}

/** Moves the light on the timeline. `at` counts roles, and `hold` is how far through the current one you are. */
function moveTimeline(element: HTMLElement, bars: (readonly [number, number])[], at: number, hold: number) {
  const last = bars.length - 1;
  const show = smooth(Math.min(at + 0.65, last + 0.65 - at) / 0.4);
  const inside = Math.min(last, Math.max(0, at));
  const index = Math.floor(inside);
  const travel = inside - index;
  const [left, right] = bars[index];
  const [nextLeft, nextRight] = bars[Math.min(last, index + 1)];
  // The front edge sets off first and the back edge catches up, so the light stretches between roles.
  const front = smooth(travel / 0.7);
  const back = smooth((travel - 0.3) / 0.7);
  const backwards = nextLeft < left;
  const through = at < 0 ? 0 : at > last ? 1 : hold;
  const set = (name: string, value: number) => element.style.setProperty(name, `${value}%`);
  set("--from", mix(left, nextLeft, backwards ? front : back));
  set("--to", mix(right, nextRight, backwards ? back : front));
  set("--spark", travel ? mix(left, nextRight, travel) : mix(right, left, through));
  element.style.setProperty("--show", String(show));
  element.style.visibility = show ? "visible" : "hidden";
}

/** One timeline for every role, oldest on the left. It stays on screen while its light follows the scroll. */
function Timeline({ ref, roles, stops, line, active }: { ref: React.Ref<HTMLElement>; roles: Role[]; stops: Stop[]; line: ReturnType<typeof buildTimeline>; active: number }) {
  return (
    <nav ref={ref} className={styles.timeline} aria-label="Roles over time">
      <div>
        {roles.map((role, i) => (
          <a
            key={role.id}
            href={`#${stops[i].id}`}
            aria-label={`${role.company}, ${period(role)}`}
            aria-current={i === active ? "step" : undefined}
            style={{ left: `${line.bars[i][0]}%`, width: `calc(${line.bars[i][1] - line.bars[i][0]}% - 3px)` }}
          />
        ))}
        <i className={styles.lit} aria-hidden="true" />
        <i className={styles.spark} aria-hidden="true" />
        {line.years.map(({ year, at }) => (
          <span key={year} style={{ left: `${at}%` }}>{year}</span>
        ))}
      </div>
    </nav>
  );
}

export function LabPage({ data }: { data: PortfolioData }) {
  const lab = useMemo(() => buildLab(data), [data]);
  const { content, name, roles, projects, achievements, winGroups, photos, drawers, workshops, leadership, records } = lab;
  const { stops } = content;
  const { profile, hero } = data;

  const root = useRef<HTMLElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const timeline = useRef<HTMLElement>(null);
  const line = useMemo(() => buildTimeline(roles), [roles]);
  const firstRole = stops.findIndex((s) => s.kind === "experience");
  const anchors = useRef<[number, number][]>([]);
  const [current, setCurrent] = useState(0);
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  /** Turns scroll position into a place in the building. */
  const read = useCallback((): LabProgress => {
    const list = anchors.current;
    if (!list.length) return { progress: 0, hold: 0 };
    const y = window.scrollY;
    for (let i = 0; i < list.length; i++) {
      const [from, to] = list[i];
      if (y <= to || i === list.length - 1) {
        if (y >= from || i === 0) return { progress: i, hold: to > from ? Math.min(1, Math.max(0, (y - from) / (to - from))) : 0.5 };
        const left = list[i - 1][1];
        return { progress: i - 1 + (y - left) / Math.max(1, from - left), hold: 0.5 };
      }
    }
    return { progress: list.length - 1, hold: 1 };
  }, []);

  // Coming back from a case study lands straight at that project, without gliding through the whole hall.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id && window.scrollY === 0) document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
  }, []);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const update = () => {
      const { progress, hold } = read();
      setCurrent(Math.round(progress));
      dot.current?.style.setProperty("--at", String((progress + 0.5) / stops.length));
      if (timeline.current) moveTimeline(timeline.current, line.bars, progress - firstRole, hold);
    };
    const measure = () => {
      const view = window.innerHeight;
      anchors.current = Array.from(element.querySelectorAll<HTMLElement>("[data-stop]"), (section) => {
        const top = section.getBoundingClientRect().top + window.scrollY;
        return [top, Math.max(top, top + section.offsetHeight - view)];
      });
      update();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
    };
  }, [read, stops.length, line, firstRole]);

  const link = (platform: string) => data.socialLinks.find((l) => l.platform === platform)?.url;
  const github = link("github");
  const linkedin = link("linkedin");
  const email = profile?.email;
  const stopOf = (kind: Stop["kind"]) => stops.find((s) => s.kind === kind);
  const projectStops = stops.filter((s) => s.kind === "project");
  const roleStops = stops.filter((s) => s.kind === "experience");
  const winStops = stops.filter((s) => s.kind === "wins");
  const animate = (data.theme as { enableAnimations?: boolean } | null)?.enableAnimations !== false;
  const twin = data.sections.length === 0 || data.sections.some((s) => s.key === "ai-twin" && s.enabled);

  const destinations = [
    ["Experience", roleStops[0]?.id],
    ["Projects", projectStops[0]?.id],
    ["Wins", stopOf("champion")?.id],
    ["Gallery", stopOf("gallery")?.id],
    ["Teaching", stopOf("teaching")?.id],
    ["Contact", "contact"],
  ].filter((d): d is [string, string] => Boolean(d[1]));

  const about = stopOf("about");
  const skills = stopOf("skills");
  const wins = stopOf("champion");
  const gallery = stopOf("gallery");
  const teaching = stopOf("teaching");
  const background = stopOf("records");

  return (
    <main ref={root} className={`${fonts} ${styles.lab}`} data-dim={["wins", "gallery"].includes(stops[current]?.kind) || undefined}>
      <LabCanvas content={content} read={read} animate={animate} />

      <header className={styles.header}>
        <a href="#home" className={styles.brand}>{name}</a>
        <nav className={styles.links} data-open={menu || undefined} aria-label="Main" id="lab-menu">
          {destinations.map(([label, id]) => (
            <a key={id} href={`#${id}`} onClick={() => setMenu(false)}>{label}</a>
          ))}
        </nav>
        <button type="button" className={styles.menu} aria-expanded={menu} aria-controls="lab-menu" aria-label={menu ? "Close menu" : "Open menu"} onClick={() => setMenu(!menu)}>
          {menu ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

      <FloorPlan stops={stops} current={current} dot={dot} />

      <section id="home" data-stop className={styles.hero}>
        <div className={styles.heroCopy}>
          <h1>
            <span className={styles.hidden}>{name}. </span>
            {hero?.heading || "I build systems that solve real problems."}
          </h1>
          <div>
            <p>{hero?.description || profile?.shortBio}</p>
            <div className={styles.actions}>
              {projectStops[0] && <a className={styles.primary} href={`#${projectStops[0].id}`}>See the projects</a>}
              <a className={styles.secondary} href="#contact">Get in touch</a>
            </div>
          </div>
        </div>
      </section>

      {about && (
        <Room
          stop={about}
          beside={
            <figure className={styles.portrait}>
              <Image src="/haashid-cutout.webp" alt={`Portrait of ${name}`} width={696} height={870} sizes="(max-width: 760px) 70vw, 440px" />
            </figure>
          }
        >
          <h2>{profile?.title || "AI engineer and builder"}</h2>
          <p className={styles.lead}>{profile?.shortBio}</p>
          <p>{profile?.fullBio}</p>
          <p className={styles.fact}>{[profile?.location, profile?.availabilityMessage].filter(Boolean).join(". ")}.</p>
        </Room>
      )}

      {skills && (
        <Room stop={skills}>
          <h2>The parts wall</h2>
          <p className={styles.lead}>What I build with, one row per kind of work.</p>
          <dl className={styles.drawers}>
            {drawers.map((group) => (
              <div key={group.id}>
                <dt>{group.name.replace(" / ", " and ")}</dt>
                <dd>{group.skills.map((s) => s.name).join(", ")}</dd>
              </div>
            ))}
          </dl>
        </Room>
      )}

      {roles.length > 0 && <h2 className={styles.hidden}>Experience</h2>}
      {roles.map((role, i) => (
        <Room key={role.id} stop={roleStops[i]}>
          <h3 className={role.position.length > 20 ? styles.longTitle : styles.title}>{role.position}</h3>
          <p className={styles.award}>{role.company}, {period(role)}</p>
          {role.summary && <p className={styles.lead}>{role.summary}</p>}
          {role.points.length > 0 && (
            <ul className={styles.points}>
              {role.points.map((point) => <li key={point}>{point}</li>)}
            </ul>
          )}
          {role.technologies.length > 0 && <p className={styles.fact}>Worked with {role.technologies.join(", ")}.</p>}
        </Room>
      ))}
      {roles.length > 1 && <Timeline ref={timeline} roles={roles} stops={roleStops} line={line} active={current - firstRole} />}

      {projects.length > 0 && <h2 className={styles.hidden}>Projects</h2>}
      {projects.map((project, i) => (
        <Room key={project.id} stop={projectStops[i]}>
          <h3 className={project.title.length > 20 ? styles.longTitle : styles.title}>{project.title}</h3>
          {project.award && (
            <p className={styles.award}>
              <Trophy size={18} aria-hidden="true" /> {project.award.replace(" — ", ", ")}
            </p>
          )}
          <p className={styles.lead}>{project.shortDescription}</p>
          <p className={styles.fact}>
            {project.myRole && <>My role: {project.myRole}. </>}
            {project.technologies.length > 0 && <>Built with {project.technologies.join(", ")}.</>}
          </p>
          <div className={styles.actions}>
            <a className={styles.primary} href={`/projects/${project.slug}`}>Read the case study</a>
            {project.demoUrl && <a className={styles.secondary} href={project.demoUrl} target="_blank" rel="noreferrer">Open the live demo</a>}
            {project.githubUrl && <a className={styles.secondary} href={project.githubUrl} target="_blank" rel="noreferrer">View the code</a>}
          </div>
        </Room>
      ))}

      {wins && (
        <Room stop={wins}>
          <h2>{achievements.length} wins since {Math.min(...achievements.map((a) => Number(a.year)).filter(Boolean))}</h2>
          <p className={styles.lead}>{achievements.map((a) => a.event).join(", ")}.</p>
          <div className={styles.actions}>
            <a className={styles.primary} href="#wins-1">See every win</a>
            <a className={styles.secondary} href="#gallery">Open the gallery</a>
          </div>
        </Room>
      )}

      {winGroups.map((group, i) => (
        <Room key={winStops[i].id} stop={winStops[i]} wide>
          <h2>Wins in {group.years.join(" and ")}</h2>
          <ul className={styles.wins}>
            {group.items.map(({ achievement, photo }) => (
              <li key={achievement.id}>
                {photo ? (
                  <button
                    type="button"
                    className={styles.winPhoto}
                    data-wide={photo.ratio > 1.2 || undefined}
                    aria-label={`Open photo from ${achievement.event}`}
                    onClick={() => setOpen(photos.indexOf(photo))}
                  >
                    {photo.ratio > 1.2 && <Image src={photo.src} alt="" fill sizes="260px" aria-hidden="true" />}
                    <Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 760px) 40vw, 420px" />
                  </button>
                ) : (
                  <div className={styles.winPhoto}><Trophy size={64} strokeWidth={1} aria-hidden="true" /></div>
                )}
                <div className={styles.winText}>
                  <h3>{achievement.title}</h3>
                  <p className={styles.org}>{achievement.event}{group.years.length > 1 && !achievement.event.includes(String(achievement.year)) && `, ${achievement.year}`}</p>
                  {achievement.organization && achievement.organization !== achievement.event && !achievement.event.includes(achievement.organization) && <p>{achievement.organization}</p>}
                  {achievement.description && <p>{achievement.description}</p>}
                  {achievement.verificationUrl && <a href={achievement.verificationUrl} target="_blank" rel="noreferrer">Check this result</a>}
                </div>
              </li>
            ))}
          </ul>
        </Room>
      ))}

      {gallery && (
        <Room stop={gallery} wide>
          <h2>Gallery</h2>
          <PhotoWall photos={photos} onOpen={setOpen} />
        </Room>
      )}

      {teaching && (
        <Room stop={teaching}>
          <h2>Leading and teaching</h2>
          <ul className={styles.roles}>
            {leadership.map((item) => (
              <li key={item.id}>
                <h3>{item.position}</h3>
                <p className={styles.org}>{item.organization.replace(" — ", ", ")}</p>
                {item.description && <p>{item.description}</p>}
              </li>
            ))}
            {workshops.map((item) => (
              <li key={item.id}>
                <h3>{item.eventName}</h3>
                <p className={styles.org}>
                  {[item.role, item.organization, item.audienceSize ? `${item.audienceSize}+ students` : null].filter(Boolean).join(", ")}
                </p>
                {item.description && <p>{item.description}</p>}
                {item.articleUrl && <a href={item.articleUrl} target="_blank" rel="noreferrer">Read the news report</a>}
              </li>
            ))}
          </ul>
        </Room>
      )}

      {background && (
        <Room stop={background} flow={records.education.length + records.certificates.length + records.blogs.length + records.testimonials.length > 2}>
          <h2>Background</h2>
          <ul className={styles.roles}>
            {records.education.map((item) => (
              <li key={item.id}>
                <h3>{[item.degree, item.field].filter(Boolean).join(", ")}</h3>
                <p className={styles.org}>{[item.institution, item.isCurrent && item.endDate ? `completing ${year(item.endDate)}` : span(item.startDate, item.endDate)].filter(Boolean).join(", ")}</p>
                {item.description && <p>{item.description}</p>}
                {item.grade && <p>{item.grade}</p>}
              </li>
            ))}
            {records.certificates.map((item) => (
              <li key={item.id}>
                <h3>{item.name}</h3>
                <p className={styles.org}>{item.organization}</p>
                {(item.verificationUrl || item.fileUrl) && <a href={item.verificationUrl || item.fileUrl || "#"} target="_blank" rel="noreferrer">View the certificate</a>}
              </li>
            ))}
            {records.blogs.map((post) => (
              <li key={post.id}>
                <h3><a href={`/blog/${post.slug}`}>{post.title}</a></h3>
                {post.subtitle && <p>{post.subtitle}</p>}
              </li>
            ))}
            {records.testimonials.map((item) => (
              <li key={item.id}>
                <blockquote>{item.content}</blockquote>
                <p className={styles.org}>{[item.personName, item.role, item.organization].filter(Boolean).join(", ")}</p>
              </li>
            ))}
          </ul>
        </Room>
      )}

      <section id="contact" data-stop className={styles.contact}>
        <div>
          <h2>Let&apos;s build something.</h2>
          <p>
            I&apos;m interested in ambitious engineering problems, AI products, blockchain systems, hackathons, research and technology communities.
          </p>
          <div className={styles.actions}>
            {email && <a className={styles.primary} href={`mailto:${email}`}><Mail size={18} aria-hidden="true" /> Email me</a>}
            {twin && (
              <button type="button" className={styles.secondary} onClick={() => document.getElementById("ai-twin-trigger")?.click()}>
                <MessageCircle size={18} aria-hidden="true" /> Ask my AI twin
              </button>
            )}
          </div>
          <ul className={styles.social}>
            {email && <li>{email}</li>}
            {linkedin && <li><a href={linkedin} target="_blank" rel="noreferrer"><Linkedin size={18} aria-hidden="true" /> LinkedIn</a></li>}
            {github && <li><a href={github} target="_blank" rel="noreferrer"><Github size={18} aria-hidden="true" /> GitHub</a></li>}
          </ul>
        </div>
      </section>

      <Lightbox photos={photos} index={open} onChange={setOpen} />
      {twin && <AiTwinWidget />}
    </main>
  );
}
