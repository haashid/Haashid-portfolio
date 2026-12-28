import type { PortfolioData } from "../portfolio-page";
import { buildRoles } from "./experience";
import type { LabContent, Stop } from "./types";

export interface Photo {
  src: string;
  /** Width divided by height. */
  ratio: number;
  caption: string;
  alt: string;
  /** Links a photo to its result by event name. */
  match?: RegExp;
  /** Uploaded through the admin panel, so served from another host. */
  external?: boolean;
}

const file = (name: string) => `/achievements/${name}.jpg`;

/** Every photo on the site, in the order it hangs in the gallery. */
const PHOTOS: Photo[] = [
  { src: file("iit-blockchain-summit"), ratio: 480 / 600, caption: "East India Blockchain Summit 2.0, IIT Kharagpur", alt: "The team with the second runner-up cheque at the East India Blockchain Summit 2.0", match: /blockchain summit/i },
  { src: file("vexstorm-champion"), ratio: 800 / 449, caption: "VEXSTORM 2026, Sahyadri College", alt: "Haashid's team receiving the VEXSTORM 2026 prize at Sahyadri College", match: /vexstorm/i },
  { src: file("hacktofuture-runnerup"), ratio: 480 / 640, caption: "HackToFuture 4.0, St Joseph Engineering College", alt: "Haashid holding the HackToFuture 4.0 prize cheque", match: /hacktofuture/i },
  { src: file("codesprint-national"), ratio: 800 / 533, caption: "CodeSprint 2026, St Aloysius", alt: "The CodeSprint 2026 closing ceremony at St Aloysius", match: /codesprint/i },
  { src: file("yenexa-winner"), ratio: 480 / 640, caption: "Yenexa 2026", alt: "Haashid holding a trophy at Yenexa 2026" },
  { src: file("hackothsava-2nd"), ratio: 480 / 600, caption: "Hackothsava 2025", alt: "Poster congratulating the second-place team at Hackothsava 2025", match: /hackoth?sava/i },
  { src: file("ach-extra-16"), ratio: 480 / 720, caption: "Google Student Ambassador 2026", alt: "Poster congratulating Haashid on being selected as a Google Student Ambassador" },
  { src: file("nitte-prabhava"), ratio: 800 / 533, caption: "Udbhava, Nitte Institute of Professional Education", alt: "Haashid on stage with guests at the Nitte Institute of Professional Education", match: /udbhava/i },
  { src: file("chakravyuha-runners"), ratio: 480 / 600, caption: "Chakravyuha Hackathon 2K26", alt: "Poster congratulating the runners-up at Chakravyuha Hackathon 2K26", match: /2k26/i },
  { src: file("buildx-poster"), ratio: 480 / 416, caption: "BUILDX Workshop, BIT Polytechnic", alt: "Poster for the BUILDX workshop on building an RC car" },
  { src: file("ach-extra-4"), ratio: 480 / 640, caption: "Receiving an award envelope", alt: "Haashid and a fellow student holding an award envelope" },
  { src: file("pragyatha-1st"), ratio: 480 / 640, caption: "Pragyatha-25 Entrophosis, Malnad College of Engineering", alt: "Poster congratulating the first-place team at Malnad College of Engineering", match: /entrorphosis/i },
  { src: file("ach-extra-1"), ratio: 1, caption: "Hack Summit 2024", alt: "Third place at Hack Summit", match: /hack summit/i },
  { src: file("pace-nirman-winners"), ratio: 480 / 600, caption: "PACE Nirman-25", alt: "Poster congratulating the winners of PACE Nirman-25" },
  { src: file("ach-extra-3"), ratio: 1, caption: "SenseIT workshop, Bearys Institute of Emerging Sciences", alt: "Poster for the SenseIT workshop on hardware and IoT devices" },
  { src: file("ach-extra-5"), ratio: 480 / 640, caption: "Appreciation from FESA, P.A. College of Engineering", alt: "Engraved plaque presented to Haashid by the first-year engineering students association" },
];

/** These two hang beside the lecture hall. The rest line the trophy hall. */
const POSTERS = PHOTOS.filter((p) => /buildx|ach-extra-3/.test(p.src));

type Achievement = PortfolioData["achievements"][number];

/** Splits results into screens by year, newest first. Small years share a screen. */
function groupWins(achievements: Achievement[], size = 5) {
  const yearOf = (a: Achievement) => a.year || "earlier years";
  const years = [...new Set(achievements.map(yearOf))].sort((a, b) => (Number(b) || 0) - (Number(a) || 0));
  const groups: { years: string[]; items: { achievement: Achievement; photo?: Photo }[] }[] = [];
  for (const year of years) {
    const items = achievements
      .filter((a) => yearOf(a) === year)
      .map((achievement) => ({ achievement, photo: PHOTOS.find((p) => p.match?.test(achievement.event)) }));
    const last = groups[groups.length - 1];
    if (last && last.items.length + items.length <= size) {
      last.years.push(year);
      last.items.push(...items);
    } else groups.push({ years: [year], items });
  }
  return groups;
}

export function buildLab(data: PortfolioData) {
  const enabled = (key: string) => data.sections.length === 0 || data.sections.some((s) => s.key === key && s.enabled);

  const projects = enabled("projects") ? data.projects : [];
  const achievements = enabled("achievements") ? data.achievements : [];
  const drawers = enabled("skills") ? data.skillCategories.filter((c) => c.skills.length > 0) : [];
  const workshops = enabled("workshops") ? data.workshops : [];
  // A workshop listed under both headings should only appear once.
  const leadership = (enabled("leadership") ? data.leadership : []).filter(
    (l) => !workshops.some((w) => l.organization.toLowerCase().includes(w.eventName.toLowerCase())),
  );
  const roles = enabled("experience") ? buildRoles(data.experience) : [];
  const records = {
    education: enabled("education") ? data.education : [],
    certificates: enabled("certificates") ? data.certificates : [],
    blogs: enabled("blog") ? data.blogs.slice(0, 3) : [],
    testimonials: enabled("testimonials") ? data.testimonials : [],
  };
  const hasRecords = Object.values(records).some((list) => list.length > 0);

  const winGroups = groupWins(achievements);
  const photos: Photo[] = [
    ...(achievements.length ? PHOTOS : []),
    ...(enabled("gallery") ? data.gallery : []).map((item) => {
      const caption = item.caption || item.description || "From the gallery";
      return { src: item.imageUrl, ratio: 4 / 3, caption, alt: caption, external: true };
    }),
  ];

  const stops: Stop[] = [{ kind: "hero", id: "home", label: "Entrance", side: 1 }];
  if (enabled("about")) stops.push({ kind: "about", id: "about", label: "About", side: 1 });
  if (drawers.length) stops.push({ kind: "skills", id: "skills", label: "Skills", side: 1 });
  roles.forEach((role, i) =>
    stops.push({
      kind: "experience",
      id: `experience-${role.id}`,
      label: "Experience",
      slug: role.shape,
      side: i % 2 ? 1 : -1,
    }),
  );
  projects.forEach((p, i) =>
    stops.push({ kind: "project", id: `project-${p.slug}`, label: "Projects", slug: p.slug, side: i % 2 ? 1 : -1 }),
  );
  if (achievements.length) stops.push({ kind: "champion", id: "wins", label: "Wins", side: 1 });
  winGroups.forEach((_, i) => stops.push({ kind: "wins", id: `wins-${i + 1}`, label: "Wins", side: i % 2 ? -1 : 1 }));
  if (photos.length) stops.push({ kind: "gallery", id: "gallery", label: "Gallery", side: 1 });
  if (leadership.length || workshops.length) stops.push({ kind: "teaching", id: "teaching", label: "Teaching", side: 1 });
  if (hasRecords) stops.push({ kind: "records", id: "records", label: "Background", side: 1 });
  stops.push({ kind: "contact", id: "contact", label: "Contact", side: 1 });

  const name = data.profile?.name || "Muhammad Haashid";
  const reach = `${data.profile?.fullBio ?? ""} ${data.profile?.shortBio ?? ""}`.match(/(\d+\+?)\s+students/i)?.[1];

  const content: LabContent = {
    stops,
    signs: {
      hero: name.split(/\s+/).pop() ?? name,
      champion: achievements.length ? `${achievements.length} wins` : "",
      teaching: reach ? `${reach} students` : "Workshops",
    },
    drawers: drawers.map((c) => ({ name: c.name, items: c.skills.map((s) => s.name) })),
    photos: PHOTOS.filter((p) => !POSTERS.includes(p)).map(({ src, ratio }) => ({ src, ratio })),
    posters: POSTERS.map(({ src, ratio }) => ({ src, ratio })),
    trophyCount: achievements.length,
  };

  return { content, name, roles, projects, achievements, winGroups, photos, drawers, workshops, leadership, records };
}
