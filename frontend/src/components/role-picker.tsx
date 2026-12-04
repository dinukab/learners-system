"use client";

import { Checkbox } from "@/components/ui/checkbox";
import type { Role } from "@/lib/types";

/** Checkbox list of roles. Learner and Super Admin are only offered when `allow*` is set. */
export function RolePicker({
  roles,
  value,
  onChange,
  allowSuperAdmin = false,
  allowLearner = false,
  error,
}: {
  roles: Role[];
  value: string[];
  onChange: (next: string[]) => void;
  allowSuperAdmin?: boolean;
  allowLearner?: boolean;
  error?: string;
}) {
  const options = roles.filter(
    (r) => (allowSuperAdmin || r.key !== "super_admin") && (allowLearner || r.key !== "learner"),
  );
  return (
    <fieldset className="grid gap-2" aria-describedby={error ? "roles-error" : undefined}>
      <legend className="mb-1 text-sm font-medium">Roles</legend>
      {options.map((role) => {
        const checked = value.includes(role.key);
        return (
          <label
            key={role.key}
            className="flex cursor-pointer items-start gap-3 rounded-md border p-2.5 has-data-checked:border-primary/50 has-data-checked:bg-primary/5"
          >
            <Checkbox
              className="mt-0.5"
              checked={checked}
              onCheckedChange={(next) =>
                onChange(next ? [...value, role.key] : value.filter((k) => k !== role.key))
              }
            />
            <span className="grid gap-0.5">
              <span className="text-sm font-medium">{role.name}</span>
              {role.description ? (
                <span className="text-xs text-muted-foreground">{role.description}</span>
              ) : null}
            </span>
          </label>
        );
      })}
      {error ? (
        <p id="roles-error" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
