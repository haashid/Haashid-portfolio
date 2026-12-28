import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { fonts } from "@/components/lab/fonts";
import lab from "@/components/lab/lab.module.css";
import styles from "@/components/lab/case-study.module.css";
import { getPublishedProjects } from "@/lib/public-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Projects | Muhammad Haashid",
  description: "Published engineering projects and case studies by Muhammad Haashid.",
};

export default async function ProjectsIndexPage() {
  const projects = await getPublishedProjects();

  return (
    <main className={`${fonts} ${lab.lab}`} style={{ minHeight: "100svh" }}>
      <header className={lab.header}>
        <Link href="/" className={lab.brand}>Muhammad Haashid</Link>
        <nav className={styles.links} aria-label="Main">
          <Link href="/">Home</Link>
          <Link href="/#contact">Contact</Link>
        </nav>
      </header>
      <div className={styles.index}>
        <h1>Projects</h1>
        <p>{projects.length ? "Pick one to see the problem behind it and how it works." : "No projects are published yet."}</p>
        <ul className={styles.cards}>
          {projects.map((project, i) => {
            const cover = project.coverImageUrl || `/projects/${project.slug}.jpg`;
            return (
              <li key={project.id}>
                <Image src={cover} alt="" width={1376} height={768} loading={i < 2 ? "eager" : "lazy"} sizes="(max-width: 760px) 94vw, 620px" unoptimized={!cover.startsWith("/")} />
                <div>
                  <h2><Link href={`/projects/${project.slug}`}>{project.title}</Link></h2>
                  {project.award && <p className={styles.award}>{project.award.replace(" — ", ", ")}</p>}
                  <p>{project.shortDescription}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
