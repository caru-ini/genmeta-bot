import {
  type ChatInputCommandInteraction,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder
} from 'discord.js';
import type { Command } from '@/types';
import { toggleChannelPause } from '@/utils/pause-store';

export const command: Command<ChatInputCommandInteraction> = {
  data: new SlashCommandBuilder()
    .setName('pause')
    .setDescription(
      'Pause/resume metadata detection in this channel (admin only)'
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setContexts(InteractionContextType.Guild),
  execute: async (interaction) => {
    if (
      !interaction.inGuild() ||
      !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
    ) {
      await interaction.reply({
        content: 'This command can only be used by administrators in a server.',
        flags: MessageFlags.Ephemeral
      });
      return;
    }

    const paused = await toggleChannelPause(
      interaction.guildId,
      interaction.channelId
    );
    await interaction.reply({
      content: paused
        ? '⏸️ Metadata detection paused in this channel. Run `/pause` again to resume.'
        : '▶️ Metadata detection resumed in this channel.',
      flags: MessageFlags.Ephemeral
    });
  }
};
