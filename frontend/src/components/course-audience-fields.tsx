"use client";

import { ClassPicker } from "@/components/class-picker";
import { cn } from "@/lib/utils";
import type { CourseAudience } from "@/lib/learning";

/** Who can see a course: every learner, or learners of chosen classes. */
export function CourseAudienceFields({
  audience,
  classes,
  onChange,
}: {
  audience: CourseAudience;
  classes: string[];
  onChange: (audience: CourseAudience, classes: string[]) => void;
}) {
  const options: { value: CourseAudience; label: string; hint: string }[] = [
    { value: "ALL", label: "All learners", hint: "Everyone with a portal account" },
    { value: "VEHICLE_CLASSES", label: "Some vehicle classes", hint: "Only learners registered for these classes" },
  ];
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Who can watch</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              "flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm",
              audience === o.value && "border-primary bg-primary/5",
            )}
          >
            <input
              type="radio"
              name="audience"
              className="mt-1 accent-primary"
              checked={audience === o.value}
              onChange={() => onChange(o.value, classes)}
            />
            <span>
              <span className="block font-medium">{o.label}</span>
              <span className="text-muted-foreground">{o.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {audience === "VEHICLE_CLASSES" ? (
        <ClassPicker label="Vehicle classes" value={classes} onChange={(codes) => onChange(audience, codes)} />
      ) : null}
    </fieldset>
  );
}
