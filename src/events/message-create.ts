import { type Attachment, Events } from 'discord.js';
import type { Event } from '@/types';
import { extractImageMetadata } from '@/utils/image-metadata';
import { logger } from '@/utils/logger';
import { buildMetadataEmbed, chunkEmbeds } from '@/utils/metadata-embed';
import { isPaused } from '@/utils/pause-store';
import { recordReply } from '@/utils/reply-store';

const log = logger.child({ name: 'events/message-create' });

const MAX_FILE_SIZE = 32 * 1024 * 1024;

const isPng = (attachment: Attachment): boolean =>
  attachment.contentType?.startsWith('image/png') ||
  attachment.name.toLowerCase().endsWith('.png');

export const event: Event<Events.MessageCreate> = {
  name: Events.MessageCreate,
  execute: async (message) => {
    if (message.author.bot || !message.inGuild()) return;

    const pngs = message.attachments.filter(isPng);
    if (pngs.size === 0) return;

    const parentId = message.channel.isThread()
      ? message.channel.parentId
      : null;
    if (
      (await isPaused(message.guildId, message.channelId)) ||
      (parentId !== null && (await isPaused(message.guildId, parentId)))
    ) {
      return;
    }

    const embeds = [];
    for (const attachment of pngs.values()) {
      if (attachment.size > MAX_FILE_SIZE) continue;
      try {
        const response = await fetch(attachment.url);
        if (!response.ok) continue;
        const buffer = Buffer.from(await response.arrayBuffer());
        const metadata = extractImageMetadata(buffer);
        if (metadata) embeds.push(buildMetadataEmbed(metadata, attachment));
      } catch (error) {
        log.warn(
          { err: error, attachment: attachment.name },
          'Failed to inspect attachment'
        );
      }
    }
    if (embeds.length === 0) return;

    try {
      for (const group of chunkEmbeds(embeds)) {
        const sent = await message.reply({
          embeds: group,
          allowedMentions: { repliedUser: false },
          failIfNotExists: false
        });
        await recordReply(message.id, sent.id, message.channelId);
      }
    } catch (error) {
      log.warn(
        { err: error, channelId: message.channelId },
        'Failed to reply with metadata'
      );
    }
  }
};
