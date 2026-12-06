"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { generatePassword, PASSWORD_RULES } from "@/lib/password";

type Props = Omit<ComponentProps<typeof Input>, "type"> & {
  label: string;
  error?: string;
  /** Called with a freshly generated password; show it so the admin can pass it on. */
  onGenerate?: (password: string) => void;
};

/** Password input for an admin setting someone else's password: show/hide and "Generate". */
export function PasswordField({ label, error, onGenerate, id, ...props }: Props) {
  const [visible, setVisible] = useState(false);
  const fieldId = id ?? props.name ?? "password";
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={fieldId}>{label}</Label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            id={fieldId}
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            spellCheck={false}
            aria-invalid={!!error}
            aria-describedby={`${fieldId}-help`}
            className="pr-9 font-mono"
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-r-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {onGenerate ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onGenerate(generatePassword());
              setVisible(true);
            }}
          >
            <Wand2 /> Generate
          </Button>
        ) : null}
      </div>
      <p id={`${fieldId}-help`} className={error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {error ?? PASSWORD_RULES}
      </p>
    </div>
  );
}
