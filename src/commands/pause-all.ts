import {
  type ChatInputCommandInteraction,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder
} from 'discord.js';
import type { Command } from '@/types';
import { toggleGuildPause } from '@/utils/pause-store';

export const command: Command<ChatInputCommandInteraction> = {
  data: new SlashCommandBuilder()
    .setName('pause-all')
    .setDescription(
      'Pause/resume metadata detection across this server (admin only)'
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

    const paused = await toggleGuildPause(interaction.guildId);
    await interaction.reply({
      content: paused
        ? '⏸️ Metadata detection paused across this server. Run `/pause-all` again to resume.'
        : '▶️ Metadata detection resumed across this server.',
      flags: MessageFlags.Ephemeral
    });
  }
};
