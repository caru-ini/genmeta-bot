import { type APIEmbed, type Attachment, EmbedBuilder } from 'discord.js';
import type {
  Detection,
  ImageMetadata,
  MetadataSource
} from '@/utils/image-metadata';

const MAX_FIELD_LENGTH = 1000;
const MAX_CHAR_CAPTIONS = 4;
/** Discord counts embed characters per message (limit 6000) */
const MAX_MESSAGE_EMBED_LENGTH = 5500;
const MAX_EMBEDS_PER_MESSAGE = 10;

const BOT_NAME = 'genmeta-bot';
const BOT_URL = 'https://github.com/caru-ini/genmeta-bot';

const SOURCE_COLORS: Record<MetadataSource, number> = {
  NovelAI: 0xf5f3c2,
  A1111: 0xe9546e,
  Forge: 0xff8c42
};

const DETECTION_LABELS: Record<Detection, string> = {
  text: 'PNG text chunks',
  'stealth-alpha': 'stealth metadata (alpha LSB)',
  'stealth-rgb': 'stealth metadata (RGB LSB)'
};

/**
 * Builds an embed that presents image generation metadata.
 */
export const buildMetadataEmbed = (
  meta: ImageMetadata,
  attachment: Attachment
): EmbedBuilder => {
  const embed = new EmbedBuilder()
    .setTitle('🎨 Generation metadata')
    .setColor(SOURCE_COLORS[meta.source])
    .setAuthor({ name: BOT_NAME, url: BOT_URL })
    .setFooter({
      text: `${attachment.name} • ${meta.source} • via ${DETECTION_LABELS[meta.detection]}`
    });

  if (meta.prompt) {
    embed.addFields({ name: 'Prompt', value: codeBlock(meta.prompt) });
  }

  for (const [index, caption] of meta.charCaptions.entries()) {
    if (index >= MAX_CHAR_CAPTIONS) break;
    embed.addFields({
      name: `Character ${index + 1}`,
      value: codeBlock(caption, 300)
    });
  }

  if (meta.negativePrompt) {
    embed.addFields({
      name: 'Negative Prompt',
      value: codeBlock(meta.negativePrompt)
    });
  }

  addInline(embed, 'Model', meta.model);
  addInline(embed, 'Sampler', meta.sampler);
  addInline(embed, 'Steps', meta.steps);
  addInline(embed, 'CFG', meta.cfg);
  addInline(embed, 'Seed', meta.seed);
  addInline(embed, 'Size', meta.size);

  return embed;
};

/**
 * Splits embeds into groups that fit Discord's per-message limits
 * (10 embeds, 6000 total characters).
 */
export const chunkEmbeds = (embeds: EmbedBuilder[]): EmbedBuilder[][] => {
  const groups: EmbedBuilder[][] = [];
  let current: EmbedBuilder[] = [];
  let currentLength = 0;

  for (const embed of embeds) {
    const length = embedLength(embed.data);
    const overflows =
      current.length >= MAX_EMBEDS_PER_MESSAGE ||
      currentLength + length > MAX_MESSAGE_EMBED_LENGTH;
    if (current.length > 0 && overflows) {
      groups.push(current);
      current = [];
      currentLength = 0;
    }
    current.push(embed);
    currentLength += length;
  }
  if (current.length > 0) groups.push(current);

  return groups;
};

const embedLength = (embed: APIEmbed): number =>
  (embed.title?.length ?? 0) +
  (embed.description?.length ?? 0) +
  (embed.footer?.text.length ?? 0) +
  (embed.author?.name.length ?? 0) +
  (embed.fields ?? []).reduce(
    (sum, field) => sum + field.name.length + field.value.length,
    0
  );

const addInline = (
  embed: EmbedBuilder,
  name: string,
  value: string | undefined
) => {
  if (value)
    embed.addFields({ name, value: truncate(value, 100), inline: true });
};

const truncate = (text: string, max = MAX_FIELD_LENGTH): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/**
 * Wraps free text in a code block so Discord keeps it verbatim
 * (`:xxx:` would otherwise render as emoji). Backticks inside the text
 * are replaced with a lookalike (U+02CB) to keep the block intact.
 */
const codeBlock = (text: string, max = MAX_FIELD_LENGTH): string =>
  `\`\`\`\n${truncate(text, max).replaceAll('`', 'ˋ')}\n\`\`\``;
