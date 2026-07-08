import { Events } from 'discord.js';
import type { Event } from '@/types';
import { cleanupReplies } from '@/utils/reply-store';

export const event: Event<Events.MessageDelete> = {
  name: Events.MessageDelete,
  execute: async (message) => {
    await cleanupReplies(message.client, message.id);
  }
};
