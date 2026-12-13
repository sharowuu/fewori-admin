const CHINA_MOBILE_PATTERN = /^1[3-9]\d{9}$/;
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

function compactPhone(value: string) {
  return value.trim().replace(/[\s\-()]/g, '');
}

export function normalizeChinaPhone(value: string): string | null {
  const compact = compactPhone(value);

  let national: string;
  if (compact.startsWith('+86')) {
    national = compact.slice(3);
  } else if (compact.startsWith('0086')) {
    national = compact.slice(4);
  } else if (compact.startsWith('86') && compact.length === 13) {
    national = compact.slice(2);
  } else {
    national = compact;
  }

  if (!CHINA_MOBILE_PATTERN.test(national)) return null;
  return '+' + '86' + national;
}

/** Overseas numbers must already include a country code starting with +. */
export function normalizeInternationalPhone(value: string): string | null {
  const compact = compactPhone(value);
  if (!compact.startsWith('+')) return null;
  if (compact.startsWith('+86')) return normalizeChinaPhone(compact);
  if (!E164_PATTERN.test(compact)) return null;
  return compact;
}

export function normalizeContactPhone(value: string): string | null {
  return normalizeChinaPhone(value) || normalizeInternationalPhone(value);
}

export function maskPhone(phone: string): string {
  const normalized = normalizeContactPhone(phone) || phone;
  if (normalized.startsWith('+86') && normalized.length === 14) {
    return normalized.slice(3, 6) + '****' + normalized.slice(-4);
  }
  if (normalized.startsWith('+') && normalized.length > 6) {
    return normalized.slice(0, 3) + '****' + normalized.slice(-4);
  }
  if (normalized.length <= 4) return normalized;
  return normalized.slice(0, 3) + '****' + normalized.slice(-4);
}

export function normalizeLookupEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return null;
  return email;
}

export function maskEmail(email: string): string {
  const normalized = normalizeLookupEmail(email) || email.trim();
  const at = normalized.indexOf('@');
  if (at <= 0) return normalized;
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (local.length <= 2) return (local[0] || '*') + '***@' + domain;
  return local.slice(0, 2) + '***@' + domain;
}
