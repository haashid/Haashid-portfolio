import type { PortfolioData } from "../portfolio-page";

export interface Role {
  id: string;
  position: string;
  company: string;
  /** Months since year 0, so roles can be placed on a timeline. */
  from: number;
  /** Null while the role is still going. */
  to: number | null;
  summary: string;
  points: string[];
  technologies: string[];
  /** Which shape the light takes. */
  shape: "pipeline" | "agents" | "flask" | "browser" | "knot";
}

const month = (year: number, m: number) => year * 12 + m - 1;

/** From the CV. Used until experience is added in the admin panel, which then takes over. */
const ROLES: Role[] = [
  {
    id: "cybersapiens",
    position: "DevOps Intern",
    company: "Cybersapiens",
    from: month(2026, 11),
    to: null,
    summary: "I own DevOps for a six-developer team building Sentinex, an AI-driven security operations platform.",
    points: [
      "Built a GitHub Actions pipeline that deploys staging on every push, so QA always tests the current build.",
      "Set up deployments to run on a locked-down company server with restricted access.",
    ],
    technologies: ["GitHub Actions", "Linux", "SSH", "Git", "Wazuh"],
    shape: "pipeline",
  },
  {
    id: "datavex-ai",
    position: "AI Developer Intern",
    company: "Datavex AI",
    from: month(2026, 3),
    to: month(2026, 8),
    summary: "Co-developed TrueHire, a multi-agent AI interview platform that was then deployed in the company's own hiring process.",
    points: [
      "Built the interview pipeline, where an AI avatar runs the first screening round with live speech-to-text.",
      "Built an evaluation stage where three analyst agents assess each interview and a fourth combines their findings.",
      "Validated it with 50+ concurrent video interviews. A person always makes the final decision.",
    ],
    technologies: ["Python", "FastAPI", "LangGraph", "Claude API", "AWS Speech-to-Text", "Jitsi", "Next.js"],
    shape: "agents",
  },
  {
    id: "theroac",
    position: "Research & Development Intern",
    company: "TheROAC",
    from: month(2025, 12),
    to: month(2026, 1),
    summary: "Evaluated emerging education technologies and their market fit for a student upskilling platform.",
    points: ["Built proof-of-concept systems and documented findings that shaped the platform's development strategy."],
    technologies: [],
    shape: "flask",
  },
  {
    id: "solukraft",
    position: "Web Developer Intern",
    company: "Solukraft",
    from: month(2024, 6),
    to: month(2024, 12),
    summary: "Improved website performance by about 20% through code optimisation across dynamic websites.",
    points: [
      "Resolved 10+ bugs, improving usability and stability.",
      "Coordinated the internship programme and communication between interns and mentors.",
    ],
    technologies: ["HTML5", "CSS", "JavaScript", "REST APIs"],
    shape: "browser",
  },
];

function shapeOf(text: string): Role["shape"] {
  if (/devops|cloud|platform|infrastructure|\bsre\b/i.test(text)) return "pipeline";
  if (/\bai\b|machine learning|\bml\b|agent|data/i.test(text)) return "agents";
  if (/research|r&d/i.test(text)) return "flask";
  if (/web|front|full.?stack|software/i.test(text)) return "browser";
  return "knot";
}

export function buildRoles(experience: PortfolioData["experience"]): Role[] {
  if (!experience.length) return ROLES;
  const at = (value: Date | string) => month(new Date(value).getUTCFullYear(), new Date(value).getUTCMonth() + 1);
  return experience.map((item) => ({
    id: item.id,
    position: item.position,
    company: item.company,
    from: at(item.startDate),
    to: item.isCurrent || !item.endDate ? null : at(item.endDate),
    summary: item.description ?? "",
    points: [...item.responsibilities, ...item.achievements],
    technologies: item.technologies,
    shape: shapeOf(item.position),
  }));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const label = (m: number) => `${MONTHS[m % 12]} ${Math.floor(m / 12)}`;

export const period = (role: Role) =>
  role.to === role.from ? label(role.from) : `${label(role.from)} to ${role.to === null ? "now" : label(role.to)}`;
