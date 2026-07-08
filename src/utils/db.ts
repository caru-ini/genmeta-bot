import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { env } from '@/env';

/** Rows in metadata_replies older than this are pruned at startup */
const REPLY_TTL_SECONDS = 30 * 24 * 60 * 60;

if (env.TURSO_DATABASE_URL.startsWith('file:')) {
  const dir = path.dirname(env.TURSO_DATABASE_URL.slice('file:'.length));
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * libSQL client. Connects to Turso when TURSO_DATABASE_URL is set,
 * otherwise falls back to a local SQLite file (development).
 */
export const db = createClient({
  url: env.TURSO_DATABASE_URL,
  authToken: env.TURSO_AUTH_TOKEN
});

await db.batch(
  [
    `CREATE TABLE IF NOT EXISTS paused_channels (
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      PRIMARY KEY (guild_id, channel_id)
    )`,
    `CREATE TABLE IF NOT EXISTS paused_guilds (
      guild_id TEXT PRIMARY KEY
    )`,
    `CREATE TABLE IF NOT EXISTS metadata_replies (
      original_id TEXT NOT NULL,
      reply_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (original_id, reply_id)
    )`
  ],
  'write'
);

await db.execute({
  sql: 'DELETE FROM metadata_replies WHERE created_at < unixepoch() - ?',
  args: [REPLY_TTL_SECONDS]
});
