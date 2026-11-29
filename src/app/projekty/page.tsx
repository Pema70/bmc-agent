import type { Metadata } from "next";
import Link from "next/link";
import { createProjectAction } from "@/app/projekty/actions";
import { ProjectForm } from "@/components/projects/project-form";
import { Card, PanelHeader } from "@/components/ui/card";
import { requireSession } from "@/lib/auth/session";
import { listProjectsForUser } from "@/lib/db/projects";
import { PROJECT_ROLE_LABELS } from "@/lib/schemas/project";

export const metadata: Metadata = { title: "Projekty" };

const dateFormat = new Intl.DateTimeFormat("pl-PL", { dateStyle: "medium", timeStyle: "short" });

export default async function ProjectsPage() {
  const session = await requireSession();
  const projects = await listProjectsForUser(session.user.id);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-10 px-4 py-10 sm:px-6 sm:py-14">
      <section className="flex flex-col gap-4">
        <h1 className="text-gradient-title w-fit pb-1 text-4xl leading-tight font-bold sm:text-5xl">Projekty</h1>
        {projects.length === 0 ? (
          <p className="text-muted">Nie masz jeszcze żadnego projektu. Utwórz pierwszy poniżej.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {projects.map((project) => (
              <li key={project.id}>
                <Link
                  href={`/projekty/${project.id}`}
                  className="flex min-h-14 flex-col gap-1 rounded-2xl border border-border bg-surface px-4 py-3.5 shadow-md shadow-black/20 transition-shadow hover:border-primary-from hover:bg-tint hover:shadow-[0_0_0_3px_rgba(125,178,255,0.16)] motion-reduce:transition-none"
                >
                  <span className="flex items-center justify-between gap-4">
                    <span className="font-display text-lg font-bold break-words">{project.name}</span>
                    <span className="shrink-0 rounded-full border border-border bg-tint px-2 py-0.5 text-xs font-bold text-muted">
                      {PROJECT_ROLE_LABELS[project.role]}
                    </span>
                  </span>
                  {project.description ? (
                    <span className="line-clamp-2 text-sm text-muted">{project.description}</span>
                  ) : null}
                  <span className="text-xs text-muted">Zmieniono: {dateFormat.format(project.updatedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="new-project-heading">
        <Card className="shadow-lg shadow-black/30">
          <PanelHeader id="new-project-heading" title="Nowy projekt" />
          <div className="p-5">
            <ProjectForm action={createProjectAction} submitLabel="Utwórz projekt" pendingLabel="Tworzenie…" />
          </div>
        </Card>
      </section>
    </main>
  );
}
