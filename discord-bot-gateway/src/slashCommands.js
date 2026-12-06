import {
  findCatalogEntry,
  formatCompactNumber,
  PRODUCTION_SITE_BASE_URL,
  searchCatalogEntries,
} from './apexSync.js';
import { buildValueEmbed, buildWikiEmbed } from './autoAnswer.js';
import { scrubReply } from './safety.js';

export const SLASH_COMMANDS = [
  {
    name: 'value',
    description: 'Look up a live unit trade value, gems, coins, and demand from apex-db',
    options: [
      {
        name: 'unit',
        description: 'Unit name or slug (e.g. "Shiny Ball", "LMG", "CrusherBall")',
        type: 3, // STRING
        required: true,
        autocomplete: true,
      },
    ],
  },
  {
    name: 'wiki',
    description: 'Look up unit, map, item, or crate stats and obtain methods from the WIKI',
    options: [
      {
        name: 'entry',
        description: 'Unit, map, crate, or item name',
        type: 3,
        required: true,
        autocomplete: true,
      },
    ],
  },
  {
    name: 'search',
    description: 'Search units, rarities, items, crates, and maps in apex-db',
    options: [
      {
        name: 'query',
        description: 'Name, rarity, or unit role',
        type: 3,
        required: true,
      },
    ],
  },
  {
    name: 'top',
    description: 'Show the highest valued units in the live value database',
    options: [
      {
        name: 'count',
        description: 'How many units to display (default 10, max 20)',
        type: 4, // INTEGER
        required: false,
      },
    ],
  },
  {
    name: 'bot-status',
    description: 'Check live sync health and database coverage for APEX Bot',
  },
  {
    name: 'rank',
    description: 'Show a member’s level, XP, and server rank',
    options: [
      {
        name: 'member',
        description: 'The member to check, defaulting to you',
        type: 6,
        required: false,
      },
    ],
  },
  {
    name: 'leaderboard',
    description: 'Show the server level leaderboard',
    options: [
      {
        name: 'count',
        description: 'How many members to show, up to 20',
        type: 4,
        required: false,
      },
    ],
  },
];

export async function handleAutocomplete(interaction, sync) {
  const focused = interaction.options?.getFocused?.() || '';
  const matches = searchCatalogEntries(sync?.catalog, focused || 'ball', 20);
  await interaction.respond(
    matches.map((entry) => ({
      name: `${entry.name}${entry.rarity ? ` (${entry.rarity})` : ''}`.slice(0, 100),
      value: entry.slug.slice(0, 100),
    }))
  );
}

export async function handleSlashCommand(interaction, sync, leveling = null) {
  const siteBase = sync?.siteBaseUrl || PRODUCTION_SITE_BASE_URL;
  const name = interaction.commandName;

  if (name === 'value') {
    const query = interaction.options.getString('unit', true);
    const entry = findCatalogEntry(sync?.catalog, query);
    if (!entry || !entry.value) {
      await interaction.reply({
        content: `No live trade value entry matched **${scrubReply(query, 80)}**. Try \`/search\` to browse matching units.`,
        ephemeral: true,
      });
      return;
    }
    await interaction.reply({ embeds: [buildValueEmbed(entry, siteBase)] });
    return;
  }

  if (name === 'wiki') {
    const query = interaction.options.getString('entry', true);
    const entry = findCatalogEntry(sync?.catalog, query);
    if (!entry || (!entry.wiki && !entry.extra)) {
      await interaction.reply({
        content: `No live WIKI entry matched **${scrubReply(query, 80)}**. Try \`/search\` to find exact spellings.`,
        ephemeral: true,
      });
      return;
    }
    await interaction.reply({ embeds: [buildWikiEmbed(entry, siteBase)] });
    return;
  }

  if (name === 'search') {
    const query = interaction.options.getString('query', true);
    const results = searchCatalogEntries(sync?.catalog, query, 10);
    if (!results.length) {
      await interaction.reply({
        content: `No units or WIKI entries matched **${scrubReply(query, 80)}**.`,
        ephemeral: true,
      });
      return;
    }
    const lines = results.map((item) => {
      const val = item.value ? ` · Value: **${formatCompactNumber(item.value.baseValue ?? item.value.base_value)}**` : '';
      return `• **${scrubReply(item.name, 70)}**${item.rarity ? ` (${scrubReply(item.rarity, 30)})` : ''}${val}`;
    });
    await interaction.reply({
      embeds: [{
        title: `🔍 Results for "${scrubReply(query, 60)}"`,
        description: lines.join('\n'),
        color: 0x38bdf8,
        footer: { text: `${sync?.catalog?.allEntries?.length || 0} indexed apex-db entries` },
      }],
    });
    return;
  }

  if (name === 'top') {
    const count = Math.min(20, Math.max(3, interaction.options.getInteger('count') || 10));
    const ranked = (sync?.catalog?.allEntries || [])
      .filter((entry) => {
        const num = Number(entry.value?.baseValue ?? entry.value?.base_value);
        return Number.isFinite(num) && num > 0;
      })
      .sort((a, b) => Number(b.value?.baseValue ?? b.value?.base_value) - Number(a.value?.baseValue ?? a.value?.base_value))
      .slice(0, count);

    if (!ranked.length) {
      await interaction.reply({ content: 'No numeric unit values are indexed yet.', ephemeral: true });
      return;
    }
    const lines = ranked.map((entry, idx) => {
      const val = formatCompactNumber(entry.value?.baseValue ?? entry.value?.base_value);
      return `**#${idx + 1}** ${scrubReply(entry.name, 60)} — **${val}** (${scrubReply(entry.value?.demand || 'N/A', 24)})`;
    });
    await interaction.reply({
      embeds: [{
        title: `🏆 Top ${ranked.length} Valued Units`,
        description: lines.join('\n'),
        color: 0xf59e0b,
        url: `${siteBase}/values`,
      }],
    });
    return;
  }

  if (name === 'rank') {
    if (!leveling || sync?.config?.leveling?.enabled === false) {
      await interaction.reply({ content: 'The leveling system is currently disabled.', ephemeral: true });
      return;
    }
    if (!leveling.loaded) {
      await interaction.reply({ content: 'Level data is still loading for this server.', ephemeral: true });
      return;
    }
    const targetUser = interaction.options.getUser('member') || interaction.user;
    await leveling.rankReply(interaction, targetUser.id);
    return;
  }

  if (name === 'leaderboard') {
    if (!leveling || sync?.config?.leveling?.enabled === false) {
      await interaction.reply({ content: 'The leveling system is currently disabled.', ephemeral: true });
      return;
    }
    if (!leveling.loaded) {
      await interaction.reply({ content: 'Level data is still loading for this server.', ephemeral: true });
      return;
    }
    const count = Math.min(20, Math.max(3, interaction.options.getInteger('count') || 10));
    const top = leveling.getLeaderboard(interaction.guildId, count);
    if (!top.length) {
      await interaction.reply({ content: 'No one has earned XP yet.', ephemeral: true });
      return;
    }
    const lines = top.map((entry, index) => `**#${index + 1}** <@${entry.userId}> — Level **${entry.level}** · ${entry.xp.toLocaleString()} XP`);
    await interaction.reply({
      embeds: [{ title: '🏆 Level Leaderboard', description: lines.join('\n'), color: 0xf59e0b }],
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (name === 'bot-status') {
    const cfg = sync?.config || {};
    await interaction.reply({
      ephemeral: true,
      embeds: [{
        title: '🤖 APEX Gateway Bot Status',
        color: 0x34d399,
        fields: [
          { name: 'Indexed Entries', value: String(sync?.catalog?.allEntries?.length || 0), inline: true },
          { name: 'DB Version', value: `v${sync?.catalog?.version || 0}`, inline: true },
          { name: 'Honeypot', value: cfg.honeypot?.enabled ? `Active (#${cfg.honeypot.channelId})` : 'Off', inline: true },
          { name: 'Automod', value: cfg.moderation?.enabled !== false ? 'Active' : 'Off', inline: true },
          { name: 'Auto-Answer', value: cfg.autoAnswer?.enabled !== false ? `Active (${cfg.autoAnswer?.faqRules?.length || 0} FAQs)` : 'Off', inline: true },
          { name: 'Auto-React', value: cfg.autoReact?.enabled !== false ? `Active (${cfg.autoReact?.rules?.length || 0} rules)` : 'Off', inline: true },
        ],
      }],
    });
  }
}
