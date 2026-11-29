"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { ProjectFormState } from "@/app/projekty/actions";
import { FormField } from "@/components/auth/form-field";
import { Button } from "@/components/ui/button";
import { PROJECT_DESCRIPTION_MAX_LENGTH, PROJECT_NAME_MAX_LENGTH } from "@/lib/schemas/project";

type ProjectFormProps = {
  action: (formData: FormData) => Promise<ProjectFormState>;
  submitLabel: string;
  pendingLabel: string;
  initial?: { name: string; description: string };
};

export function ProjectForm({ action, submitLabel, pendingLabel, initial }: ProjectFormProps) {
  const [state, setState] = useState<ProjectFormState | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      setState(await action(formData));
    });
  }

  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;
  const descriptionError = fieldErrors?.description;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <FormField
        label="Nazwa"
        name="name"
        required
        defaultValue={initial?.name}
        error={fieldErrors?.name}
        hint={`Od 1 do ${PROJECT_NAME_MAX_LENGTH} znaków.`}
      />

      <div className="flex flex-col gap-1">
        <label htmlFor="description" className="text-sm font-bold">
          Opis (opcjonalnie)
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          defaultValue={initial?.description}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={descriptionError ? "description-error" : "description-hint"}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-text outline-none focus:border-ring focus:ring-2 focus:ring-ring/30 aria-invalid:border-danger"
        />
        {descriptionError ? (
          <p id="description-error" className="text-sm text-danger">
            {descriptionError}
          </p>
        ) : (
          <p id="description-hint" className="text-sm text-muted">
            Najwyżej {PROJECT_DESCRIPTION_MAX_LENGTH} znaków.
          </p>
        )}
      </div>

      {state ? (
        <p
          role={state.ok ? "status" : "alert"}
          className={
            state.ok
              ? "rounded-xl border border-low-border bg-low-bg px-3 py-2 text-sm text-low-fg"
              : "rounded-xl border border-high-border bg-high-bg px-3 py-2 text-sm text-high-fg"
          }
        >
          {state.message}
        </p>
      ) : null}

      <Button type="submit" disabled={pending} className="min-h-11 self-start">
        {pending ? pendingLabel : submitLabel}
      </Button>
    </form>
  );
}
