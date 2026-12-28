import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseStudy, type CaseProject } from "@/components/lab/case-study";
import { getActiveTheme, getPublishedProjectBySlug, getPublishedProjects } from "@/lib/public-data";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };
type Project = Awaited<ReturnType<typeof getPublishedProjects>>[number];

const coverOf = (project: Project) => project.coverImageUrl || `/projects/${project.slug}.jpg`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const project = await getPublishedProjectBySlug(slug);
  if (!project) return { title: "Project not found" };
  return {
    title: `${project.title} | Muhammad Haashid`,
    description: project.shortDescription,
    openGraph: { title: project.title, description: project.shortDescription, images: [coverOf(project)] },
  };
}

const STATES: Record<string, string> = {
  IDEA: "An idea for now",
  IN_DEVELOPMENT: "In development",
  ACTIVE: "Still being worked on",
  COMPLETED: "Finished",
  ARCHIVED: "Archived",
};

function describe(project: Project, index: number): CaseProject {
  const cover = coverOf(project);
  const month = (value: Date | string | null) =>
    value ? new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date(value)) : null;
  const dates = [month(project.startDate), month(project.endDate)].filter(Boolean).join(" to ");
  return {
    slug: project.slug,
    title: project.title,
    summary: project.shortDescription,
    overview: project.fullDescription,
    problem: project.problem,
    solution: project.solution,
    myRole: project.myRole,
    award: project.award,
    technologies: project.technologies ?? [],
    state: [STATES[project.status], dates].filter(Boolean).join(", "),
    cover,
    images: (project.images ?? [])
      .filter((image) => image.url !== cover)
      .map((image) => ({ id: image.id, url: image.url, alt: image.alt || `${project.title} project image` })),
    githubUrl: project.githubUrl,
    demoUrl: project.demoUrl,
    docsUrl: project.docsUrl,
    side: index % 2 ? 1 : -1,
  };
}

export default async function ProjectDetailPage({ params }: Props) {
  const { slug } = await params;
  const [project, all, theme] = await Promise.all([getPublishedProjectBySlug(slug), getPublishedProjects(), getActiveTheme()]);
  if (!project) notFound();

  const index = Math.max(0, all.findIndex((p) => p.slug === slug));
  const following = (index + 1) % all.length;
  const next = all.length > 1 ? describe(all[following], following) : null;
  return <CaseStudy key={slug} project={describe(project, index)} next={next} animate={theme?.enableAnimations !== false} />;
}
