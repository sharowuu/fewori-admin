/**
 * Map free-text merchant carrier names to known official public tracking pages.
 * Only include carriers whose official query entry we have verified.
 * Unmatched names get no link — buyer can still copy the tracking number.
 */

export type CarrierTrackingMatch = {
  label: string;
  url: string;
};

type CarrierRule = {
  label: string;
  /** Case-insensitive aliases that identify this carrier */
  aliases: string[];
  /** Official public tracking/query page. May embed tracking when the site accepts it. */
  url: (trackingNumber: string) => string;
};

const RULES: CarrierRule[] = [
  {
    label: '顺丰速运',
    aliases: ['顺丰速运', '顺丰快递', '顺丰', 'sf-express', 'sf express', 'shunfeng'],
    url: () => 'https://www.sf-express.com/chn/sc/waybill'
  },
  {
    label: '中通快递',
    aliases: ['中通快递', '中通', 'zto'],
    url: () => 'https://www.zto.com/check'
  },
  {
    label: '圆通速递',
    aliases: ['圆通速递', '圆通快递', '圆通', 'yto'],
    url: () => 'https://www.yto.net.cn/'
  },
  {
    label: '韵达快递',
    aliases: ['韵达快递', '韵达', 'yunda'],
    url: () => 'https://www.yundaex.com/'
  },
  {
    label: '申通快递',
    aliases: ['申通快递', '申通', 'sto'],
    url: () => 'https://www.sto.cn/'
  },
  {
    label: '极兔速递',
    aliases: ['极兔速递', '极兔快递', '极兔', 'j&t express', 'jt express', 'jtexpress'],
    url: () => 'https://www.jtexpress.com.cn/trajectory.html'
  },
  {
    label: 'UPS',
    aliases: ['ups'],
    url: (tracking) =>
      tracking
        ? `https://www.ups.com/track?tracknum=${encodeURIComponent(tracking)}`
        : 'https://www.ups.com/track'
  },
  {
    label: 'FedEx',
    aliases: ['fedex', '联邦快递'],
    url: (tracking) =>
      tracking
        ? `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(tracking)}`
        : 'https://www.fedex.com/en-us/tracking.html'
  }
];

function normalizeCarrier(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function aliasMatches(normalized: string, alias: string): boolean {
  const a = alias.toLowerCase();
  if (normalized === a) return true;
  // CJK aliases: substring is fine (e.g. "顺丰速运华南")
  if (/[\u4e00-\u9fff]/.test(a)) return normalized.includes(a);
  // Short Latin aliases: require whole-token match to avoid "presto" → STO
  const tokens = normalized.split(/[^a-z0-9&]+/).filter(Boolean);
  return tokens.includes(a) || normalized === a;
}

/**
 * Return an official tracking URL when the free-text carrier name matches a known carrier.
 * Returns null when uncertain — do not invent links.
 */
export function matchCarrierTracking(
  carrier: string | null | undefined,
  trackingNumber: string | null | undefined
): CarrierTrackingMatch | null {
  if (!carrier) return null;
  const normalized = normalizeCarrier(carrier);
  if (!normalized) return null;
  const tracking = (trackingNumber || '').trim();

  // Prefer longer alias hits by sorting aliases per rule by length desc via iteration order
  for (const rule of RULES) {
    const aliases = [...rule.aliases].sort((x, y) => y.length - x.length);
    if (aliases.some(alias => aliasMatches(normalized, alias))) {
      return { label: rule.label, url: rule.url(tracking) };
    }
  }
  return null;
}
