/** Same rules as the API: 8+ characters with a letter and a number. */
export const PASSWORD_RULES = "At least 8 characters, with a letter and a number.";

export function passwordProblem(value: string): string | null {
  if (value.length < 8) return "At least 8 characters";
  if (value.length > 128) return "At most 128 characters";
  if (!/[A-Za-z]/.test(value)) return "Add a letter";
  if (!/[0-9]/.test(value)) return "Add a number";
  return null;
}

/**
 * A random password that is easy to read out or type from a phone:
 * no look-alike characters (0/O, 1/l/I), always letters and digits.
 */
export function generatePassword(length = 10): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = letters + digits;
  const pick = (set: string) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  const chars = [pick(letters), pick(digits), ...Array.from({ length: length - 2 }, () => pick(all))];
  // Shuffle so the letter and digit aren't always first.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
