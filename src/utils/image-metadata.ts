import { gunzipSync, inflateSync } from 'node:zlib';
import { PNG } from 'pngjs';

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
]);
const STEALTH_SIGNATURE_LENGTH = 15; // all magic strings are 15 bytes
const MAX_PIXELS = 32_000_000; // decode guard against decompression bombs
const MAX_PAYLOAD_BYTES = 8_000_000;

export type Detection = 'text' | 'stealth-alpha' | 'stealth-rgb';
export type MetadataSource = 'NovelAI' | 'A1111' | 'Forge';

/**
 * Generation metadata extracted from a PNG image, normalized
 * across NovelAI and A1111/Forge formats.
 */
export interface ImageMetadata {
  /** How the metadata was embedded in the image */
  detection: Detection;
  /** Generator that produced the image */
  source: MetadataSource;
  prompt?: string;
  negativePrompt?: string;
  /** NovelAI V4 per-character prompts */
  charCaptions: string[];
  model?: string;
  sampler?: string;
  steps?: string;
  cfg?: string;
  seed?: string;
  size?: string;
}

/**
 * Extracts generation metadata from a PNG buffer.
 * Checks plain text chunks first, then falls back to stealth
 * metadata hidden in alpha / RGB channel LSBs.
 * Returns undefined when the buffer is not a PNG or holds no known metadata.
 */
export const extractImageMetadata = (
  buffer: Buffer
): ImageMetadata | undefined => {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return undefined;

  const fromText = normalizeFields(readTextChunks(buffer), 'text');
  if (fromText) return fromText;

  return readStealthMetadata(buffer);
};

const normalizeFields = (
  fields: Record<string, string>,
  detection: Detection
): ImageMetadata | undefined =>
  normalizeNovelAi(fields, detection) ?? normalizeA1111(fields, detection);

const normalizeNovelAi = (
  fields: Record<string, string>,
  detection: Detection
): ImageMetadata | undefined => {
  const software = fields.Software?.toLowerCase() ?? '';
  const source = fields.Source?.toLowerCase() ?? '';
  if (!software.includes('novelai') && !source.includes('novelai')) {
    return undefined;
  }

  let comment: Record<string, unknown> | undefined;
  if (fields.Comment) {
    try {
      const parsed = JSON.parse(fields.Comment);
      if (parsed && typeof parsed === 'object') {
        comment = parsed as Record<string, unknown>;
      }
    } catch {
      // keep text fields only
    }
  }

  const width = asString(comment?.width);
  const height = asString(comment?.height);
  return {
    detection,
    source: 'NovelAI',
    prompt: fields.Description ?? asString(comment?.prompt),
    negativePrompt:
      asString(comment?.uc) ?? captionOf(comment?.v4_negative_prompt),
    charCaptions: charCaptions(comment),
    model: fields.Source,
    sampler: joinDefined([comment?.sampler, comment?.noise_schedule]),
    steps: asString(comment?.steps),
    cfg: asString(comment?.scale),
    seed: asString(comment?.seed),
    size: width && height ? `${width}×${height}` : undefined
  };
};

/**
 * Parses the A1111/Forge `parameters` infotext:
 * prompt lines, an optional `Negative prompt:` block, and a final
 * `Steps: 20, Sampler: Euler a, ...` settings line.
 */
const normalizeA1111 = (
  fields: Record<string, string>,
  detection: Detection
): ImageMetadata | undefined => {
  const text = fields.parameters;
  if (!text) return undefined;

  const lines = text.trim().split(/\r?\n/);
  const settingsLine = lines.at(-1) ?? '';
  if (!settingsLine.includes('Steps:')) return undefined;
  const settings = parseSettingsLine(settingsLine);
  if (!settings.Steps) return undefined;

  const body = lines.slice(0, -1);
  const negativeIndex = body.findIndex((line) =>
    line.startsWith('Negative prompt:')
  );
  const promptLines = negativeIndex >= 0 ? body.slice(0, negativeIndex) : body;
  const negative =
    negativeIndex >= 0
      ? body
          .slice(negativeIndex)
          .join('\n')
          .replace('Negative prompt:', '')
          .trim()
      : undefined;

  return {
    detection,
    source: settings.Version?.startsWith('f') ? 'Forge' : 'A1111',
    prompt: promptLines.join('\n').trim() || undefined,
    negativePrompt: negative || undefined,
    charCaptions: [],
    model: settings.Model ?? settings['Model hash'],
    sampler: joinDefined([settings.Sampler, settings['Schedule type']]),
    steps: settings.Steps,
    cfg: settings['CFG scale'],
    seed: settings.Seed,
    size: settings.Size
  };
};

/** Splits `key: value, key: value` respecting double-quoted values */
const parseSettingsLine = (line: string): Record<string, string> => {
  const parts: string[] = [];
  let current = '';
  let inQuotes = false;
  for (const ch of line) {
    if (ch === '"') inQuotes = !inQuotes;
    if (ch === ',' && !inQuotes) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);

  const settings: Record<string, string> = {};
  for (const part of parts) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const key = part.slice(0, colon).trim();
    const value = part
      .slice(colon + 1)
      .trim()
      .replace(/^"(.*)"$/, '$1');
    if (key && value) settings[key] = value;
  }
  return settings;
};

/**
 * Reads tEXt / zTXt / iTXt chunks from a PNG buffer.
 */
export const readTextChunks = (buffer: Buffer): Record<string, string> => {
  const fields: Record<string, string> = {};
  let offset = 8;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) break;
    if (type === 'IEND') break;

    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      try {
        const data = buffer.subarray(dataStart, dataEnd);
        const entry = decodeTextChunk(type, data);
        if (entry) fields[entry.keyword] = entry.text;
      } catch {
        // ignore malformed chunk
      }
    }

    offset = dataEnd + 4;
  }

  return fields;
};

const decodeTextChunk = (
  type: string,
  data: Buffer
): { keyword: string; text: string } | undefined => {
  const nul = data.indexOf(0);
  if (nul <= 0) return undefined;
  const keyword = data.toString('latin1', 0, nul);

  if (type === 'tEXt') {
    return { keyword, text: data.toString('latin1', nul + 1) };
  }
  if (type === 'zTXt') {
    // keyword \0 compressionMethod(1) deflate-data
    const text = inflateSync(data.subarray(nul + 2)).toString('latin1');
    return { keyword, text };
  }
  // iTXt: keyword \0 compFlag(1) compMethod(1) lang \0 translated \0 text
  const compressed = data[nul + 1] === 1;
  const langEnd = data.indexOf(0, nul + 3);
  if (langEnd < 0) return undefined;
  const translatedEnd = data.indexOf(0, langEnd + 1);
  if (translatedEnd < 0) return undefined;
  const body = data.subarray(translatedEnd + 1);
  const text = compressed
    ? inflateSync(body).toString('utf8')
    : body.toString('utf8');
  return { keyword, text };
};

/**
 * Reads bits hidden in pixel LSBs, in the stealth-pnginfo order:
 * column-major (x outer, y inner), one alpha bit or three RGB bits per pixel.
 */
class LsbReader {
  private index = 0;

  constructor(
    private readonly png: PNG,
    private readonly mode: 'alpha' | 'rgb'
  ) {}

  get remainingBits(): number {
    const pixels = this.png.width * this.png.height;
    return (this.mode === 'alpha' ? pixels : pixels * 3) - this.index;
  }

  readBytes(count: number): Buffer {
    const { width, height, data } = this.png;
    const out = Buffer.alloc(count);
    for (let i = 0; i < count; i++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        const n = this.index++;
        let pixel: number;
        let channel: number;
        if (this.mode === 'alpha') {
          pixel = n;
          channel = 3;
        } else {
          pixel = Math.floor(n / 3);
          channel = n % 3;
        }
        const x = Math.floor(pixel / height);
        const y = pixel % height;
        const value = data[(y * width + x) * 4 + channel] ?? 0;
        byte = (byte << 1) | (value & 1);
      }
      out[i] = byte;
    }
    return out;
  }
}

const readStealthMetadata = (buffer: Buffer): ImageMetadata | undefined => {
  if (!hasSaneDimensions(buffer)) return undefined;

  let png: PNG;
  try {
    png = PNG.sync.read(buffer);
  } catch {
    return undefined;
  }

  for (const mode of ['alpha', 'rgb'] as const) {
    const meta = readStealthChannel(png, mode);
    if (meta) return meta;
  }
  return undefined;
};

const readStealthChannel = (
  png: PNG,
  mode: 'alpha' | 'rgb'
): ImageMetadata | undefined => {
  const reader = new LsbReader(png, mode);
  if (reader.remainingBits < (STEALTH_SIGNATURE_LENGTH + 4) * 8)
    return undefined;

  const signature = reader
    .readBytes(STEALTH_SIGNATURE_LENGTH)
    .toString('latin1');
  const expected = mode === 'alpha' ? 'stealth_png' : 'stealth_rgb';
  if (!signature.startsWith(expected)) return undefined;
  const variant = signature.slice(expected.length);
  if (variant !== 'info' && variant !== 'comp') return undefined;

  const payloadBits = reader.readBytes(4).readUInt32BE(0);
  const payloadBytes = Math.floor(payloadBits / 8);
  if (payloadBytes <= 0 || payloadBytes > MAX_PAYLOAD_BYTES) return undefined;
  if (payloadBits > reader.remainingBits) return undefined;

  try {
    const raw = reader.readBytes(payloadBytes);
    const text = (variant === 'comp' ? gunzipSync(raw) : raw).toString('utf8');
    return normalizeFields(
      parseStealthText(text),
      mode === 'alpha' ? 'stealth-alpha' : 'stealth-rgb'
    );
  } catch {
    return undefined;
  }
};

/**
 * NovelAI embeds a JSON object; the A1111/Forge stealth-pnginfo
 * extension embeds the plain `parameters` infotext.
 */
const parseStealthText = (text: string): Record<string, string> => {
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const fields: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        fields[key] = typeof value === 'string' ? value : JSON.stringify(value);
      }
      return fields;
    }
  } catch {
    // not JSON; fall through
  }
  return { parameters: text };
};

const hasSaneDimensions = (buffer: Buffer): boolean => {
  // IHDR is always the first chunk: width/height at bytes 16..24
  if (buffer.length < 24) return false;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return width > 0 && height > 0 && width * height <= MAX_PIXELS;
};

const asString = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value || undefined;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return undefined;
};

const joinDefined = (values: unknown[]): string | undefined => {
  const parts = values
    .map(asString)
    .filter((v): v is string => v !== undefined);
  return parts.length > 0 ? parts.join(' / ') : undefined;
};

/** Reads `v4_prompt.caption.base_caption` style nested captions */
const captionOf = (value: unknown): string | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const caption = (value as { caption?: { base_caption?: unknown } }).caption;
  return asString(caption?.base_caption);
};

const charCaptions = (
  comment: Record<string, unknown> | undefined
): string[] => {
  if (!comment) return [];
  const v4 = comment.v4_prompt;
  if (!v4 || typeof v4 !== 'object') return [];
  const captions = (v4 as { caption?: { char_captions?: unknown } }).caption
    ?.char_captions;
  if (!Array.isArray(captions)) return [];
  return captions
    .map((entry) =>
      asString((entry as { char_caption?: unknown } | null)?.char_caption)
    )
    .filter((v): v is string => v !== undefined && v.length > 0);
};
