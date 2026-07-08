import { type Client, DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import { db } from '@/utils/db';
import { logger } from '@/utils/logger';

const log = logger.child({ name: 'utils/reply-store' });

/**
 * Records a metadata reply so it can be removed later
 * when the original message is deleted.
 */
export const recordReply = async (
  originalId: string,
  replyId: string,
  channelId: string
): Promise<void> => {
  await db.execute({
    sql: `INSERT OR IGNORE INTO metadata_replies (original_id, reply_id, channel_id)
          VALUES (?, ?, ?)`,
    args: [originalId, replyId, channelId]
  });
};

/**
 * Deletes the metadata replies recorded for a deleted original message,
 * both from Discord and from the store.
 */
export const cleanupReplies = async (
  client: Client,
  originalId: string
): Promise<void> => {
  const result = await db.execute({
    sql: `DELETE FROM metadata_replies WHERE original_id = ?
          RETURNING reply_id, channel_id`,
    args: [originalId]
  });

  for (const row of result.rows) {
    const replyId = String(row.reply_id);
    try {
      const channel = await client.channels.fetch(String(row.channel_id));
      if (channel?.isTextBased()) {
        await channel.messages.delete(replyId);
      }
    } catch (error) {
      // Already gone (e.g. purged together with the original)
      if (
        error instanceof DiscordAPIError &&
        error.code === RESTJSONErrorCodes.UnknownMessage
      ) {
        continue;
      }
      log.warn({ err: error, replyId }, 'Failed to delete metadata reply');
    }
  }
};
