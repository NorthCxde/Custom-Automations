const test = require('node:test');
const assert = require('node:assert/strict');
const stats = require('../commands/stats');
const quota = require('../commands/quota');
const { buildSummaryEmbed } = require('../commands/summary');
const { ComponentType, MessageFlags } = require('discord.js');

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

async function quotaDescription(client, id = moderatorId) {
    let response;
    await quota.executeInteraction({
        client,
        interaction: {
            guild: { id: guildId }, user: { id },
            reply: async payload => { response = payload; }
        }
    });
    const components = response.components[0].toJSON().components;
    return `${components[1].components[0].content}\n\n${components[2].components[0].content}`;
}

test('/quota displays its existing statistics in a private component with a Quests button', async () => {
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
    const container = response.components[0].toJSON();
    assert.equal(container.type, ComponentType.Container);
    assert.match(container.components[0].content, /^## Your quota standing — /);
    const section = container.components[1];
    assert.equal(section.type, ComponentType.Section);
    assert.equal(section.components[0].content, [
        'Bans this month: **6**',
        'Total bans (all mods): **100**',
        'Your share: **6.0%** (quota: 6%)'
    ].join('\n'));
    assert.equal(container.components[2].components[0].content, '✅ Above quota (6.0%)');
    assert.equal(section.accessory.custom_id, 'quota_quests');
    assert.equal(section.accessory.label, 'Quests');
    assert.equal(container.components[2].accessory.custom_id, 'quota_recent_bans');
    const monthName = new Date().toLocaleDateString('en-US', { month: 'long', timeZone: 'America/New_York' });
    assert.equal(container.components[2].accessory.label, `${monthName} Bans`);
    let buttonResponse;
    assert.equal(await quota.handleButton({ interaction: {
        customId: 'quota_quests',
        reply: async payload => { buttonResponse = payload; }
    } }), true);
    assert.deepEqual(buttonResponse, { content: 'Coming Soon', flags: MessageFlags.Ephemeral });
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

test('six percent passes consistently across stats, quota and summary without changing saved progress', async () => {
    const client = fixture({ [moderatorId]: 6, [otherId]: 88, [traineeId]: 6 });
    const guild = { id: guildId, members: { fetch: async () => null } };
    const before = [...client.statsOverrides.get(guildId).values()][0];
    const savedCounts = [...before.entries()];

    assert.equal(stats.QUOTA_PERCENT, 6);
    const statsEmbed = (await stats.buildStatsEmbed(client, guild, client.logs)).toJSON();
    assert.match(statsEmbed.description, new RegExp(`✅ <@${moderatorId}> — 6 bans \\(6\\.0%\\)`));
    const description = await quotaDescription(client);
    assert.match(description, /quota: 6%/);
    assert.match(description, /✅ Above quota \(6\.0%\)/);
    const summary = buildSummaryEmbed(client, guild, false, [traineeId]).toJSON();
    assert.match(summary.description, new RegExp(`<@${moderatorId}> ✅`));
    assert.match(summary.fields[0].value, new RegExp(`<@${traineeId}> ✅`));
    assert.deepEqual([...before.entries()], savedCounts);
    assert.deepEqual(client.logs, []);
});

test('quota reports required additional bans including growth in the total', async () => {
    for (const [own, other, expected] of [[5, 95, 2], [0, 0, 1], [6, 94, 0]]) {
        const client = fixture({ [moderatorId]: own, [otherId]: other });
        const description = await quotaDescription(client);
        if (expected) {
            assert.match(description, new RegExp(`need ${expected} more ban\\(s\\) to reach 6%`));
        } else {
            assert.match(description, /✅ Above quota/);
        }
    }
});

test('below six percent remains below quota in stats and summary', async () => {
    const client = fixture({ [moderatorId]: 5, [otherId]: 95 });
    const guild = { id: guildId, members: { fetch: async () => null } };
    assert.match((await stats.buildStatsEmbed(client, guild, client.logs)).toJSON().description,
        new RegExp(`⚠️ <@${moderatorId}>`));
    assert.match(buildSummaryEmbed(client, guild).toJSON().description,
        new RegExp(`<@${moderatorId}> ⚠️`));
    assert.match(await quotaDescription(client), /⚠️ Below quota \(5\.0%\)/);
});

test('stats and summary use red below 3%, warning from 3% and green at 6%', async () => {
    const guild = { id: guildId, members: { fetch: async () => null } };
    for (const [own, expected] of [[29, '❌'], [30, '⚠️'], [39, '⚠️'], [60, '✅']]) {
        const client = fixture({ [moderatorId]: own, [otherId]: 1000 - own });
        const statsEmbed = (await stats.buildStatsEmbed(client, guild, client.logs)).toJSON();
        assert.ok(statsEmbed.description.includes(`${expected} <@${moderatorId}>`));
        const summary = buildSummaryEmbed(client, guild).toJSON();
        assert.ok(summary.description.includes(`<@${moderatorId}> ${expected}`));
        const traineeSummary = buildSummaryEmbed(client, guild, false, [moderatorId]).toJSON();
        assert.ok(traineeSummary.fields[0].value.includes(`<@${moderatorId}> ${expected}`));
    }
});

test('stats necessities is opt-in and uses the same additional-ban calculation as quota', async () => {
    const client = fixture({ [moderatorId]: 5, [otherId]: 95, [traineeId]: 0 });
    const guild = { id: guildId, members: { fetch: async () => null } };
    const overrides = [...client.statsOverrides.get(guildId).values()][0];
    const before = [...overrides.entries()];
    const option = stats.data.toJSON().options.find(entry => entry.name === 'necessities');
    assert.equal(option.required, false);

    for (const [value, enabled] of [[null, false], [false, false], [true, true]]) {
        let response;
        await stats.executeInteraction({
            client,
            interaction: {
                guild,
                options: { getBoolean: name => { assert.equal(name, 'necessities'); return value; } },
                reply: async payload => { response = payload; }
            }
        });
        const description = response.embeds[0].toJSON().description;
        const line = description.split('\n').find(entry => entry.includes(`<@${moderatorId}>`));
        const aboveLine = description.split('\n').find(entry => entry.includes(`<@${otherId}>`));
        const zeroLine = description.split('\n').find(entry => entry.includes(`<@${traineeId}>`));
        assert.equal(line.includes(' - **Needs 2**'), enabled);
        assert.equal(zeroLine.includes(' - **Needs 7**'), enabled);
        assert.doesNotMatch(aboveLine, /Needs/);
    }
    assert.match(await quotaDescription(client), /need 2 more ban/);
    assert.deepEqual([...overrides.entries()], before);
    assert.deepEqual(client.logs, []);
});

test('stats necessities handles no bans and leaves the default display unchanged', async () => {
    const client = fixture({ [moderatorId]: 0 });
    const guild = { id: guildId, members: { fetch: async () => null } };
    const defaultDescription = (await stats.buildStatsEmbed(client, guild, client.logs)).toJSON().description;
    const enabledDescription = (await stats.buildStatsEmbed(client, guild, client.logs, true)).toJSON().description;
    assert.doesNotMatch(defaultDescription, /Needs/);
    assert.match(enabledDescription, /0 bans \(0\.0%\) - \*\*Needs 1\*\*/);
    assert.match(await quotaDescription(client), /need 1 more ban/);
});
