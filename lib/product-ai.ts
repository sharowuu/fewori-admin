import {
  sanitizeProductIntro,
  type ProductIntroContent
} from './product-intro';

export type ProductAiConfigStatus = {
  introConfigured: boolean;
  imageEnhanceConfigured: boolean;
  missingIntroEnv: string[];
  missingImageEnv: string[];
};

function readEnv(name: string): string {
  return (process.env[name] || '').trim();
}

export function getProductAiConfigStatus(): ProductAiConfigStatus {
  const baseUrl = readEnv('AI_API_BASE_URL');
  const apiKey = readEnv('AI_API_KEY');
  const textModel = readEnv('AI_TEXT_MODEL');
  const imageEditModel = readEnv('AI_IMAGE_EDIT_MODEL');

  const missingIntroEnv: string[] = [];
  if (!baseUrl) missingIntroEnv.push('AI_API_BASE_URL');
  if (!apiKey) missingIntroEnv.push('AI_API_KEY');
  if (!textModel) missingIntroEnv.push('AI_TEXT_MODEL');

  const missingImageEnv: string[] = [];
  if (!baseUrl) missingImageEnv.push('AI_API_BASE_URL');
  if (!apiKey) missingImageEnv.push('AI_API_KEY');
  if (!imageEditModel) missingImageEnv.push('AI_IMAGE_EDIT_MODEL');

  return {
    introConfigured: missingIntroEnv.length === 0,
    imageEnhanceConfigured: missingImageEnv.length === 0,
    missingIntroEnv,
    missingImageEnv
  };
}

export type GenerateProductIntroResult =
  | { ok: true; intro: ProductIntroContent }
  | { ok: false; configured: boolean; missingEnv?: string[]; error: string };

export async function generateProductIntroWithAi(input: {
  title: string;
  description: string;
  imageDataUrl: string | null;
}): Promise<GenerateProductIntroResult> {
  const config = getProductAiConfigStatus();
  if (!config.introConfigured) {
    return {
      ok: false,
      configured: false,
      missingEnv: config.missingIntroEnv,
      error: `AI 介绍生成服务未配置，缺少环境变量：${config.missingIntroEnv.join('、')}。请在服务端配置后再使用 AI 生成，或在下方手动编辑结构化介绍。`,
    };
  }

  const baseUrl = readEnv('AI_API_BASE_URL').replace(/\/+$/, '');
  const apiKey = readEnv('AI_API_KEY');
  const model = readEnv('AI_TEXT_MODEL');

  const systemPrompt = [
    '你是电商独立商品页的中文商品介绍助手。',
    '根据商家提供的商品图片、商品名称和简短说明，整理结构化商品介绍。',
    '严格遵守以下约束：',
    '1. 绝对不能编造材质、尺寸、重量、产地、认证、专利、检测报告、功效、保修期或任何规格参数。',
    '2. 图片和商家说明中没有明确提供的信息必须留空（返回空字符串或空数组），不要猜测或补全。',
    '3. titleSuggestion 仅作为标题建议，保持克制、准确，不夸大宣传。',
    '4. specs 仅能提取商家说明中明确写出的参数，没有明确参数时 specs 必须为空数组 []。',
    '5. 只返回合法 JSON 对象，结构为：',
    '{"titleSuggestion": string, "summary": string, "highlights": [{"title": string, "body": string}], "detailSections": [{"heading": string, "body": string}], "useCases": [string], "specs": [{"label": string, "value": string}]}'
  ].join('\n');

  const userContent: Array<Record<string, unknown>> = [
    {
      type: 'text',
      text: `商品名称：${input.title}\n商家简短说明：${input.description}`
    }
  ];
  if (input.imageDataUrl) {
    userContent.push({
      type: 'image_url',
      image_url: { url: input.imageDataUrl }
    });
  }

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ]
      })
    });

    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        error: `AI 模型服务返回错误（HTTP ${response.status}），请稍后重试。`
      };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = payload.choices?.[0]?.message?.content;
    if (!rawText) {
      return { ok: false, configured: true, error: 'AI 模型未返回有效内容，请稍后重试。' };
    }

    const parsedJson = JSON.parse(rawText) as unknown;
    const sanitized = sanitizeProductIntro(parsedJson);
    if (!sanitized) {
      return { ok: false, configured: true, error: 'AI 返回的结构化介绍为空或格式无效，请稍后重试。' };
    }

    return { ok: true, intro: sanitized };
  } catch {
    return {
      ok: false,
      configured: true,
      error: '调用 AI 模型服务失败，请检查服务连通性后重试。'
    };
  }
}

export type EnhanceProductImageResult =
  | { ok: true; buffer: Buffer; mimeType: string }
  | { ok: false; configured: boolean; missingEnv?: string[]; error: string };

export async function enhanceProductImageWithAi(input: {
  imageBuffer: Buffer;
  mimeType: string;
  filename: string;
}): Promise<EnhanceProductImageResult> {
  const config = getProductAiConfigStatus();
  if (!config.imageEnhanceConfigured) {
    return {
      ok: false,
      configured: false,
      missingEnv: config.missingImageEnv,
      error: `AI 图片美化服务未配置，缺少环境变量：${config.missingImageEnv.join('、')}。当前将继续使用商品原图。`
    };
  }

  const baseUrl = readEnv('AI_API_BASE_URL').replace(/\/+$/, '');
  const apiKey = readEnv('AI_API_KEY');
  const model = readEnv('AI_IMAGE_EDIT_MODEL');

  const prompt = [
    'Conservative e-commerce product photo cleanup.',
    'Make the existing background slightly cleaner and improve lighting, white balance, and framing.',
    'Do NOT alter the product color, shape, proportions, texture, or any logo/text on the product.',
    'Do NOT replace the background with a lifestyle scene or add props.'
  ].join(' ');

  try {
    const form = new FormData();
    form.append('model', model);
    form.append('prompt', prompt);
    form.append('image', new Blob([new Uint8Array(input.imageBuffer)], { type: input.mimeType }), input.filename);

    const response = await fetch(`${baseUrl}/images/edits`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`
      },
      body: form
    });

    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        error: `AI 图片美化服务返回错误（HTTP ${response.status}），请稍后重试。`
      };
    }

    const payload = (await response.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>;
    };
    const first = payload.data?.[0];
    if (first?.b64_json) {
      return {
        ok: true,
        buffer: Buffer.from(first.b64_json, 'base64'),
        mimeType: 'image/png'
      };
    }
    if (first?.url) {
      const imgRes = await fetch(first.url);
      if (imgRes.ok) {
        const arrayBuffer = await imgRes.arrayBuffer();
        return {
          ok: true,
          buffer: Buffer.from(arrayBuffer),
          mimeType: imgRes.headers.get('content-type') || 'image/png'
        };
      }
    }

    return { ok: false, configured: true, error: 'AI 图片美化服务未返回图片数据。' };
  } catch {
    return {
      ok: false,
      configured: true,
      error: '调用 AI 图片美化服务失败，请检查服务连通性后重试。'
    };
  }
}
