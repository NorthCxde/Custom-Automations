const test = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType, EmbedBuilder } = require('discord.js');
const { FORUM_ID, TBD_FORUM_ID, RESTRICTION_ROLE_ID, REVOKE_PREFIX, findBlockedWord, handleForumPost, handleForumRevoke } = require('../lib/forum-automod');
const manage = require('../commands/manage');

let nextId = 0;
function setup() {
    const calls = [];
    const rule = { type: 'forum_automod', enabled: true, trigger: 'Selling, Robux, USD' };
    const member = {
        id: '123456789012345678', user: { tag: 'owner', bot: false },
        permissions: { has: () => false }, roles: {
            cache: new Map(),
            add: async id => { assert.equal(id, RESTRICTION_ROLE_ID); calls.push('role'); },
            remove: async id => { assert.equal(id, RESTRICTION_ROLE_ID); calls.push('remove'); }
        },
        send: async () => calls.push('dm')
    };
    const guild = { id: 'guild', name: 'Server', members: { fetch: async () => member } };
    const thread = { id: String(++nextId), parentId: FORUM_ID, parent: { type: ChannelType.GuildForum }, ownerId: member.id, guild, name: 'Selling items', delete: async () => calls.push('delete') };
    const client = {
        getAutomodRules: () => [rule], hardcodedAdmins: new Set(), user: { id: 'bot', tag: 'bot' },
        addModLog: (guildId, entry) => { assert.notEqual(entry.action, 'Ban'); calls.push('log'); },
        isManuallyAddedModerator: () => true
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
    assert.deepEqual(draft.allowedChannelIds, [FORUM_ID, TBD_FORUM_ID]);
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
    assert.deepEqual(saved[0].actions, ['delete']);
    assert.equal(saved[0].logChannelId, '1577552335507562586');
});

test('editing an existing enabled ban rule presents and saves the new action', async () => {
    const saved = [{
        id: 'existing', type: 'forum_automod', name: 'Forum Automod',
        enabled: true, trigger: 'Selling, Robux, USD', actions: ['ban']
    }];
    const client = {
        getAutomodRules: () => saved,
        upsertAutomodRule: (guildId, rule) => { saved[0] = rule; }
    };
    const interaction = {
        guild: { id: 'guild' }, user: { id: 'admin' },
        customId: 'manage_automod_edit:existing',
        update: async () => {},
        reply: async payload => { throw new Error(payload.content); }
    };
    await manage.handleButton({ client, interaction });
    const draft = [...client.automodDrafts.values()][0];
    assert.equal(draft.enabled, true);
    assert.deepEqual(draft.actions, ['delete']);
    interaction.customId = 'manage_automod_draft_save';
    await manage.handleButton({ client, interaction });
    assert.equal(saved[0].enabled, true);
    assert.deepEqual(saved[0].actions, ['delete']);
});

test('automod pages expose every rule without modifying the rule store', async () => {
    for (const count of [0, 1, 10, 11, 25, 26, 31]) {
        const rules = Array.from({ length: count }, (_, index) => ({
            id: `rule-${index}`, name: `Rule ${index}`, type: 'keyword',
            trigger: `word-${index}`, enabled: index % 2 === 0, actions: ['delete']
        }));
        const original = structuredClone(rules);
        const client = {
            getAutomodRules: () => rules,
            upsertAutomodRule: () => { throw new Error('Navigation must not save rules'); },
            deleteAutomodRule: () => { throw new Error('Navigation must not delete rules'); }
        };
        let payload;
        const interaction = {
            guild: { id: 'guild' }, user: { id: 'admin' },
            customId: 'manage_panel_select', values: ['automod'],
            update: async value => { payload = value; },
            reply: async value => { throw new Error(value.content); }
        };
        await manage.handleStringSelect({ client, interaction });
        const seen = [];
        const pages = Math.max(1, Math.ceil(count / 10));
        for (let page = 0; page < pages; page++) {
            const rows = payload.components.map(row => row.toJSON());
            payload.embeds.forEach(embed => embed.toJSON());
            assert.ok(rows.length <= 5);
            if (count) {
                assert.equal(payload.embeds[0].toJSON().fields[0].name, `Rules (Page ${page + 1}/${pages})`);
                seen.push(...rows[1].components[0].options.map(option => option.value));
            }
            if (pages > 1) {
                const buttons = rows[3].components;
                assert.equal(buttons[0].disabled, page === 0);
                assert.equal(buttons[1].disabled, page === pages - 1);
                if (page < pages - 1) {
                    interaction.customId = buttons[1].custom_id;
                    await manage.handleButton({ client, interaction });
                }
            }
        }
        if (pages > 1) {
            interaction.customId = payload.components[3].toJSON().components[0].custom_id;
            await manage.handleButton({ client, interaction });
            assert.equal(payload.embeds[0].toJSON().fields[0].name, `Rules (Page ${pages - 1}/${pages})`);
        }
        assert.deepEqual(seen, rules.map(rule => rule.id));
        assert.deepEqual(rules, original);
    }
});

test('later-page selection edits the correct rule and stale pages clamp after removal', async () => {
    const rules = Array.from({ length: 26 }, (_, index) => ({
        id: `rule-${index}`, name: `Rule ${index}`, type: 'keyword',
        trigger: `word-${index}`, enabled: true, actions: ['delete']
    }));
    let saves = 0;
    let payload;
    const client = {
        getAutomodRules: () => rules,
        upsertAutomodRule: (guildId, rule) => {
            saves++;
            rules[rules.findIndex(item => item.id === rule.id)] = rule;
        }
    };
    const interaction = {
        guild: { id: 'guild' }, user: { id: 'admin' },
        customId: 'manage_automod_page:2',
        update: async value => { payload = value; },
        reply: async value => { throw new Error(value.content); }
    };
    await manage.handleButton({ client, interaction });
    interaction.customId = 'manage_automod_rule_select';
    interaction.values = ['rule-25'];
    await manage.handleStringSelect({ client, interaction });
    let rows = payload.components.map(row => row.toJSON());
    assert.equal(payload.embeds[0].toJSON().fields[0].name, 'Rules (Page 3/3)');
    assert.equal(rows[1].components[0].options.find(option => option.value === 'rule-25').default, true);
    assert.equal(rows[2].components[2].custom_id, 'manage_automod_edit:rule-25');
    assert.equal(rows[2].components[3].custom_id, 'manage_automod_delete:rule-25');
    assert.equal(saves, 0);

    interaction.customId = rows[2].components[2].custom_id;
    await manage.handleButton({ client, interaction });
    const draft = [...client.automodDrafts.values()][0];
    assert.equal(draft.id, 'rule-25');
    draft.trigger = 'changed';
    interaction.customId = 'manage_automod_draft_save';
    await manage.handleButton({ client, interaction });
    assert.equal(saves, 1);
    assert.equal(rules[25].trigger, 'changed');
    assert.equal(rules[24].trigger, 'word-24');
    assert.equal(payload.embeds[0].toJSON().fields[0].name, 'Rules (Page 3/3)');

    rules.splice(10);
    interaction.customId = 'manage_automod_page:2';
    await manage.handleButton({ client, interaction });
    rows = payload.components.map(row => row.toJSON());
    assert.equal(payload.embeds[0].toJSON().fields[0].name, 'Rules (Page 1/1)');
    assert.equal(rows[1].components[0].options.length, 10);
    rules.splice(0);
    await manage.handleButton({ client, interaction });
    assert.equal(payload.embeds[0].toJSON().fields[0].name, 'No Rules Yet');
    assert.equal(saves, 1);
});

test('only newly created matching forum posts lead to a role, deletion, log and DM', async () => {
    const { client, thread, calls } = setup();
    await handleForumPost(client, thread, false);
    await handleForumPost(client, { ...thread, parentId: 'other' }, true);
    await handleForumPost(client, { ...thread, parent: { type: ChannelType.GuildText } }, true);
    assert.deepEqual(calls, []);
    await Promise.all([handleForumPost(client, thread, true), handleForumPost(client, thread, true)]);
    await handleForumPost(client, thread, true);
    assert.deepEqual(calls, ['role', 'delete', 'log', 'dm']);
});

test('existing default rule also protects the second forum without changing saved settings', async () => {
    const { client, thread, calls, rule } = setup();
    rule.allowedChannelIds = [FORUM_ID];
    thread.parentId = TBD_FORUM_ID;
    await handleForumPost(client, thread, true);
    assert.deepEqual(calls, ['role', 'delete', 'log', 'dm']);
    assert.deepEqual(rule.allowedChannelIds, [FORUM_ID]);
});

test('forum channel filters apply to the actual forum, including the new forum', async () => {
    for (const [parentId, allowed, ignored, expected] of [
        [TBD_FORUM_ID, [], [TBD_FORUM_ID], false],
        [FORUM_ID, [], [TBD_FORUM_ID], true],
        [TBD_FORUM_ID, [TBD_FORUM_ID], [], true],
        [FORUM_ID, [TBD_FORUM_ID], [], false],
        [TBD_FORUM_ID, ['other'], [], false]
    ]) {
        const { client, thread, calls, rule } = setup();
        thread.parentId = parentId;
        rule.allowedChannelIds = allowed;
        rule.ignoredChannelIds = ignored;
        await handleForumPost(client, thread, true);
        assert.equal(calls.includes('delete'), expected);
    }
});

test('forum logs identify the forum and ping only the alert role', async () => {
    const originalFetch = global.fetch;
    try {
        global.fetch = async () => ({ ok: true, json: async () => ({ data: [] }) });
        for (const [parentId, label] of [[FORUM_ID, 'CM Trading Forum'], [TBD_FORUM_ID, 'TBD Trading Forum']]) {
            const { client, thread, member, rule } = setup();
            const messages = [];
            thread.parentId = parentId;
            member.displayName = 'PlayerName';
            rule.logChannelId = 'logs';
            thread.guild.channels = { cache: new Map([['logs', {
                isTextBased: () => true, send: async payload => messages.push(payload)
            }]]) };
            await handleForumPost(client, thread, true);
            assert.equal(messages[0].embeds[0].toJSON().fields.find(field => field.name === 'Forum').value, label);
            assert.equal(messages[0].content, '<@&1586255921212956764>');
            assert.deepEqual(messages[0].allowedMentions, { parse: [], roles: ['1586255921212956764'] });
        }
    } finally {
        global.fetch = originalFetch;
    }
});

test('concurrent distinct matching posts by the same author are both deleted', async () => {
    const { client, thread, calls } = setup();
    const second = { ...thread, id: String(++nextId) };
    await Promise.all([handleForumPost(client, thread, true), handleForumPost(client, second, true)]);
    assert.equal(calls.filter(call => call === 'delete').length, 2);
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

test('failed role assignment still deletes the post and logs only what succeeded', async () => {
    const originalError = console.error;
    console.error = () => {};
    try {
        const { client, thread, calls, member } = setup();
        thread.guild.members.fetch = async () => { throw new Error('fetch failed'); };
        await handleForumPost(client, thread, true);
        thread.guild.members.fetch = async () => member;
        member.roles.add = async () => { throw new Error('role failed'); };
        await handleForumPost(client, thread, true);
        assert.deepEqual(calls, ['delete', 'log']);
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
            assert.deepEqual(fields[0], { name: 'Server Username', value: '`PlayerName`' });
            const idField = fields.find(field => field.name === 'Roblox User ID');
            assert.equal(idField?.value || null, expectedId ? `\`${expectedId}\`` : null);
            assert.equal(fields.find(field => field.name === 'Post Title').value, '`Selling items`');
            assert.equal(fields.find(field => field.name === 'Matched Word').value, '`selling`');
            const button = messages[0].components[0].toJSON().components[0];
            assert.equal(button.custom_id, `${REVOKE_PREFIX}${member.id}`);
            assert.equal(button.label, 'Revoke Action');
            assert.equal(button.style, 4);
        }
    } finally {
        global.fetch = originalFetch;
    }
});

test('Roblox lookup failures are visible in the log without undoing the action', async () => {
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
        assert.deepEqual(calls, ['role', 'delete', 'log', 'dm']);
        assert.equal(messages[0].embeds[0].toJSON().fields[1].value, 'Lookup failed');
    } finally {
        global.fetch = originalFetch;
        console.error = originalError;
    }
});

test('partial failures are reported accurately in the action log', async () => {
    const originalFetch = global.fetch;
    const originalError = console.error;
    try {
        for (const failed of ['role', 'delete']) {
            const { client, thread, member, rule } = setup();
            const messages = [];
            member.displayName = 'PlayerName';
            rule.logChannelId = 'logs';
            thread.guild.channels = { cache: new Map([['logs', {
                isTextBased: () => true, send: async payload => messages.push(payload)
            }]]) };
            if (failed === 'role') member.roles.add = async () => { throw new Error('role failed'); };
            else thread.delete = async () => { throw new Error('delete failed'); };
            global.fetch = async () => ({ ok: true, json: async () => ({ data: [] }) });
            console.error = () => {};
            await handleForumPost(client, thread, true);
            const fields = messages[0].embeds[0].toJSON().fields;
            assert.equal(fields.find(field => field.name === 'Post Deletion').value, failed === 'delete' ? 'Failed - check bot logs' : 'Deleted');
            assert.equal(fields.find(field => field.name === 'Posting Restriction').value, failed === 'role' ? 'Failed - check bot logs' : 'Active');
            assert.equal(messages[0].components.length, failed === 'role' ? 0 : 1);
        }
    } finally {
        global.fetch = originalFetch;
        console.error = originalError;
    }
});

test('only authorized moderators can revoke the role and update the log', async () => {
    const { client, thread, member, calls } = setup();
    member.roles.cache.set(RESTRICTION_ROLE_ID, {});
    const edits = [];
    const replies = [];
    const interaction = {
        guild: thread.guild, user: { id: 'moderator', tag: 'mod' },
        customId: `${REVOKE_PREFIX}${member.id}`, deferred: false,
        message: {
            embeds: [new EmbedBuilder().setTitle('Forum Automod Action').addFields({ name: 'Posting Restriction', value: 'Active' })],
            edit: async payload => edits.push(payload)
        },
        reply: async payload => replies.push(payload.content),
        deferReply: async () => { interaction.deferred = true; },
        editReply: async payload => replies.push(payload.content)
    };
    client.isManuallyAddedModerator = () => false;
    await handleForumRevoke(client, interaction);
    assert.deepEqual(calls, []);
    assert.match(replies.pop(), /Only manually added moderators/);
    client.isManuallyAddedModerator = () => true;
    await handleForumRevoke(client, interaction);
    assert.deepEqual(calls, ['remove']);
    assert.equal(replies.pop(), 'Posting restriction revoked.');
    assert.match(edits[0].embeds[0].toJSON().fields[0].value, /Revoked by/);
    assert.equal(edits[0].components[0].toJSON().components[0].disabled, true);
});

test('failed revocation does not claim success or disable the button', async () => {
    const { client, thread, member } = setup();
    member.roles.cache.set(RESTRICTION_ROLE_ID, {});
    member.roles.remove = async () => { throw new Error('missing permissions'); };
    const replies = [];
    const interaction = {
        guild: thread.guild, user: { id: 'moderator', tag: 'mod' },
        customId: `${REVOKE_PREFIX}${member.id}`, deferred: false,
        message: { edit: async () => { throw new Error('must not edit'); } },
        deferReply: async () => { interaction.deferred = true; },
        editReply: async payload => replies.push(payload.content)
    };
    const originalError = console.error;
    console.error = () => {};
    try {
        await handleForumRevoke(client, interaction);
        assert.match(replies[0], /Could not revoke/);
    } finally {
        console.error = originalError;
    }
});
