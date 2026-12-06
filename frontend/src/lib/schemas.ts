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
  // Browsers read "\" as "/" and drop tabs/newlines, so "/\evil.com" or "/<tab>/evil.com" would leave the site.
  if (!next || !next.startsWith("/") || /[\\\s]/.test(next)) return fallback;
  let url: URL;
  try {
    url = new URL(next, "http://same.origin");
  } catch {
    return fallback;
  }
  if (url.origin !== "http://same.origin" || url.pathname.startsWith("/auth")) return fallback;
  return url.pathname + url.search + url.hash;
}

/** Where a user lands after signing in. */
export function homeFor(permissions: string[], isSuperAdmin: boolean): string {
  if (isSuperAdmin || permissions.includes("dashboard.read")) return "/dashboard";
  if (permissions.includes("portal.access")) return "/portal";
  return "/dashboard";
}
