/** A 10-digit Indian mobile, optionally written with +91 (the web's PhoneInput rule). Pure. */
export function normalisePhone(text: string): string | null {
  const digits = text.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}
