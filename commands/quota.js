const {
    SlashCommandBuilder, EmbedBuilder, MessageFlags, ContainerBuilder, SectionBuilder,
    TextDisplayBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder
} = require('discord.js');
const statsCommand = require('./stats');

const BANS_PER_PAGE = 20;

async function buildMonthlyBansPayload(client, guildId, moderatorId, year, month, page) {
    const date = new Date(Date.UTC(year, month - 1, 15, 12));
    const { start, end } = statsCommand.getMonthRange(date);
    const bans = client.getModLogs(guildId)
        .filter(entry => {
            const time = new Date(entry.timestamp || '').getTime();
            return statsCommand.isBanEntry(entry)
                && String(entry.moderatorId || '') === moderatorId
                && Number.isFinite(time) && time >= start && time < end;
        })
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const totalPages = Math.max(1, Math.ceil(bans.length / BANS_PER_PAGE));
    page = Math.max(0, Math.min(page, totalPages - 1));
    const pageBans = bans.slice(page * BANS_PER_PAGE, (page + 1) * BANS_PER_PAGE);
    const missingIds = [...new Set(pageBans
        .filter(entry => !/^[A-Za-z0-9_]{3,20}$/.test(String(entry.userTag || ''))
            || String(entry.userTag) === String(entry.userId))
        .map(entry => String(entry.userId || ''))
        .filter(id => /^\d+$/.test(id) && Number.isSafeInteger(Number(id))))];
    const usernames = new Map();
    let lookupFailed = false;
    if (missingIds.length) {
        try {
            const response = await fetch('https://users.roblox.com/v1/users', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userIds: missingIds.map(Number), excludeBannedUsers: false }),
                signal: AbortSignal.timeout(8000)
            });
            if (!response.ok) throw new Error(`Roblox returned HTTP ${response.status}`);
            const body = await response.json();
            if (!Array.isArray(body.data)) throw new Error('Roblox returned an invalid user list');
            for (const user of body.data) {
                if (missingIds.includes(String(user.id)) && /^[A-Za-z0-9_]{3,20}$/.test(user.name || '')) {
                    usernames.set(String(user.id), user.name);
                }
            }
        } catch (error) {
            lookupFailed = true;
            console.error('Failed to resolve monthly ban usernames:', error);
        }
    }
    const lines = pageBans.map(entry => {
        const id = String(entry.userId || 'Unknown ID').replace(/`/g, '');
        const tag = String(entry.userTag || '');
        const name = /^[A-Za-z0-9_]{3,20}$/.test(tag) && tag !== id ? tag : usernames.get(id);
        return `🔨 <t:${Math.floor(new Date(entry.timestamp).getTime() / 1000)}:R> · \`${id}\` · \`${name ? `@${name}` : 'Username unavailable'}\``;
    });
    const monthLabel = date.toLocaleDateString('en-US', {
        month: 'long', year: 'numeric', timeZone: 'America/New_York'
    });
    const embed = new EmbedBuilder()
        .setColor(0x36393f)
        .setTitle(`Recent actions — ${monthLabel}`)
        .setDescription(lines.length ? lines.join('\n') : 'No logged bans for this month.')
        .setFooter({ text: `Page ${page + 1}/${totalPages} · Logged bans: ${bans.length}${lookupFailed ? ' · Username lookup failed' : ''}` });
    const components = totalPages > 1 ? [
        new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`quota_bans_page:${moderatorId}:${year}:${month}:${Math.max(0, page - 1)}`)
                .setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
            new ButtonBuilder().setCustomId(`quota_bans_page:${moderatorId}:${year}:${month}:${Math.min(totalPages - 1, page + 1)}`)
                .setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(page === totalPages - 1)
        )
    ] : [];
    return { embeds: [embed], components };
}

function buildQuotaEmbed(client, guildId, user, logs, now = new Date()) {
    const { counts, totalBans } = statsCommand.getModeratorBanCounts(client, guildId, logs, now);
    const userBans = counts.get(String(user.id)) || 0;
    const share = totalBans > 0 ? (userBans / totalBans) * 100 : 0;
    const quota = statsCommand.QUOTA_PERCENT;
    const additionalNeeded = statsCommand.getAdditionalBansNeeded(userBans, totalBans);
    const monthLabel = now.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'America/New_York'
    });
    const standing = share >= quota
        ? `✅ Above quota (${share.toFixed(1)}%)`
        : `⚠️ Below quota (${share.toFixed(1)}%) — need ${additionalNeeded} more ban(s) to reach ${quota}%`;

    return new EmbedBuilder()
        .setColor(0x36393f)
        .setTitle(`Your quota standing — ${monthLabel}`)
        .setDescription([
            `Bans this month: **${userBans}**`,
            `Total bans (all mods): **${totalBans}**`,
            `Your share: **${share.toFixed(1)}%** (quota: ${quota}%)`,
            '',
            standing
        ].join('\n'));
}

module.exports = {
    name: 'quota',
    description: 'View your current-month moderation quota standing.',
    data: new SlashCommandBuilder()
        .setName('quota')
        .setDescription('View your current-month moderation quota standing.'),
    async execute({ client, message }) {
        if (!message.guild) return null;
        return message.reply({ embeds: [buildQuotaEmbed(client, message.guild.id, message.author, client.getModLogs(message.guild.id))] });
    },
    async executeInteraction({ client, interaction }) {
        if (!interaction.guild) {
            return interaction.reply({ content: 'This command must be used in a server.', flags: MessageFlags.Ephemeral });
        }
        const now = new Date();
        const embed = buildQuotaEmbed(client, interaction.guild.id, interaction.user, client.getModLogs(interaction.guild.id), now).toJSON();
        const [details, standing] = embed.description.split('\n\n');
        const monthName = now.toLocaleDateString('en-US', { month: 'long', timeZone: 'America/New_York' });
        const container = new ContainerBuilder()
            .setAccentColor(embed.color)
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${embed.title}`))
            .addSectionComponents(
                new SectionBuilder()
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent(details))
                    .setButtonAccessory(
                        new ButtonBuilder()
                            .setCustomId('quota_quests')
                            .setLabel('Quests')
                            .setStyle(ButtonStyle.Secondary)
                    )
            )
            .addSectionComponents(
                new SectionBuilder()
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent(standing))
                    .setButtonAccessory(
                        new ButtonBuilder()
                            .setCustomId('quota_recent_bans')
                            .setLabel(`${monthName} Bans`)
                            .setStyle(ButtonStyle.Secondary)
                    )
            );
        return interaction.reply({
            components: [container],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
        });
    },
    async handleButton({ client, interaction }) {
        if (interaction.customId === 'quota_quests') {
            await interaction.reply({ content: 'Coming Soon', flags: MessageFlags.Ephemeral });
            return true;
        }
        if (interaction.customId === 'quota_recent_bans') {
            if (!interaction.guildId) {
                await interaction.reply({ content: 'This action must be used in a server.', flags: MessageFlags.Ephemeral });
                return true;
            }
            const { year, month } = statsCommand.getMonthRange();
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const payload = await buildMonthlyBansPayload(client, interaction.guildId, interaction.user.id, year, month + 1, 0);
            await interaction.editReply(payload);
            return true;
        }
        const match = /^quota_bans_page:(\d+):(\d{4}):(\d{1,2}):(\d+)$/.exec(interaction.customId);
        if (!match) return false;
        const [, moderatorId, yearText, monthText, pageText] = match;
        const year = Number(yearText);
        const month = Number(monthText);
        const page = Number(pageText);
        if (!interaction.guildId || interaction.user.id !== moderatorId || year < 2000 || month < 1 || month > 12 || !Number.isSafeInteger(page)) {
            await interaction.reply({ content: 'This ban list is unavailable for you.', flags: MessageFlags.Ephemeral });
            return true;
        }
        await interaction.deferUpdate();
        await interaction.editReply(await buildMonthlyBansPayload(client, interaction.guildId, moderatorId, year, month, page));
        return true;
    }
};
