import { z } from 'zod';

export type ProductIntroTemplate = 'standard' | 'visual_highlights' | 'specs_detail';
export type ProductDisplayImageMode = 'original' | 'enhanced';

export type ProductIntroHighlight = {
  title: string;
  body: string;
};

export type ProductIntroDetailSection = {
  heading: string;
  body: string;
};

export type ProductIntroSpecItem = {
  label: string;
  value: string;
};

export type ProductIntroContent = {
  titleSuggestion?: string;
  summary?: string;
  highlights: ProductIntroHighlight[];
  detailSections: ProductIntroDetailSection[];
  useCases: string[];
  specs: ProductIntroSpecItem[];
};

export type ProductIntroTemplateMeta = {
  id: ProductIntroTemplate;
  name: string;
  shortLabel: string;
  description: string;
};

export const PRODUCT_INTRO_TEMPLATES: readonly ProductIntroTemplateMeta[] = [
  {
    id: 'standard',
    name: '标准商品页',
    shortLabel: '标准商品页（默认）',
    description: '左图右购买信息，下方展示简短介绍、核心卖点与详情分段，适合多数商品。'
  },
  {
    id: 'visual_highlights',
    name: '图文卖点页',
    shortLabel: '图文卖点页',
    description: '首屏展示主图与购买信息，下方每个卖点独立成段，再接详情与适用场景。'
  },
  {
    id: 'specs_detail',
    name: '规格详情页',
    shortLabel: '规格详情页',
    description: '在卖点与详情后重点展示规格参数表（仅展示商家填写过的真实参数）。'
  }
] as const;

export const DEFAULT_INTRO_TEMPLATE: ProductIntroTemplate = 'standard';

export function normalizeIntroTemplate(value: unknown): ProductIntroTemplate {
  if (value === 'visual_highlights' || value === 'specs_detail' || value === 'standard') {
    return value;
  }
  return DEFAULT_INTRO_TEMPLATE;
}

export function normalizeDisplayImageMode(value: unknown): ProductDisplayImageMode {
  return value === 'enhanced' ? 'enhanced' : 'original';
}

export function getIntroTemplateLabel(template: ProductIntroTemplate | string | null | undefined): string {
  const normalized = normalizeIntroTemplate(template);
  const found = PRODUCT_INTRO_TEMPLATES.find(item => item.id === normalized);
  return found ? found.name : '标准商品页';
}

const highlightSchema = z.object({
  title: z.string().trim().max(80),
  body: z.string().trim().max(600)
});

const detailSectionSchema = z.object({
  heading: z.string().trim().max(80),
  body: z.string().trim().max(2000)
});

const specItemSchema = z.object({
  label: z.string().trim().max(60),
  value: z.string().trim().max(200)
});

export const productIntroContentSchema = z.object({
  titleSuggestion: z.string().trim().max(80).optional().default(''),
  summary: z.string().trim().max(500).optional().default(''),
  highlights: z.array(highlightSchema).max(8).optional().default([]),
  detailSections: z.array(detailSectionSchema).max(8).optional().default([]),
  useCases: z.array(z.string().trim().max(120)).max(10).optional().default([]),
  specs: z.array(specItemSchema).max(20).optional().default([])
});

export function sanitizeProductIntro(input: unknown): ProductIntroContent | null {
  if (!input || typeof input !== 'object') return null;
  const parsed = productIntroContentSchema.safeParse(input);
  if (!parsed.success) return null;

  const titleSuggestion = parsed.data.titleSuggestion.trim();
  const summary = parsed.data.summary.trim();
  const highlights = parsed.data.highlights
    .map(item => ({ title: item.title.trim(), body: item.body.trim() }))
    .filter(item => item.title.length > 0 || item.body.length > 0);
  const detailSections = parsed.data.detailSections
    .map(item => ({ heading: item.heading.trim(), body: item.body.trim() }))
    .filter(item => item.heading.length > 0 || item.body.length > 0);
  const useCases = parsed.data.useCases
    .map(item => item.trim())
    .filter(item => item.length > 0);
  const specs = parsed.data.specs
    .map(item => ({ label: item.label.trim(), value: item.value.trim() }))
    .filter(item => item.label.length > 0 && item.value.length > 0);

  if (
    !summary &&
    highlights.length === 0 &&
    detailSections.length === 0 &&
    useCases.length === 0 &&
    specs.length === 0 &&
    !titleSuggestion
  ) {
    return null;
  }

  return {
    ...(titleSuggestion ? { titleSuggestion } : {}),
    ...(summary ? { summary } : {}),
    highlights,
    detailSections,
    useCases,
    specs
  };
}

export function parseProductIntroJson(raw: string | null | undefined): ProductIntroContent | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeProductIntro(parsed);
  } catch {
    return null;
  }
}

export function serializeProductIntro(intro: ProductIntroContent | null | undefined): string | null {
  if (!intro) return null;
  const clean = sanitizeProductIntro(intro);
  if (!clean) return null;
  return JSON.stringify(clean);
}

export function hasStructuredIntro(intro: ProductIntroContent | null | undefined): boolean {
  if (!intro) return false;
  return Boolean(
    (intro.summary && intro.summary.trim().length > 0) ||
    intro.highlights.length > 0 ||
    intro.detailSections.length > 0 ||
    intro.useCases.length > 0 ||
    intro.specs.length > 0
  );
}

export function getProductDisplayImageUrl(input: {
  imageUrl: string | null;
  enhancedImageUrl?: string | null;
  displayImageMode?: ProductDisplayImageMode | null;
}): string | null {
  if (input.displayImageMode === 'enhanced' && input.enhancedImageUrl) {
    return input.enhancedImageUrl;
  }
  return input.imageUrl;
}

export function createEmptyIntroContent(): ProductIntroContent {
  return {
    titleSuggestion: '',
    summary: '',
    highlights: [],
    detailSections: [],
    useCases: [],
    specs: []
  };
}
