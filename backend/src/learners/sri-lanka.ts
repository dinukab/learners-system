/** Sri Lanka reference data and helpers used by learner registration. */

export const DISTRICTS = [
  'Ampara',
  'Anuradhapura',
  'Badulla',
  'Batticaloa',
  'Colombo',
  'Galle',
  'Gampaha',
  'Hambantota',
  'Jaffna',
  'Kalutara',
  'Kandy',
  'Kegalle',
  'Kilinochchi',
  'Kurunegala',
  'Mannar',
  'Matale',
  'Matara',
  'Monaragala',
  'Mullaitivu',
  'Nuwara Eliya',
  'Polonnaruwa',
  'Puttalam',
  'Ratnapura',
  'Trincomalee',
  'Vavuniya',
] as const;
export type District = (typeof DISTRICTS)[number];

/** Upper-case, no spaces: "200931000749", "853400937V". */
export function normalizeNic(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

/** Old (9 digits + V/X) or new (12 digits) National Identity Card number. */
export function isValidNic(value: string): boolean {
  return /^(\d{9}[VX]|\d{12})$/.test(normalizeNic(value)) && nicBirthDate(value) !== null;
}

/**
 * Date of birth encoded in a NIC, as YYYY-MM-DD, or null if it can't be read.
 * The day-of-year counts February as 29 days in every year; 500 is added for women.
 */
export function nicBirthDate(value: string): string | null {
  const nic = normalizeNic(value);
  let year: number;
  let day: number;
  if (/^\d{9}[VX]$/.test(nic)) {
    year = 1900 + Number(nic.slice(0, 2));
    day = Number(nic.slice(2, 5));
  } else if (/^\d{12}$/.test(nic)) {
    year = Number(nic.slice(0, 4));
    day = Number(nic.slice(4, 7));
  } else {
    return null;
  }
  if (day > 500) day -= 500;
  if (day < 1 || day > 366) return null;
  // Walk a leap year (2000) so day 60 is always 29 February.
  const date = new Date(Date.UTC(2000, 0, day));
  const month = date.getUTCMonth() + 1;
  const dom = date.getUTCDate();
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (month === 2 && dom === 29 && !isLeap) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(dom).padStart(2, '0')}`;
}

/** Digits only, Sri Lankan numbers in local form: "+94 77 123 4567" → "0771234567". */
export function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('94') && digits.length === 11) return `0${digits.slice(2)}`;
  return digits;
}

/** Keeps the last 4 characters: "200931000749" → "••••••••0749". */
export function maskSensitive(value: string | null): string | null {
  if (!value) return value;
  if (value.length <= 4) return '•'.repeat(value.length);
  return '•'.repeat(value.length - 4) + value.slice(-4);
}

/** "N.M. Kasun Tharuka Karunarathna" → first "N.M. Kasun Tharuka", last "Karunarathna". */
export function splitName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}
