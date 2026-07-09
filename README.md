# genmeta-bot

![Banner](docs/images/bot-banner.png)

A Discord bot that detects image generation metadata in uploaded PNG files and replies with an embed.
Based on [discord-bot-template](https://github.com/caru-ini/discord-bot-template) (Bun + TypeScript + discord.js v14).

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/genmeta-bot?referralCode=DIAbPh&utm_medium=integration&utm_source=template&utm_campaign=generic)

## Features

- Detects **NovelAI**, **A1111 (Stable Diffusion WebUI)**, and **Forge** metadata
- Reads both PNG text chunks (tEXt / zTXt / iTXt) and **stealth metadata** (`stealth_pnginfo` / `stealth_pngcomp` embedded in alpha / RGB channel LSBs)
- On detection, replies with an embed showing prompt, negative prompt, model, sampler, steps, CFG, seed, and size (does nothing when no metadata is found)
- Shows the source (NovelAI / A1111 / Forge) and detection method in the embed footer
- Supports NovelAI V4/4.5 character prompts (`char_captions`)
- Deletes its reply automatically when the original image message is deleted
- Persists pause state and reply links to [Turso](https://turso.tech/) (`TURSO_DATABASE_URL`; falls back to a local `file:data/bot.db` when unset)

## Commands

| Command | Description |
| ------- | ----------- |
| `/pause` | Toggle detection in the current channel (admin only) |
| `/pause-all` | Toggle detection across the whole server (admin only) |
| `/ping` `/info` | Utilities from the template |

## Setup

```bash
bun install
cp .env.example .env  # set your token etc.
bun run deploy-commands           # register commands to a guild (development)
bun run deploy-commands --global  # register globally (production)
bun run start
```

> [!IMPORTANT]
> Enable **Message Content Intent** in the Bot settings on the [Discord Developer Portal](https://discord.com/developers/applications) so the bot can read attachments.

## Scripts

| Command | Description |
| ------- | ----------- |
| `bun run start` | Start the bot |
| `bun run deploy-commands` | Register slash commands |
| `bun run test` | Run tests |
| `bun run check` | Biome lint + format |
| `bun run typecheck` | Type check |

## Structure

```
src/
├── commands/
│   ├── pause.ts          # /pause
│   └── pause-all.ts      # /pause-all
├── events/
│   ├── message-create.ts      # detect attachments and reply
│   ├── message-delete.ts      # remove replies when the original is deleted
│   └── message-delete-bulk.ts # same, for bulk deletions
└── utils/
    ├── image-metadata.ts # metadata extraction (text chunks + stealth)
    ├── metadata-embed.ts # embed building
    ├── db.ts             # Turso (libSQL) client + schema
    ├── pause-store.ts    # pause state persistence
    └── reply-store.ts    # original message ↔ reply links
```

## Contributing

Issues and PRs are welcome. Before writing code, please open an Issue describing what you want to change and how — once it gets an OK from the maintainer, go ahead. This keeps you from spending time on a PR that might not be merged.

When you open a PR:

- Use [Conventional Commits](https://www.conventionalcommits.org/) with a scope (e.g. `feat(commands): add /pause`), subject within 72 characters
- Rebase onto `main` to resolve conflicts — no merge commits
- Make sure `bun run check`, `bun run typecheck` and `bun run test` pass
- Keep each PR focused on one topic

## License

[MIT](LICENSE)
