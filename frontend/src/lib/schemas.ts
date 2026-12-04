import { z } from "zod";

/** Same rules as the API's (checked again there). */
export const newPasswordSchema = z
  .string()
  .min(8, "At least 8 characters")
  .max(128, "At most 128 characters")
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number");

export const PASSWORD_HINT = "At least 8 characters, with a letter and a number.";

export const setPasswordSchema = z
  .object({
    password: newPasswordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ["confirm"],
    message: "Passwords don't match",
  });
export type SetPassword = z.infer<typeof setPasswordSchema>;

/** Only same-site relative paths are allowed as redirect targets after login. */
export function safeNext(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/auth")) {
    return fallback;
  }
  return next;
}

/** Where a user lands after signing in. */
export function homeFor(permissions: string[], isSuperAdmin: boolean): string {
  if (isSuperAdmin || permissions.includes("dashboard.read")) return "/dashboard";
  if (permissions.includes("portal.access")) return "/portal";
  return "/dashboard";
}
