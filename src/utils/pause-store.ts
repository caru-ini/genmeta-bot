import { db } from '@/utils/db';

/**
 * Whether metadata detection is paused for the given channel,
 * either individually or via a guild-wide pause.
 */
export const isPaused = async (
  guildId: string,
  channelId: string
): Promise<boolean> => {
  const result = await db.execute({
    sql: `SELECT 1 FROM paused_guilds WHERE guild_id = ?
          UNION ALL
          SELECT 1 FROM paused_channels WHERE guild_id = ? AND channel_id = ?
          LIMIT 1`,
    args: [guildId, guildId, channelId]
  });
  return result.rows.length > 0;
};

/**
 * Toggles the pause state of a channel. Returns the new state (true = paused).
 */
export const toggleChannelPause = async (
  guildId: string,
  channelId: string
): Promise<boolean> => {
  const deleted = await db.execute({
    sql: 'DELETE FROM paused_channels WHERE guild_id = ? AND channel_id = ?',
    args: [guildId, channelId]
  });
  if (deleted.rowsAffected > 0) return false;
  await db.execute({
    sql: 'INSERT OR IGNORE INTO paused_channels (guild_id, channel_id) VALUES (?, ?)',
    args: [guildId, channelId]
  });
  return true;
};

/**
 * Toggles the guild-wide pause state. Returns the new state (true = paused).
 */
export const toggleGuildPause = async (guildId: string): Promise<boolean> => {
  const deleted = await db.execute({
    sql: 'DELETE FROM paused_guilds WHERE guild_id = ?',
    args: [guildId]
  });
  if (deleted.rowsAffected > 0) return false;
  await db.execute({
    sql: 'INSERT OR IGNORE INTO paused_guilds (guild_id) VALUES (?)',
    args: [guildId]
  });
  return true;
};
