export interface PortalLink {
  url: string;
  createdAt: string;
  lastUsedAt: string | null;
  useCount: number;
}

/**
 * A Sri Lankan mobile number in WhatsApp's international form (no +):
 * 0771234567 / 077 123 4567 / +94771234567 → 94771234567.
 * Null when it isn't a mobile number (landlines can't receive WhatsApp).
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("94")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.slice(1);
  // Sri Lankan mobiles are 7X XXX XXXX.
  return /^7\d{8}$/.test(digits) ? `94${digits}` : null;
}

/** The WhatsApp message: Sinhala first, then English, the link on its own line. */
export function portalLinkMessage(name: string, school: string, url: string): string {
  return [
    `ආයුබෝවන් ${name},`,
    `${school} හි ඔබගේ පුද්ගලික පිටුව (පාඩම්, ගෙවීම්, විභාග) බැලීමට පහත සබැඳිය ඔබන්න.`,
    "",
    `Hello ${name}, tap the link below to open your ${school} learner page (lessons, payments, exams).`,
    "",
    url,
    "",
    "මෙම සබැඳිය වෙනත් අයට ලබා නොදෙන්න. Please don't share this link.",
  ].join("\n");
}

export function whatsappUrl(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
