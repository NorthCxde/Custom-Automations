const test = require('node:test');
const assert = require('node:assert/strict');
const stats = require('../commands/stats');
const quota = require('../commands/performance');
const adminPerformance = require('../commands/adminperformance');
const { buildSummaryEmbed } = require('../commands/summary');
const { ComponentType, MessageFlags, SeparatorSpacingSize } = require('discord.js');

const guildId = 'guild';
const moderatorId = '123456789012345678';
const otherId = '223456789012345678';
const traineeId = '323456789012345678';

function fixture(counts) {
    const { year, month } = stats.getMonthRange();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    const overrides = new Map(Object.entries(counts));
    const logs = [];
    return {
        manualModerators: new Set(Object.keys(counts)),
        whitelistedModeratorIds: new Set(),
        removedModerators: new Set(),
        statsOverrides: new Map([[guildId, new Map([[monthKey, overrides]])]]),
        getModLogs: () => logs,
        logs
    };
}

test('/performance displays the requested statistics privately and retains both buttons', async () => {
    const client = fixture({ [moderatorId]: 6, [otherId]: 94 });
    let response;
    await quota.executeInteraction({
        client,
        interaction: {
            guild: { id: guildId }, user: { id: moderatorId },
            reply: async payload => { response = payload; }
        }
    });
    assert.equal(response.flags, MessageFlags.Ephemeral | MessageFlags.IsComponentsV2);
    assert.equal(quota.data.toJSON().name, 'performance');
    const container = response.components[0].toJSON();
    assert.equal(container.type, ComponentType.Container);
    assert.match(container.components[0].content, /^## Mod Performance — /);
    const section = container.components[1];
    assert.equal(section.type, ComponentType.Section);
    assert.equal(section.components[0].content, '### <:ban:1356003566925512934> Ban Totals');
    assert.equal(container.components[2].type, ComponentType.TextDisplay);
    const totals = container.components[2].content.split('\n');
    assert.deepEqual(totals.slice(0, 3), [
        'Bans this month: **0**',
        'Bans last month: **0**',
        'Bans all mods (this month): **0**'
    ]);
    assert.match(totals[3], /^Bans All Time: \*\*0\*\*(?: \(Starts Recording <t:\d+:R>\))?$/);
    assert.deepEqual(container.components[3], { type: ComponentType.Separator, divider: false, spacing: SeparatorSpacingSize.Large });
    assert.equal(container.components[4].components[0].content, '### 📊 Averages');
    assert.equal(container.components[5].type, ComponentType.TextDisplay);
    const averageLines = container.components[5].content.split('\n');
    assert.match(averageLines[0], /^Average daily bans: \*\*0\*\* · next period <t:\d+:R>$/);
    assert.match(averageLines[1], /^Average weekly bans: \*\*0\*\* · next period <t:\d+:R>$/);
    assert.match(averageLines[2], /^Average monthly bans: \*\*0\*\* · next period <t:\d+:R>$/);
    assert.deepEqual(container.components[6], { type: ComponentType.Separator, divider: false, spacing: SeparatorSpacingSize.Large });
    assert.equal(container.components[7].content,
        '### <:performance:1356003575758589972> Mod Performance\n**Weekly Bans:** `Neutral Performance` — `0` -> `0`\n-# Last Week vs This Week\n**Weekly Average:** `Neutral Performance` — `0` -> `0`\n-# Last Week vs This Week\n\n**Monthly Bans:** `Neutral Performance` — `0` -> `0`\n-# Last Month vs This Month\n**Monthly Average:** `Neutral Performance` — `0` -> `0`\n-# Last Month vs This Month');
    assert.doesNotMatch(JSON.stringify(container), /Moderator Points/);
    assert.equal(section.accessory.custom_id, 'quota_quests');
    assert.equal(section.accessory.label, 'Goals');
    assert.equal(container.components[4].accessory.custom_id, 'quota_recent_bans');
    const monthName = new Date().toLocaleDateString('en-US', { month: 'long', timeZone: 'America/New_York' });
    assert.equal(container.components[4].accessory.label, `${monthName} Bans`);
    let buttonResponse;
    assert.equal(await quota.handleButton({ interaction: {
        customId: 'quota_quests',
        reply: async payload => { buttonResponse = payload; }
    } }), true);
    assert.deepEqual(buttonResponse, { content: 'Coming Soon', flags: MessageFlags.Ephemeral });
});

test('average countdowns end at Eastern calendar boundaries across daylight saving and year changes', () => {
    for (const [now, daily, weekly, monthly] of [
        ['2026-03-08T06:30:00Z', '2026-03-09T04:00:00Z', '2026-03-09T04:00:00Z', '2026-04-01T04:00:00Z'],
        ['2026-11-01T04:30:00Z', '2026-11-02T05:00:00Z', '2026-11-02T05:00:00Z', '2026-12-01T05:00:00Z'],
        ['2026-12-31T23:00:00Z', '2027-01-01T05:00:00Z', '2027-01-04T05:00:00Z', '2027-01-01T05:00:00Z']
    ]) {
        const unix = value => Date.parse(value) / 1000;
        assert.deepEqual(quota.getAveragePeriodEnds(new Date(now)), {
            daily: unix(daily), weekly: unix(weekly), monthly: unix(monthly)
        });
    }
});

test('/performance compares current bans with the entire previous month', async () => {
    const now = new Date();
    const { year, month } = stats.getMonthRange(now);
    const previous = new Date(Date.UTC(year, month - 1, 15, 12)).toISOString();
    for (const [current, previousCount, expected] of [
        [0, 1, 'Heavily Underperforming'], [2, 1, 'Good Performance'], [1, 1, 'Neutral Performance']
    ]) {
        const client = fixture({});
        const base = { moderatorId, action: 'ban', source: 'trello_blacklist', blacklistType: 'Blacklist' };
        for (let i = 0; i < current; i++) {
            client.logs.push({ ...base, userId: `current${i}`, timestamp: now.toISOString() });
        }
        for (let i = 0; i < previousCount; i++) {
            client.logs.push({ ...base, userId: `previous${i}`, timestamp: previous });
        }
        let payload;
        await quota.executeInteraction({
            client,
            interaction: { guild: { id: guildId }, user: { id: moderatorId }, reply: async value => { payload = value; } }
        });
        const performance = payload.components[0].toJSON().components[7].content;
        assert.ok(performance.includes(`**Monthly Bans:** \`${expected}\``));
        assert.match(performance, new RegExp(`\\*\\*Monthly Bans:\\*\\* [^\\n]*\`${previousCount}\` -> \`${current}\``));
    }
});

test('/performance applies both weekly rating charts to previous and current week bans', async () => {
    const now = new Date();
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric'
    }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
    const client = fixture({});
    const base = { moderatorId, action: 'ban', source: 'trello_blacklist', blacklistType: 'Blacklist' };
    client.logs.push(
        { ...base, userId: 'current1', timestamp: now.toISOString() },
        { ...base, userId: 'current2', timestamp: now.toISOString() },
        { ...base, userId: 'previous', timestamp: new Date(Date.UTC(parts.year, parts.month - 1, parts.day - 7, 17)).toISOString() },
        { ...base, userId: 'earlier', timestamp: new Date(Date.UTC(parts.year, parts.month - 1, parts.day - 14, 17)).toISOString() }
    );
    let response;
    await quota.executeInteraction({
        client,
        interaction: { guild: { id: guildId }, user: { id: moderatorId }, reply: async payload => { response = payload; } }
    });
    const content = response.components[0].toJSON().components[7].content;
    assert.match(content, /\*\*Weekly Bans:\*\* `Good Performance` \(\+100\.00%\) — `1` -> `2`/);
    assert.match(content, /\*\*Weekly Average:\*\* `Great Performance` \(\+100\.00%\) — `1` -> `2`\n-# Last Week vs This Week/);
});

test('/performance applies both monthly rating charts to previous and current month bans', async () => {
    const now = new Date();
    const { year, month } = stats.getMonthRange(now);
    const client = fixture({});
    const base = { moderatorId, action: 'ban', source: 'trello_blacklist', blacklistType: 'Blacklist' };
    client.logs.push(
        { ...base, userId: 'current1', timestamp: now.toISOString() },
        { ...base, userId: 'current2', timestamp: now.toISOString() },
        { ...base, userId: 'previous', timestamp: new Date(Date.UTC(year, month - 1, 15, 12)).toISOString() },
        { ...base, userId: 'earlier', timestamp: new Date(Date.UTC(year, month - 2, 15, 12)).toISOString() }
    );
    let response;
    await quota.executeInteraction({
        client,
        interaction: { guild: { id: guildId }, user: { id: moderatorId }, reply: async payload => { response = payload; } }
    });
    const content = response.components[0].toJSON().components[7].content;
    assert.match(content, /\*\*Monthly Bans:\*\* `Good Performance` \(\+100\.00%\) — `1` -> `2`/);
    assert.match(content, /\*\*Monthly Average:\*\* `Great Performance` \(\+100\.00%\) — `1` -> `2`\n-# Last Month vs This Month/);
});

test('weekly performance uses its own continuous rating thresholds', () => {
    for (const [current, expected] of [
        [0, 'No Performance'],
        [0.01, 'Decreased Performance'], [1, 'Decreased Performance'], [90, 'Decreased Performance'],
        [90.5, 'Slightly Decreased Performance'], [99.99, 'Slightly Decreased Performance'],
        [100, 'Neutral Performance'],
        [100.01, 'Slight Increased Performance'], [109.5, 'Slight Increased Performance'],
        [110, 'Increased Performance'], [199.5, 'Increased Performance'],
        [200, 'Great Performance'], [300, 'Great Performance']
    ]) {
        assert.equal(quota.getAveragePerformance(current, 100).label, expected, `current=${current}`);
    }
    assert.deepEqual(quota.getAveragePerformance(0, 0), { label: 'Neutral Performance', change: null });
    assert.deepEqual(quota.getAveragePerformance(1, 0), { label: 'No previous-week comparison', change: null });
    assert.deepEqual(quota.getAveragePerformance(1, 0, 'month'), { label: 'No previous-month comparison', change: null });
    assert.equal(quota.getAveragePerformance(1, 100000).label, 'Decreased Performance');
});

test('performance tiers cover requested thresholds, gaps, and zero baselines', () => {
    for (const [current, expected] of [
        [0, 'Heavily Underperforming'], [10, 'Heavily Underperforming'],
        [20, 'Highly Underperforming'], [30, 'Highly Underperforming'],
        [40, 'Underperforming'], [50, 'Underperforming'],
        [60, 'Slightly Underperforming'], [70, 'Slightly Underperforming'],
        [80, 'Decent Performance'], [90, 'Decent Performance'],
        [91, 'Neutral Performance'], [100, 'Neutral Performance'],
        [130, 'Better Performance'], [170, 'Better Performance'],
        [180, 'Good Performance'], [250, 'Good Performance'],
        [300, 'Great Performance'], [500, 'Great Performance'],
        [600, 'Amazing Performance'], [800, 'Amazing Performance'],
        [900, 'Spectacular Performance'], [1100, 'Spectacular Performance'],
        [1200, 'Perfect Performance'], [2100, 'Perfect Performance'], [2200, 'Perfect Performance'],
        [15, 'Highly Underperforming'], [14, 'Heavily Underperforming'],
        [35, 'Underperforming'], [34, 'Highly Underperforming'],
        [115, 'Neutral Performance'], [116, 'Better Performance'],
        [175, 'Better Performance'], [176, 'Good Performance'],
        [275, 'Good Performance'], [276, 'Great Performance'],
        [550, 'Great Performance'], [551, 'Amazing Performance'],
        [850, 'Amazing Performance'], [851, 'Spectacular Performance'],
        [1150, 'Spectacular Performance'], [1151, 'Perfect Performance']
    ]) {
        assert.equal(quota.getPerformance(current, 100).label, expected, `current=${current}`);
    }
    assert.deepEqual(quota.getPerformance(0, 0), { label: 'Neutral Performance', change: null });
    assert.deepEqual(quota.getPerformance(1, 0), { label: 'No previous-month comparison', change: null });
    assert.deepEqual(quota.getPerformance(1, 0, 'week'), { label: 'No previous-week comparison', change: null });
    assert.deepEqual(quota.getPerformance(1, 3), { label: 'Highly Underperforming', change: -66.67 });
});

test('quota uses Eastern calendar periods, unique monthly bans, and no overrides', () => {
    const client = fixture({ [moderatorId]: 500, [otherId]: 500 });
    const ban = (userId, timestamp, moderator = moderatorId, type = 'Blacklist') => ({
        action: 'ban', source: 'trello_blacklist', moderatorId: moderator,
        userId, blacklistType: type, timestamp
    });
    const logs = [
        ban('one', '2026-12-30T06:00:00Z'),
        ban('one', '2026-12-28T06:00:00Z'),
        ban('two', '2027-01-01T04:30:00Z'),
        ban('three', '2027-01-01T05:30:00Z'),
        ban('one', '2027-01-03T05:00:00Z'),
        ban('four', '2027-01-03T05:00:00Z', otherId),
        ban('future', '2027-01-05T05:00:00Z'),
        { ...ban('discord', '2027-01-03T05:00:00Z'), source: 'discord' }
    ];
    const before = structuredClone(logs);
    const result = quota.getQuotaStatistics(client, logs, moderatorId, new Date('2027-01-04T06:00:00Z'));
    assert.deepEqual(result, {
        thisWeek: 0, lastWeek: 4, thisMonth: 2, lastMonth: 2, allMods: 3, allTime: 2,
        daily: 4 / 8, weekly: 4 / 2, monthly: 4 / 2
    });
    assert.deepEqual(logs, before);
    assert.equal([...client.statsOverrides.get(guildId).values()][0].get(moderatorId), 500);
});

test('quota averages include inactive periods and zero-bans moderators', () => {
    const client = fixture({});
    const logs = [{
        action: 'blacklist', source: 'trello_blacklist', userId: 'player',
        blacklistType: 'Blacklist', moderatorId, timestamp: '2026-03-08T06:00:00Z'
    }];
    const now = new Date('2026-04-06T16:00:00Z');
    const result = quota.getQuotaStatistics(client, logs, moderatorId, now);
    assert.equal(result.daily, 1 / 30);
    assert.equal(result.weekly, 1 / 6);
    assert.equal(result.monthly, 1 / 2);
    assert.equal(result.lastMonth, 1);
    assert.deepEqual(quota.getQuotaStatistics(client, logs, otherId, now), {
        thisWeek: 0, lastWeek: 0, thisMonth: 0, lastMonth: 0, allMods: 0, allTime: 0, daily: 0, weekly: 0, monthly: 0
    });
});

test('all-time bans start at January 2027 Eastern and keep counting in later years', () => {
    const client = fixture({ [moderatorId]: 999 });
    const base = { moderatorId, action: 'ban', source: 'trello_blacklist', blacklistType: 'Blacklist' };
    const logs = [
        { ...base, userId: 'old', timestamp: '2027-01-01T04:59:59Z' },
        { ...base, userId: 'first', timestamp: '2027-01-01T05:00:00Z' },
        { ...base, userId: 'first', timestamp: '2027-01-02T05:00:00Z' },
        { ...base, userId: 'first', timestamp: '2027-02-01T05:00:00Z' },
        { ...base, userId: 'other', moderatorId: otherId, timestamp: '2027-01-01T05:00:00Z' },
        { ...base, userId: 'later', timestamp: '2028-01-01T05:00:00Z' }
    ];
    const description = now => quota.buildQuotaEmbed(client, guildId, { id: moderatorId }, logs, new Date(now)).toJSON().description;
    assert.match(description('2027-01-01T04:59:59Z'), /Bans All Time: \*\*0\*\* \(Starts Recording <t:1798779600:R>\)/);
    assert.match(description('2027-01-01T05:00:00Z'), /Bans All Time: \*\*1\*\*(?:\n|$)/);
    assert.doesNotMatch(description('2027-01-01T05:00:00Z'), /Bans All Time: \*\*1\*\* \(/);
    assert.equal(quota.getQuotaStatistics(client, logs, moderatorId, new Date('2027-02-02T05:00:00Z')).allTime, 2);
    assert.equal(quota.getQuotaStatistics(client, logs, moderatorId, new Date('2028-01-02T05:00:00Z')).allTime, 3);
});

test('weekly performance counts the Eastern Monday-to-Sunday week across months', () => {
    const client = fixture({});
    const base = { moderatorId, action: 'ban', source: 'trello_blacklist', blacklistType: 'Blacklist' };
    const logs = [
        { ...base, userId: 'sunday', timestamp: '2026-12-28T04:59:00Z' },
        { ...base, userId: 'monday', timestamp: '2026-12-28T05:00:00Z' },
        { ...base, userId: 'january', timestamp: '2027-01-01T05:00:00Z' }
    ];
    const result = quota.getQuotaStatistics(client, logs, moderatorId, new Date('2027-01-03T12:00:00Z'));
    assert.equal(result.thisWeek, 2);
    assert.equal(result.lastWeek, 1);
    assert.equal(result.weekly, 1.5);
    const nextWeek = quota.getQuotaStatistics(client, logs, moderatorId, new Date('2027-01-04T05:00:00Z'));
    assert.equal(nextWeek.thisWeek, 0);
    assert.equal(nextWeek.lastWeek, 2);
});

test('/performance renders recorded bans rather than manual overrides', async () => {
    const client = fixture({ [moderatorId]: 99 });
    client.logs.push({
        moderatorId, action: 'ban', source: 'trello_blacklist', userId: 'player',
        blacklistType: 'Blacklist', timestamp: new Date().toISOString()
    });
    let response;
    await quota.executeInteraction({
        client,
        interaction: { guild: { id: guildId }, user: { id: moderatorId }, reply: async payload => { response = payload; } }
    });
    const sections = response.components[0].toJSON().components;
    assert.match(sections[2].content, /Bans this month: \*\*1\*\*/);
    assert.doesNotMatch(sections[2].content, /Total bans all time/);
    assert.match(sections[2].content, /Bans all mods \(this month\): \*\*1\*\*/);
    assert.match(sections[5].content, /Average monthly bans: \*\*1\*\*/);
    assert.match(sections[7].content, /\*\*Weekly Average:\*\* `No previous-week comparison` — `0` -> `1`/);
    assert.match(sections[7].content, /\*\*Monthly Average:\*\* `No previous-month comparison` — `0` -> `1`/);
});

test('/performance adds thousands separators to counts, averages, and percentages', async () => {
    const client = fixture({});
    const now = new Date();
    const { year, month } = stats.getMonthRange(now);
    const base = { moderatorId, action: 'ban', source: 'trello_blacklist', blacklistType: 'Blacklist' };
    for (let index = 0; index < 2247; index++) {
        client.logs.push({ ...base, userId: `current${index}`, timestamp: now.toISOString() });
    }
    client.logs.push({ ...base, userId: 'previous', timestamp: new Date(Date.UTC(year, month - 1, 15, 12)).toISOString() });
    let response;
    await quota.executeInteraction({
        client,
        interaction: { guild: { id: guildId }, user: { id: moderatorId }, reply: async payload => { response = payload; } }
    });
    const sections = response.components[0].toJSON().components;
    assert.match(sections[2].content, /Bans this month: \*\*2,247\*\*/);
    assert.match(sections[2].content, /Bans all mods \(this month\): \*\*2,247\*\*/);
    assert.match(sections[5].content, /Average monthly bans: \*\*1,124\*\*/);
    assert.match(sections[7].content, /\*\*Monthly Bans:\*\* `Perfect Performance` \(\+224,600\.00%\) — `1` -> `2,247`/);
});

test('/adminperformance privately shows the selected moderator and their paginated bans', async () => {
    const client = fixture({});
    client.hardcodedAdmins = new Set([otherId]);
    const base = { moderatorId, source: 'trello_blacklist', action: 'ban', blacklistType: 'Blacklist', timestamp: new Date().toISOString() };
    for (let index = 0; index < 23; index++) {
        client.logs.push({ ...base, userId: String(1000 + index), userTag: `Player${index}` });
    }
    client.logs.push({ ...base, moderatorId: otherId, userId: '9000', userTag: 'AdminPlayer' });
    let panel;
    await adminPerformance.executeInteraction({
        client,
        interaction: {
            guild: { id: guildId }, user: { id: otherId },
            options: { getUser: (name, required) => {
                assert.equal(name, 'moderator');
                assert.equal(required, true);
                return { id: moderatorId };
            } },
            reply: async payload => { panel = payload; }
        }
    });
    assert.equal(adminPerformance.data.toJSON().name, 'adminperformance');
    assert.equal(panel.flags, MessageFlags.Ephemeral | MessageFlags.IsComponentsV2);
    const sections = panel.components[0].toJSON().components;
    assert.match(sections[0].content, new RegExp(`<@${moderatorId}>`));
    assert.match(sections[2].content, /Bans this month: \*\*23\*\*/);
    assert.match(sections[2].content, /Bans all mods \(this month\): \*\*24\*\*/);
    assert.doesNotMatch(JSON.stringify(sections), /Moderator Points/);
    const customId = sections[4].accessory.custom_id;
    assert.equal(customId, `quota_admin_bans:${otherId}:${moderatorId}`);
    let first;
    await quota.handleButton({ client, interaction: {
        customId, guildId, user: { id: otherId },
        deferReply: async payload => { assert.equal(payload.flags, MessageFlags.Ephemeral); },
        editReply: async payload => { first = payload; }
    } });
    assert.match(first.embeds[0].toJSON().footer.text, /Page 1\/2 · Logged bans: 23/);
    assert.doesNotMatch(first.embeds[0].toJSON().description, /AdminPlayer/);
    const nextId = first.components[0].toJSON().components[1].custom_id;
    let next;
    await quota.handleButton({ client, interaction: {
        customId: nextId, guildId, user: { id: otherId },
        deferUpdate: async () => {},
        editReply: async payload => { next = payload; }
    } });
    assert.match(next.embeds[0].toJSON().footer.text, /Page 2\/2 · Logged bans: 23/);
    assert.equal(next.embeds[0].toJSON().description.split('\n').length, 3);

    for (const [userId, id] of [[traineeId, customId], [traineeId, nextId]]) {
        let denied;
        await quota.handleButton({ client, interaction: {
            customId: id, guildId, user: { id: userId },
            reply: async payload => { denied = payload; }
        } });
        assert.match(denied.content, /unavailable/);
        assert.equal(denied.flags, MessageFlags.Ephemeral);
    }
    client.hardcodedAdmins.delete(otherId);
    let denied;
    await quota.handleButton({ client, interaction: {
        customId: nextId, guildId, user: { id: otherId },
        reply: async payload => { denied = payload; }
    } });
    assert.match(denied.content, /unavailable/);
});

test('prefix performance omits the Moderator Points section', async () => {
    const client = fixture({});
    let response;
    await quota.execute({ client, message: {
        guild: { id: guildId }, author: { id: moderatorId },
        reply: async payload => { response = payload; }
    } });
    assert.doesNotMatch(response.embeds[0].toJSON().description, /Moderator Points/);
});

test('/adminperformance rejects non-admins before accessing a moderator', async () => {
    const client = fixture({});
    client.hardcodedAdmins = new Set([otherId]);
    let response;
    await adminPerformance.executeInteraction({ client, interaction: {
        guild: { id: guildId }, user: { id: moderatorId },
        reply: async payload => { response = payload; }
    } });
    assert.match(response.content, /Only bot admins/);
    assert.equal(response.flags, MessageFlags.Ephemeral);
});

test('Recent Bans privately shows only the users logged Trello bans this Eastern month with pagination', async () => {
    const client = fixture({ [moderatorId]: 99 });
    const { start, end } = stats.getMonthRange();
    const base = {
        moderatorId, source: 'trello_blacklist', action: 'ban', blacklistType: 'TB Duels Blacklist'
    };
    for (let index = 0; index < 23; index++) {
        client.logs.push({ ...base, userId: String(1000 + index), userTag: `Player${index}`, timestamp: new Date(start + index * 1000).toISOString() });
    }
    client.logs.push(
        { ...base, userId: 'old', timestamp: new Date(start - 1).toISOString() },
        { ...base, userId: 'future', timestamp: new Date(end).toISOString() },
        { ...base, userId: 'other', moderatorId: otherId, timestamp: new Date(start).toISOString() },
        { ...base, userId: 'discord', source: 'discord', timestamp: new Date(start).toISOString() },
        { ...base, userId: 'unban', action: 'unban', timestamp: new Date(start).toISOString() }
    );
    let response;
    await quota.handleButton({ client, interaction: {
        customId: 'quota_recent_bans', guildId, user: { id: moderatorId },
        deferReply: async payload => { assert.equal(payload.flags, MessageFlags.Ephemeral); },
        editReply: async payload => { response = payload; }
    } });
    const first = response.embeds[0].toJSON();
    assert.match(first.title, /^Recent actions — /);
    assert.match(first.description, /`1022` · `@Player22`/);
    assert.doesNotMatch(first.description, /`1000`|TB Duels|by <@|other|discord|unban/);
    assert.equal(first.description.split('\n').length, 20);
    assert.match(first.footer.text, /Page 1\/2 · Logged bans: 23/);
    const row = response.components[0].toJSON();
    assert.equal(row.components[0].disabled, true);
    assert.equal(row.components[1].disabled, false);
    let next;
    await quota.handleButton({ client, interaction: {
        customId: row.components[1].custom_id, guildId, user: { id: moderatorId },
        deferUpdate: async () => {},
        editReply: async payload => { next = payload; }
    } });
    assert.match(next.embeds[0].toJSON().description, /`1000` · `@Player0`/);
    assert.equal(next.embeds[0].toJSON().description.split('\n').length, 3);
    assert.match(next.embeds[0].toJSON().footer.text, /Page 2\/2/);
    assert.equal(next.components[0].toJSON().components[1].disabled, true);
    let denied;
    await quota.handleButton({ client, interaction: {
        customId: row.components[1].custom_id, guildId, user: { id: otherId },
        reply: async payload => { denied = payload; }
    } });
    assert.match(denied.content, /unavailable/);
    assert.equal(denied.flags, MessageFlags.Ephemeral);
});

test('Recent Bans reports an empty month without inventing entries for quota overrides', async () => {
    const client = fixture({ [moderatorId]: 99 });
    let response;
    await quota.handleButton({ client, interaction: {
        customId: 'quota_recent_bans', guildId, user: { id: moderatorId },
        deferReply: async payload => { assert.equal(payload.flags, MessageFlags.Ephemeral); },
        editReply: async payload => { response = payload; }
    } });
    assert.equal(response.embeds[0].toJSON().description, 'No logged bans for this month.');
    assert.deepEqual(response.components, []);
});

test('monthly bans resolve missing usernames in one Roblox request and retain unavailable IDs', async t => {
    const client = fixture({});
    const { start } = stats.getMonthRange();
    const base = { moderatorId, source: 'trello_blacklist', action: 'ban', timestamp: new Date(start).toISOString() };
    client.logs.push(
        { ...base, userId: '1234', userTag: '1234' },
        { ...base, userId: '1234' },
        { ...base, userId: '5678' },
        { ...base, userId: '9012', userTag: 'LoggedName' }
    );
    const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.equal(url, 'https://users.roblox.com/v1/users');
        assert.deepEqual(JSON.parse(options.body), { userIds: [1234, 5678], excludeBannedUsers: false });
        return new Response(JSON.stringify({ data: [{ id: 1234, name: 'ResolvedName' }] }));
    });
    let response;
    await quota.handleButton({ client, interaction: {
        customId: 'quota_recent_bans', guildId, user: { id: moderatorId },
        deferReply: async () => {},
        editReply: async payload => { response = payload; }
    } });
    const text = response.embeds[0].toJSON().description;
    assert.equal(request.mock.callCount(), 1);
    assert.match(text, /`1234` · `@ResolvedName`/);
    assert.match(text, /`5678` · `Username unavailable`/);
    assert.match(text, /`9012` · `@LoggedName`/);
});

test('a failed username lookup keeps IDs and reports the failure', async t => {
    const client = fixture({});
    const { start } = stats.getMonthRange();
    client.logs.push({
        moderatorId, source: 'trello_blacklist', action: 'ban', userId: '1234',
        timestamp: new Date(start).toISOString()
    });
    t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
    const log = t.mock.method(console, 'error', () => {});
    let response;
    await quota.handleButton({ client, interaction: {
        customId: 'quota_recent_bans', guildId, user: { id: moderatorId },
        deferReply: async () => {},
        editReply: async payload => { response = payload; }
    } });
    const embed = response.embeds[0].toJSON();
    assert.match(embed.description, /`1234` · `Username unavailable`/);
    assert.match(embed.footer.text, /Username lookup failed/);
    assert.equal(log.mock.callCount(), 1);
});

test('stats and summary rank counts without percentages or status emojis and preserve progress', async () => {
    const client = fixture({ [moderatorId]: 6, [otherId]: 88, [traineeId]: 6 });
    const guild = { id: guildId, members: { fetch: async () => null } };
    const before = [...client.statsOverrides.get(guildId).values()][0];
    const savedCounts = [...before.entries()];

    const statsEmbed = (await stats.buildStatsEmbed(client, guild, client.logs)).toJSON();
    assert.ok(statsEmbed.description.indexOf(`<@${otherId}> — 88 bans`) < statsEmbed.description.indexOf(`<@${moderatorId}> — 6 bans`));
    const summary = buildSummaryEmbed(client, guild, false, [traineeId]).toJSON();
    assert.ok(summary.description.indexOf(`<@${otherId}>`) < summary.description.indexOf(`<@${moderatorId}>`));
    assert.match(summary.fields[0].value, new RegExp(`<@${traineeId}> \\| \\*\\*6\\*\\* Roblox Bans`));
    for (const text of [statsEmbed.description, summary.description, summary.fields[0].value]) {
        assert.doesNotMatch(text, /%|✅|⚠️|❌/);
    }
    assert.equal(stats.data.toJSON().options?.some(option => option.name === 'necessities') || false, false);
    assert.deepEqual([...before.entries()], savedCounts);
    assert.deepEqual(client.logs, []);
});
