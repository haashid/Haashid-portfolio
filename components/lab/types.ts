export type StopKind =
  | "hero"
  | "about"
  | "skills"
  | "experience"
  | "project"
  | "champion"
  | "wins"
  | "gallery"
  | "teaching"
  | "records"
  | "contact";

/** One place the camera rests. Each stop matches one <section data-stop> on the page. */
export interface Stop {
  kind: StopKind;
  id: string;
  label: string;
  /** Project slug or kind of role, used to pick the shape the light takes. */
  slug?: string;
  /** Which side of the frame the 3D subject sits on. Text takes the other side. */
  side: 1 | -1;
}

export interface LabContent {
  stops: Stop[];
  signs: { hero: string; champion: string; teaching: string };
  drawers: { name: string; items: string[] }[];
  photos: { src: string; ratio: number }[];
  posters: { src: string; ratio: number }[];
  trophyCount: number;
}
