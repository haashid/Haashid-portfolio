import type { Stop } from "../types";

export const HALL = { halfWidth: 8, height: 10, bay: 6 };

export interface Station {
  stop: Stop;
  /** Where the hall for this stop begins, travelling towards -z. */
  z: number;
  length: number;
  /** Centre of the light shape. */
  focus: [number, number, number];
  camera: [number, number, number];
  look: [number, number, number];
  /** Camera used on portrait screens, where text sits below the subject. */
  tallCamera: [number, number, number];
  tallLook: [number, number, number];
  tallFov: number;
}

const LENGTHS: Record<Stop["kind"], number> = {
  hero: 14,
  about: 12,
  skills: 16,
  experience: 12,
  project: 11,
  champion: 18,
  wins: 9,
  gallery: 13,
  teaching: 28,
  records: 12,
  contact: 14,
};

export function planLab(stops: Stop[]) {
  const stations: Station[] = [];
  let z = 0;

  for (const stop of stops) {
    const length = LENGTHS[stop.kind];
    const s = stop.side;
    let focus: Station["focus"] = [s * 2.5, 2.35, z - 7];
    let camera: Station["camera"] = [-s * 0.9, 1.85, z];
    let look: Station["look"] = [s * 0.35, 2.05, z - 7];
    let tallCamera: Station["camera"] = [s * 0.9, 1.9, z + 1.6];
    let tallLook: Station["look"] = [s * 2.5, 1.25, z - 7];
    let tallFov = 58;

    switch (stop.kind) {
      case "hero":
        focus = [0, 3, z - 4];
        camera = [0, 1.5, z + 13];
        look = [0, 3.35, z - 4];
        tallCamera = [0, 1.6, z + 14];
        tallLook = [0, 2.6, z - 4];
        tallFov = 76;
        break;
      case "skills":
        focus = [s * 2.7, 2.3, z - 8];
        camera = [-s * 2.6, 1.9, z - 0.5];
        look = [s * 1.9, 2.2, z - 8];
        break;
      case "champion":
        focus = [s * 2.3, 3.35, z - 10];
        camera = [-s * 0.8, 1.7, z - 1];
        look = [s * 0.2, 2.9, z - 10];
        tallCamera = [s * 1.2, 1.7, z];
        tallLook = [s * 2.3, 2.0, z - 10];
        break;
      case "wins":
      case "gallery":
        focus = [s * 3, 3, z - 10];
        camera = [-s * 3.6, 2.2, z + 5];
        look = [s * 3.2, 2.7, z - 4];
        tallCamera = [-s * 3.4, 2.2, z + 5];
        tallLook = [s * 6, 1.5, z - 4];
        break;
      case "teaching":
        focus = [0, 0, z - 11];
        camera = [0, 2.5, z - 1];
        look = [-s * 2.4, 1.75, z - 14];
        tallCamera = [0, 2.7, z];
        tallLook = [0, 0.6, z - 12];
        break;
      case "records":
        focus = [s * 2.5, 3, z - 8];
        camera = [0, 1.9, z];
        break;
      case "contact":
        focus = [0, 3, z - 60];
        camera = [0, 2.0, z - 2];
        look = [0, 3.0, z - 30];
        tallCamera = [0, 2.0, z - 1];
        tallLook = [0, 1.2, z - 30];
        tallFov = 62;
        break;
    }

    stations.push({ stop, z, length, focus, camera, look, tallCamera, tallLook, tallFov });
    z -= length;
  }

  return { stations, start: 24, end: z };
}

export type LabPlan = ReturnType<typeof planLab>;
