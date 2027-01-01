const {
    SlashCommandBuilder, EmbedBuilder, MessageFlags, ContainerBuilder, SectionBuilder,
    TextDisplayBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, SeparatorBuilder, SeparatorSpacingSize
} = require('discord.js');
const { DateTime } = require('luxon');
const statsCommand = require('./stats');

const BANS_PER_PAGE = 20;
const EASTERN_TIME_ZONE = 'America/New_York';
const ALL_TIME_START = DateTime.fromObject({ year: 2027, month: 1, day: 1 }, { zone: EASTERN_TIME_ZONE }).toMillis();
const EASTERN_DATE = new Intl.DateTimeFormat('en-US', {
    timeZone: EASTERN_TIME_ZONE, year: 'numeric', month: 'numeric', day: 'numeric'
});
const DAY_MS = 24 * 60 * 60 * 1000;

const DECREASE_TIERS = [
    [0, 9, 'Neutral Performance'],
    [10, 20, 'Decent Performance'],
    [30, 40, 'Slightly Underperforming'],
    [50, 60, 'Underperforming'],
    [70, 80, 'Highly Underperforming'],
    [90, 100, 'Heavily Underperforming']
];
const INCREASE_TIERS = [
    [0, 0, 'Neutral Performance'],
    [30, 70, 'Better Performance'],
    [80, 150, 'Good Performance'],
    [200, 400, 'Great Performance'],
    [500, 700, 'Amazing Performance'],
    [800, 1000, 'Spectacular Performance'],
    [1100, Infinity, 'Perfect Performance']
];

function getPerformance(current, previous, period = 'month') {
    if (previous === 0) {
        return { label: current === 0 ? 'Neutral Performance' : `No previous-${period} comparison`, change: null };
    }
    const change = Math.round(((current - previous) / previous) * 10000) / 100;
    const amount = Math.abs(change);
    const tiers = change < 0 ? DECREASE_TIERS : INCREASE_TIERS;
    let best = tiers[0];
    let bestDistance = Infinity;
    for (const tier of tiers) {
        const distance = Math.max(tier[0] - amount, amount - tier[1], 0);
        if (distance < bestDistance) {
            best = tier;
            bestDistance = distance;
        }
    }
    return { label: best[2], change };
}

function getAveragePerformance(current, previous, period = 'week') {
    if (previous === 0) {
        return { label: current === 0 ? 'Neutral Performance' : `No previous-${period} comparison`, change: null };
    }
    const rawChange = ((current - previous) / previous) * 100;
    const change = Math.round(rawChange * 100) / 100;
    let label;
    if (current === 0) label = 'No Performance';
    else if (rawChange <= -10) label = 'Decreased Performance';
    else if (rawChange < 0) label = 'Slightly Decreased Performance';
    else if (rawChange === 0) label = 'Neutral Performance';
    else if (rawChange < 10) label = 'Slight Increased Performance';
    else if (rawChange < 100) label = 'Increased Performance';
    else label = 'Great Performance';
    return { label, change };
}

function calendarParts(timestamp) {
    const parts = Object.fromEntries(EASTERN_DATE.formatToParts(new Date(timestamp))
        .filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
    const day = Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS);
    return { day, week: Math.floor((day + 3) / 7), month: parts.year * 12 + parts.month - 1 };
}

function getAveragePeriodEnds(now) {
    const eastern = DateTime.fromJSDate(now, { zone: EASTERN_TIME_ZONE });
    return {
        daily: Math.floor(eastern.startOf('day').plus({ days: 1 }).toSeconds()),
        weekly: Math.floor(eastern.startOf('week').plus({ weeks: 1 }).toSeconds()),
        monthly: Math.floor(eastern.startOf('month').plus({ months: 1 }).toSeconds())
    };
}

function getQuotaStatistics(client, logs, moderatorId, now = new Date()) {
    const nowTime = now.getTime();
    const today = calendarParts(nowTime);
    const entries = new Map();
    for (const entry of logs) {
        if (!statsCommand.isBanEntry(entry)) continue;
        const timestamp = new Date(entry.timestamp || '').getTime();
        const userId = String(entry.userId || '').trim();
        const type = String(entry.blacklistType || '').trim().toLowerCase();
        const rawModerator = String(entry.moderatorId || '').trim();
        if (!Number.isFinite(timestamp) || timestamp > nowTime || !userId || !type || !rawModerator) continue;
        const calendar = calendarParts(timestamp);
        const key = `${calendar.month}:${userId}:${type}`;
        const mod = client.whitelistedModeratorIds?.has(rawModerator)
            ? String(client.statsOwnerId || '1486503754617323530') : rawModerator;
        const existing = entries.get(key);
        if (!existing || (existing.moderatorId === mod && timestamp < existing.timestamp)) {
            entries.set(key, { timestamp, calendar, moderatorId: mod });
        }
    }

    const own = [...entries.values()].filter(entry => entry.moderatorId === String(moderatorId));
    const first = own.reduce((earliest, entry) =>
        !earliest || entry.timestamp < earliest.timestamp ? entry : earliest, null);
    const total = own.length;
    return {
        thisWeek: own.filter(entry => entry.calendar.week === today.week).length,
        lastWeek: own.filter(entry => entry.calendar.week === today.week - 1).length,
        thisMonth: own.filter(entry => entry.calendar.month === today.month).length,
        lastMonth: own.filter(entry => entry.calendar.month === today.month - 1).length,
        allMods: [...entries.values()].filter(entry => entry.calendar.month === today.month).length,
        allTime: own.filter(entry => entry.timestamp >= ALL_TIME_START).length,
        daily: first ? total / (today.day - first.calendar.day + 1) : 0,
        weekly: first ? total / (today.week - first.calendar.week + 1) : 0,
        monthly: first ? total / (today.month - first.calendar.month + 1) : 0
    };
}

async function buildMonthlyBansPayload(client, guildId, moderatorId, year, month, page, adminViewerId = null) {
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
        month: 'long', year: 'numeric', timeZone: EASTERN_TIME_ZONE
    });
    const embed = new EmbedBuilder()
        .setColor(0x36393f)
        .setTitle(`Recent actions — ${monthLabel}`)
        .setDescription(lines.length ? lines.join('\n') : 'No logged bans for this month.')
        .setFooter({ text: `Page ${page + 1}/${totalPages} · Logged bans: ${bans.length}${lookupFailed ? ' · Username lookup failed' : ''}` });
    const pageId = pageNumber => adminViewerId
        ? `quota_admin_page:${adminViewerId}:${moderatorId}:${year}:${month}:${pageNumber}`
        : `quota_bans_page:${moderatorId}:${year}:${month}:${pageNumber}`;
    const components = totalPages > 1 ? [
        new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(pageId(Math.max(0, page - 1)))
                .setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
            new ButtonBuilder().setCustomId(pageId(Math.min(totalPages - 1, page + 1)))
                .setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(page === totalPages - 1)
        )
    ] : [];
    return { embeds: [embed], components };
}

function buildQuotaEmbed(client, guildId, user, logs, now = new Date()) {
    const statistics = getQuotaStatistics(client, logs, user.id, now);
    const weeklyBans = getPerformance(statistics.thisWeek, statistics.lastWeek, 'week');
    const weeklyAverage = getAveragePerformance(statistics.thisWeek, statistics.lastWeek);
    const monthlyBans = getPerformance(statistics.thisMonth, statistics.lastMonth);
    const monthlyAverage = getAveragePerformance(statistics.thisMonth, statistics.lastMonth, 'month');
    const periodEnds = getAveragePeriodEnds(now);
    const formatCount = value => Math.round(value).toLocaleString('en-US');
    const formatChange = result => result.change === null ? '' : ` (${result.change > 0 ? '+' : ''}${result.change.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%)`;
    const startNote = now.getTime() < ALL_TIME_START ? ` (Starts Recording <t:${ALL_TIME_START / 1000}:R>)` : '';
    const monthLabel = now.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: EASTERN_TIME_ZONE
    });
    return new EmbedBuilder()
        .setColor(0x36393f)
        .setTitle(`Mod Performance — ${monthLabel}`)
        .setDescription([
            `Bans this month: **${formatCount(statistics.thisMonth)}**`,
            `Bans last month: **${formatCount(statistics.lastMonth)}**`,
            `Bans all mods (this month): **${formatCount(statistics.allMods)}**`,
            `Bans All Time: **${formatCount(statistics.allTime)}**${startNote}`,
            '',
            `Average daily bans: **${formatCount(statistics.daily)}** · next period <t:${periodEnds.daily}:R>`,
            `Average weekly bans: **${formatCount(statistics.weekly)}** · next period <t:${periodEnds.weekly}:R>`,
            `Average monthly bans: **${formatCount(statistics.monthly)}** · next period <t:${periodEnds.monthly}:R>`,
            '',
            `**Weekly Bans:** \`${weeklyBans.label}\`${formatChange(weeklyBans)} — \`${formatCount(statistics.lastWeek)}\` -> \`${formatCount(statistics.thisWeek)}\``,
            '-# Last Week vs This Week',
            `**Weekly Average:** \`${weeklyAverage.label}\`${formatChange(weeklyAverage)} — \`${formatCount(statistics.lastWeek)}\` -> \`${formatCount(statistics.thisWeek)}\``,
            '-# Last Week vs This Week',
            '',
            `**Monthly Bans:** \`${monthlyBans.label}\`${formatChange(monthlyBans)} — \`${formatCount(statistics.lastMonth)}\` -> \`${formatCount(statistics.thisMonth)}\``,
            '-# Last Month vs This Month',
            `**Monthly Average:** \`${monthlyAverage.label}\`${formatChange(monthlyAverage)} — \`${formatCount(statistics.lastMonth)}\` -> \`${formatCount(statistics.thisMonth)}\``,
            '-# Last Month vs This Month'
        ].join('\n'));
}

module.exports = {
    name: 'performance',
    description: 'View your moderation ban statistics.',
    data: new SlashCommandBuilder()
        .setName('performance')
        .setDescription('View your moderation ban statistics.'),
    async execute({ client, message }) {
        if (!message.guild) return null;
        return message.reply({ embeds: [buildQuotaEmbed(client, message.guild.id, message.author, client.getModLogs(message.guild.id))] });
    },
    async executeInteraction({ client, interaction }) {
        return module.exports.replyForModerator({ client, interaction }, interaction.user);
    },
    async replyForModerator({ client, interaction }, moderator, adminView = false) {
        if (!interaction.guild) {
            return interaction.reply({ content: 'This command must be used in a server.', flags: MessageFlags.Ephemeral });
        }
        const now = new Date();
        const embed = buildQuotaEmbed(client, interaction.guild.id, moderator, client.getModLogs(interaction.guild.id), now).toJSON();
        const [details, averages, ...performance] = embed.description.split('\n\n');
        const monthName = now.toLocaleDateString('en-US', { month: 'long', timeZone: EASTERN_TIME_ZONE });
        const container = new ContainerBuilder()
            .setAccentColor(embed.color)
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${embed.title}${adminView ? ` — <@${moderator.id}>` : ''}`))
            .addSectionComponents(
                new SectionBuilder()
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent('### <:ban:1356003566925512934> Ban Totals'))
                    .setButtonAccessory(
                        new ButtonBuilder()
                            .setCustomId('quota_quests')
                            .setLabel('Goals')
                            .setStyle(ButtonStyle.Secondary)
                    )
            )
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(details))
            .addSeparatorComponents(new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Large))
            .addSectionComponents(
                new SectionBuilder()
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent('### 📊 Averages'))
                    .setButtonAccessory(
                        new ButtonBuilder()
                            .setCustomId(adminView ? `quota_admin_bans:${interaction.user.id}:${moderator.id}` : 'quota_recent_bans')
                            .setLabel(`${monthName} Bans`)
                            .setStyle(ButtonStyle.Secondary)
                    )
            )
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(averages))
            .addSeparatorComponents(new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Large))
            .addTextDisplayComponents(new TextDisplayBuilder()
                .setContent(`### <:performance:1356003575758589972> Mod Performance\n${performance.join('\n\n')}`));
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
        const adminBans = /^quota_admin_bans:(\d+):(\d+)$/.exec(interaction.customId);
        const adminPage = /^quota_admin_page:(\d+):(\d+):(\d{4}):(\d{1,2}):(\d+)$/.exec(interaction.customId);
        if (adminBans || adminPage) {
            const [, viewerId, moderatorId] = adminBans || adminPage;
            if (!interaction.guildId || interaction.user.id !== viewerId || !client.hardcodedAdmins?.has(viewerId)) {
                await interaction.reply({ content: 'This ban list is unavailable for you.', flags: MessageFlags.Ephemeral });
                return true;
            }
            if (adminBans) {
                const { year, month } = statsCommand.getMonthRange();
                await interaction.deferReply({ flags: MessageFlags.Ephemeral });
                await interaction.editReply(await buildMonthlyBansPayload(client, interaction.guildId, moderatorId, year, month + 1, 0, viewerId));
                return true;
            }
            const year = Number(adminPage[3]);
            const month = Number(adminPage[4]);
            const page = Number(adminPage[5]);
            if (year < 2000 || month < 1 || month > 12 || !Number.isSafeInteger(page)) {
                await interaction.reply({ content: 'This ban list is unavailable for you.', flags: MessageFlags.Ephemeral });
                return true;
            }
            await interaction.deferUpdate();
            await interaction.editReply(await buildMonthlyBansPayload(client, interaction.guildId, moderatorId, year, month, page, viewerId));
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
    },
    getQuotaStatistics,
    buildQuotaEmbed,
    getAveragePeriodEnds,
    getPerformance,
    getAveragePerformance
};
