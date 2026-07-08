import { Client, GatewayIntentBits, Partials } from 'discord.js';

export const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    // Required to receive attachments on uploaded messages
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  // Emit messageDelete for uncached messages (e.g. posted before a restart)
  partials: [Partials.Message]
});
