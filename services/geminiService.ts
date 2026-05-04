const API_KEY = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
const API_BASE = process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta/models';
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image-preview';
const API_TIMEOUT_MS = 480000;
const API_MAX_RETRIES = 1;

interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
  inlineData?: { mimeType: string; data: string };
}

const buildRequestUrl = (model: string) => {
  const normalized = API_BASE.replace(/\/$/, '');
  if (normalized.endsWith('/v1beta/models')) {
    return `${normalized}/${model}:generateContent`;
  }
  if (normalized.includes('generativelanguage.googleapis.com')) {
    return `${normalized}/${model}:generateContent`;
  }
  return `${normalized}/v1beta/models/${model}:generateContent`;
};

const callGeminiAPI = async (
  model: string,
  parts: GeminiPart[],
  generationConfig?: Record<string, unknown>
) => {
  if (!API_KEY) {
    throw new Error('Missing GEMINI_API_KEY. Please set it in .env.local');
  }

  const url = buildRequestUrl(model);
  const payload: Record<string, unknown> = { contents: [{ parts }] };
  if (generationConfig) payload.generationConfig = generationConfig;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (API_BASE.includes('generativelanguage.googleapis.com')) {
    headers['x-goog-api-key'] = API_KEY;
  } else {
    headers.Authorization = `Bearer ${API_KEY}`;
  }

  for (let attempt = 0; attempt <= API_MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Image API error ${response.status}: ${errorText}`);
      }

      return response.json();
    } catch (error) {
      const isAbortError = error instanceof DOMException && error.name === 'AbortError';
      const isLastAttempt = attempt === API_MAX_RETRIES;

      if (isAbortError && !isLastAttempt) {
        continue;
      }

      if (isAbortError) {
        throw new Error('AI 出图超时，请稍后重试。');
      }

      throw error;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  throw new Error('AI 出图失败，请稍后重试。');
};

const parseImageDataUrl = (imageData: string) => {
  const matched = imageData.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (matched) {
    return {
      mimeType: matched[1],
      data: matched[2],
    };
  }

  return {
    mimeType: 'image/png',
    data: imageData,
  };
};

const buildStickerPrompt = (styleHint: string, customStyle?: string) => {
  const styleText = styleHint.trim() || 'cute LINE sticker style';
  const userExtra = customStyle?.trim() || '';
  const lines = [
    'Create a 4x4 sticker sheet with 12 expressive stickers of the same character from the reference image.',
    '',
    'CONTENT:',
    '- Keep character identity consistent across all 12 stickers (same hair, outfit, features).',
    '- Each sticker shows a DISTINCT expression and pose.',
    '- Include short Simplified Chinese text on most stickers (1-4 Chinese characters, e.g. "开心!", "加油", "好困", "真棒").',
    '',
    'CRITICAL LAYOUT RULES (machine post-processing will crop each sticker — these rules prevent cropping errors):',
    '- Background between stickers must be PURE WHITE (#FFFFFF). No cream, no gradient, no off-white.',
    '- Each sticker must have AT LEAST 40px of pure white margin on every side — no two stickers touch.',
    '- Arrange stickers in a clean 4-column grid; leave empty white cells for the 4 unused slots.',
    '- Each sticker is ONE self-contained shape: character, color block (if any), AND text are all visually connected with NO white gap between them.',
    '- Chinese text MUST be placed overlapping or directly touching the character body (on clothing, near hand, or on a speech bubble that touches the character). NEVER place text in a white gap separate from the character.',
    '- If a rectangular color-block background is used for a sticker, the Chinese text must be fully inside that block, not dangling below or outside.',
    '- Do not draw any hairline, shadow, or faint stroke in the white margins between stickers.',
    '',
    `Style direction: ${styleText}.`,
  ];
  if (userExtra) {
    lines.push('', `Additional user requirements (must incorporate these across the 12 stickers): ${userExtra}`);
  }
  return lines.join('\n');
};

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read generated image.'));
    reader.readAsDataURL(blob);
  });

const downloadImageAsDataUrl = async (url: string): Promise<string> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download generated image: ${response.status}`);
  }

  return blobToDataUrl(await response.blob());
};

const extractImageFromResponse = async (response: any): Promise<string> => {
  const parts = response?.candidates?.[0]?.content?.parts || [];

  for (const part of parts) {
    const inlineData = part?.inlineData || part?.inline_data;
    if (inlineData?.data) {
      const mimeType = inlineData.mimeType || inlineData.mime_type || 'image/png';
      return `data:${mimeType};base64,${inlineData.data}`;
    }

    const text = typeof part?.text === 'string' ? part.text : '';
    if (!text) continue;

    const dataUrlMatch = text.match(/(data:image\/[^;]+;base64,[A-Za-z0-9+/=\s]+)/);
    if (dataUrlMatch) {
      return dataUrlMatch[1].replace(/\s+/g, '');
    }

    const markdownUrlMatch = text.match(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/);
    if (markdownUrlMatch) {
      return downloadImageAsDataUrl(markdownUrlMatch[1]);
    }

    const plainUrlMatch = text.match(/https?:\/\/[^\s)]+/);
    if (plainUrlMatch) {
      return downloadImageAsDataUrl(plainUrlMatch[0]);
    }
  }

  throw new Error('No image returned from image API');
};

export const generateStickerSheet = async (
  referenceImage: string,
  styleHint: string,
  customStyle?: string
): Promise<string> => {
  const prompt = buildStickerPrompt(styleHint, customStyle);
  const reference = parseImageDataUrl(referenceImage);
  const response = await callGeminiAPI(
    IMAGE_MODEL,
    [
      { text: prompt },
      {
        inline_data: {
          mime_type: reference.mimeType,
          data: reference.data,
        },
      },
    ],
    {
      responseModalities: ['IMAGE'],
      imageConfig: {
        aspectRatio: '1:1',
        imageSize: '2K',
      },
    }
  );

  return extractImageFromResponse(response);
};

export const generateStickerName = async (_base64Image: string): Promise<string> => {
  // Naming model is disabled for the mobile flow to reduce latency and API calls.
  return 'sticker';
};
