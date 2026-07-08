import { Events } from 'discord.js';
import type { Event } from '@/types';
import { cleanupReplies } from '@/utils/reply-store';

export const event: Event<Events.MessageBulkDelete> = {
  name: Events.MessageBulkDelete,
  execute: async (messages, channel) => {
    for (const id of messages.keys()) {
      await cleanupReplies(channel.client, id);
    }
  }
};
