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
    return response.components[0].toJSON().components[1].components[0].content;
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
        'Your share: **6.0%** (quota: 6%)',
        '',
        '✅ Above quota (6.0%)'
    ].join('\n'));
    assert.equal(section.accessory.custom_id, 'quota_quests');
    assert.equal(section.accessory.label, 'Quests');
    let buttonResponse;
    assert.equal(await quota.handleButton({ interaction: {
        customId: 'quota_quests',
        reply: async payload => { buttonResponse = payload; }
    } }), true);
    assert.deepEqual(buttonResponse, { content: 'Coming Soon', flags: MessageFlags.Ephemeral });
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
