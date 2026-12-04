"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { useVehicleClasses } from "@/hooks/use-vehicle-classes";
import { cn } from "@/lib/utils";

/** Tick boxes for the licence classes. */
export function ClassPicker({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string[];
  onChange: (codes: string[]) => void;
  disabled?: boolean;
}) {
  const classes = useVehicleClasses();
  return (
    <fieldset className="grid gap-1.5" disabled={disabled}>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {classes.data?.map((c) => {
          const checked = value.includes(c.code);
          return (
            <label
              key={c.code}
              title={c.name}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm",
                checked && "border-primary bg-primary/5",
              )}
            >
              <Checkbox
                checked={checked}
                onCheckedChange={(next) => {
                  const set = new Set(value);
                  if (next) set.add(c.code);
                  else set.delete(c.code);
                  onChange(classes.data.map((x) => x.code).filter((code) => set.has(code)));
                }}
              />
              <span className="font-medium">{c.code}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
