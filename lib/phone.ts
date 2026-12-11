const CHINA_MOBILE_PATTERN = /^1[3-9]\d{9}$/;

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
  return `+86${national}`;
}

export function maskPhone(phone: string): string {
  const normalized = normalizeChinaPhone(phone) || phone;
  if (normalized.startsWith('+86') && normalized.length === 14) {
    return `${normalized.slice(3, 6)}****${normalized.slice(-4)}`;
  }
  if (normalized.length <= 4) return normalized;
  return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
}
