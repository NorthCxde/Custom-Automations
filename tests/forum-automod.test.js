const test = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType } = require('discord.js');
const { FORUM_ID, findBlockedWord, handleForumPost } = require('../lib/forum-automod');
const manage = require('../commands/manage');

let nextId = 0;
function setup() {
    const calls = [];
    const rule = { type: 'forum_automod', enabled: true, trigger: 'Selling, Robux, USD' };
    const member = {
        id: 'owner', user: { tag: 'owner', bot: false }, bannable: true,
        permissions: { has: () => false }, roles: { cache: new Map() },
        ban: async () => calls.push('ban'), send: async () => calls.push('dm')
    };
    const guild = { id: 'guild', name: 'Server', members: { fetch: async () => member } };
    const thread = { id: String(++nextId), parentId: FORUM_ID, parent: { type: ChannelType.GuildForum }, ownerId: member.id, guild, name: 'Selling items' };
    const client = {
        getAutomodRules: () => [rule], hardcodedAdmins: new Set(), user: { id: 'bot', tag: 'bot' },
        addModLog: () => calls.push('log')
    };
    return { calls, rule, member, thread, client };
}

test('matches any configured whole word case-insensitively', () => {
    assert.equal(findBlockedWord('SELLING for Robux!', 'selling, usd'), 'selling');
    assert.equal(findBlockedWord('Reselling or robux123', 'selling, robux'), null);
    assert.equal(findBlockedWord('préSelling', 'selling'), null);
});

test('manage creates a disabled forum rule with the requested forum, words and log channel', async () => {
    const saved = [];
    const client = {
        getAutomodRules: () => saved,
        upsertAutomodRule: (guildId, rule) => saved.push(rule)
    };
    const interaction = {
        guild: { id: 'guild' }, user: { id: 'admin' },
        customId: 'manage_forum_automod_create',
        update: async payload => {
            for (const row of payload.components) row.toJSON();
            for (const embed of payload.embeds) embed.toJSON();
        },
        reply: async payload => {
            if (!payload.embeds) throw new Error(payload.content);
            for (const row of payload.components) row.toJSON();
            for (const embed of payload.embeds) embed.toJSON();
        },
        showModal: async modal => modal.toJSON()
    };
    await manage.handleButton({ client, interaction });
    const draft = [...client.automodDrafts.values()][0];
    assert.equal(draft.enabled, false);
    assert.equal(draft.trigger, 'Selling, Robux, USD');
    assert.deepEqual(draft.allowedChannelIds, [FORUM_ID]);
    assert.equal(draft.logChannelId, '1577552335507562586');
    interaction.customId = 'manage_automod_draft_field';
    await manage.handleButton({ client, interaction });
    interaction.customId = `manage_automod_modal:${draft.id}`;
    interaction.fields = { getTextInputValue: () => 'Selling, Robux, USD, Trading' };
    await manage.handleModalSubmit({ client, interaction });
    interaction.customId = 'manage_automod_draft_enabled';
    await manage.handleButton({ client, interaction });
    interaction.customId = 'manage_automod_draft_save';
    await manage.handleButton({ client, interaction });
    assert.equal(saved[0].enabled, true);
    assert.equal(saved[0].trigger, 'Selling, Robux, USD, Trading');
    assert.deepEqual(saved[0].actions, ['ban']);
    assert.equal(saved[0].logChannelId, '1577552335507562586');
});

test('only newly created matching forum posts lead to a single ban, log and DM', async () => {
    const { client, thread, calls } = setup();
    await handleForumPost(client, thread, false);
    await handleForumPost(client, { ...thread, parentId: 'other' }, true);
    await handleForumPost(client, { ...thread, parent: { type: ChannelType.GuildText } }, true);
    assert.deepEqual(calls, []);
    await Promise.all([handleForumPost(client, thread, true), handleForumPost(client, thread, true)]);
    await handleForumPost(client, thread, true);
    assert.deepEqual(calls, ['ban', 'log', 'dm']);
});

test('respects disabled rules, administrators and configured exemptions', async () => {
    const { client, thread, calls, rule, member } = setup();
    rule.enabled = false;
    await handleForumPost(client, thread, true);
    rule.enabled = true;
    member.permissions.has = () => true;
    await handleForumPost(client, thread, true);
    member.permissions.has = () => false;
    member.roles.cache.set('exempt', {});
    rule.ignoredRoleIds = ['exempt'];
    await handleForumPost(client, thread, true);
    assert.deepEqual(calls, []);
});

test('failed member fetch or ban never claims success; failed DM preserves the ban log', async () => {
    const originalError = console.error;
    console.error = () => {};
    try {
        const { client, thread, calls, member } = setup();
        thread.guild.members.fetch = async () => { throw new Error('fetch failed'); };
        await handleForumPost(client, thread, true);
        thread.guild.members.fetch = async () => member;
        member.ban = async () => { throw new Error('ban failed'); };
        await handleForumPost(client, thread, true);
        assert.deepEqual(calls, []);
        member.ban = async () => calls.push('ban');
        member.send = async () => { throw new Error('DM closed'); };
        await handleForumPost(client, thread, true);
        assert.deepEqual(calls, ['ban', 'log']);
    } finally {
        console.error = originalError;
    }
});

test('log embed includes the server username and only a matching Roblox ID', async () => {
    const originalFetch = global.fetch;
    try {
        for (const [result, expectedId] of [[[{ requestedUsername: 'PlayerName', id: 12345 }], '12345'], [[], null]]) {
            const { client, thread, member, rule } = setup();
            const messages = [];
            member.displayName = 'PlayerName';
            rule.logChannelId = 'logs';
            thread.guild.channels = { cache: new Map([['logs', {
                isTextBased: () => true,
                send: async payload => messages.push(payload)
            }]]) };
            global.fetch = async (url, options) => {
                assert.equal(url, 'https://users.roblox.com/v1/usernames/users');
                assert.deepEqual(JSON.parse(options.body).usernames, ['PlayerName']);
                return { ok: true, json: async () => ({ data: result }) };
            };
            await handleForumPost(client, thread, true);
            const fields = messages[0].embeds[0].toJSON().fields;
            assert.deepEqual(fields[0], { name: 'Server Username', value: 'PlayerName' });
            const idField = fields.find(field => field.name === 'Roblox User ID');
            assert.equal(idField?.value || null, expectedId);
        }
    } finally {
        global.fetch = originalFetch;
    }
});

test('Roblox lookup failures are visible in the log without undoing a ban', async () => {
    const originalFetch = global.fetch;
    const originalError = console.error;
    try {
        const { client, thread, member, rule, calls } = setup();
        const messages = [];
        member.displayName = 'PlayerName';
        rule.logChannelId = 'logs';
        thread.guild.channels = { cache: new Map([['logs', {
            isTextBased: () => true, send: async payload => messages.push(payload)
        }]]) };
        console.error = () => {};
        global.fetch = async () => ({ ok: false, status: 503 });
        await handleForumPost(client, thread, true);
        assert.deepEqual(calls, ['ban', 'log', 'dm']);
        assert.equal(messages[0].embeds[0].toJSON().fields[1].value, 'Lookup failed');
    } finally {
        global.fetch = originalFetch;
        console.error = originalError;
    }
});
