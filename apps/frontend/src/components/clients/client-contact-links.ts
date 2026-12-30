/** Normalize local Dominican numbers once for both native calling and WhatsApp. */
export function getClientContactLinks(phone?: string | null): {
  callHref: string | null;
  whatsAppHref: string | null;
} {
  const digits = phone?.replace(/\D/g, '') ?? '';
  const international = digits.startsWith('00') ? digits.slice(2) : digits;
  if (international.length < 7 || international.length > 15) {
    return { callHref: null, whatsAppHref: null };
  }
  const normalized = international.length === 10 ? `1${international}` : international;
  return {
    callHref: `tel:+${normalized}`,
    whatsAppHref: `https://wa.me/${normalized}`,
  };
}
