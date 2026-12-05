const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MessageFlags } = require('discord.js');
const { createWatchlist, markWatchlistedTicket } = require('../lib/watchlist');
const info = require('../commands/info');
const watchlistCommand = require('../commands/watchlist');

function store(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchlist-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return { file: path.join(dir, 'watchlist.json'), list: createWatchlist(path.join(dir, 'watchlist.json')) };
}

test('watchlist persists users, preserves original timestamps and removes them', t => {
    const { file, list } = store(t);
    const added = list.add('123', 'ExampleUser');
    assert.equal(list.add('123', 'ExampleUser').addedAt, added.addedAt);
    const restored = createWatchlist(file);
    assert.deepEqual(restored.get('123'), added);
    assert.equal(restored.remove('123'), true);
    assert.equal(createWatchlist(file).get('123'), null);
});

test('only custom and legacy watchlist detection appends a single ticket marker', async () => {
    const changes = [];
    const thread = {
        name: 'exploiter-report-123',
        setName: async name => { changes.push(name); thread.name = name; }
    };
    await markWatchlistedTicket(thread, null, true);
    await markWatchlistedTicket(thread, {}, false);
    await markWatchlistedTicket(thread, { kind: 'normal' }, true);
    assert.deepEqual(changes, []);
    assert.equal(thread.name, 'exploiter-report-123');
    await markWatchlistedTicket(thread, { kind: 'custom' }, true);
    await markWatchlistedTicket(thread, {}, true);
    assert.deepEqual(changes, ['exploiter-report-123 🚨']);
    thread.name = 'legacy-report';
    await markWatchlistedTicket(thread, {}, true);
    assert.equal(thread.name, 'legacy-report 🚨');
});

test('ticket marker surfaces rename failures and does not truncate long names', async () => {
    const thread = {
        name: 'x'.repeat(98),
        setName: async () => { throw new Error('Missing Manage Threads permission'); }
    };
    await assert.rejects(markWatchlistedTicket(thread, {}, true), /ticket name limit/);
    assert.equal(thread.name, 'x'.repeat(98));
    thread.name = 'report';
    await assert.rejects(markWatchlistedTicket(thread, {}, true), /Missing Manage Threads/);
});

test('admin info toggle updates the private embed and denies non-admins', async t => {
    const { list } = store(t);
    const user = { id: 123, name: 'ExampleUser', created: '2020-01-01T00:00:00Z' };
    const client = { hardcodedAdmins: new Set(['admin']), watchlist: list };
    const embed = info.buildInfoEmbed(user, null, 'No game history').toJSON();
    const buttons = info.buildInfoComponents('123', { watchlistAdmin: true, username: user.name });
    const updates = [];
    const replies = [];
    const interaction = {
        user: { id: 'moderator' }, customId: 'info_watchlist:add:123:ExampleUser',
        message: { flags: { has: flag => flag === MessageFlags.Ephemeral }, embeds: [embed],
            components: [{ components: [{ customId: 'info_blacklist_menu:123' }] }] },
        reply: async payload => replies.push(payload), update: async payload => updates.push(payload)
    };
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(list.get('123'), null);
    assert.match(replies[0].content, /Only bot admins/);
    assert.equal(buttons[0].toJSON().components[2].label, 'Add To Custom Watchlist');
    assert.equal(buttons[0].toJSON().components[3].label, 'Add To Watchlist');
    assert.equal(buttons[0].toJSON().components[3].custom_id, 'info_watchlist:add_normal:123:ExampleUser');
    assert.equal(info.buildInfoComponents('123')[0].toJSON().components.length, 2);
    interaction.user.id = 'admin';
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(updates[0].embeds[0].toJSON().fields.length, 0);
    assert.match(updates[0].embeds[0].toJSON().description, /• None\n\n\*\*🚨User Is On Watchlist\*\*\nAdded <t:\d+:F>/);
    assert.equal(updates[0].components[0].toJSON().components[2].label, 'Remove From Custom Watchlist');
    assert.equal(updates[0].components[0].toJSON().components[3].disabled, true);
    interaction.message.embeds = [updates[0].embeds[0]];
    interaction.customId = 'info_watchlist:remove:123:ExampleUser';
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(updates[1].embeds[0].toJSON().fields.length, 0);
    assert.doesNotMatch(updates[1].embeds[0].toJSON().description, /User Is On Watchlist/);
    assert.equal(list.get('123'), null);
    interaction.customId = 'info_watchlist:add_normal:123:ExampleUser';
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(list.get('123').kind, 'normal');
    assert.equal(list.get('123').note, 'User Was Reported Previously');
    const normalButtons = updates[2].components[0].toJSON().components;
    assert.equal(normalButtons[2].label, 'Add To Custom Watchlist');
    assert.equal(normalButtons[3].label, 'Remove From Watchlist');
    assert.equal(normalButtons[3].disabled, false);
    interaction.customId = normalButtons[3].custom_id;
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(list.get('123'), null);
});

test('automatic info includes higher-up instruction only for custom and legacy watchlist entries', () => {
    const user = { id: 123, name: 'ExampleUser', created: '2020-01-01T00:00:00Z' };
    const watchlistEntry = { addedAt: '2026-12-05T17:00:00.000Z' };
    const manual = info.buildInfoEmbed(user, null, 'No game history', [], { watchlistEntry }).toJSON();
    const automatic = info.buildInfoEmbed(user, null, 'No game history', [], { watchlistEntry, automatic: true }).toJSON();
    assert.match(manual.description, /<t:1796490000:F>/);
    assert.doesNotMatch(manual.description, /higher up/);
    assert.match(automatic.description, /\n• Let a higher up handle this ticket/);
    for (const kind of ['normal', 'custom']) {
        const embed = info.buildInfoEmbed(user, null, 'No game history', [], {
            watchlistEntry: { ...watchlistEntry, kind, note: 'Context note' }, automatic: true
        }).toJSON();
        assert.match(embed.description, /\*\*🚨User Is On Watchlist\*\*\nAdded <t:1796490000:F>\nContext note/);
        assert.equal(embed.description.includes('Let a higher up handle this ticket'), kind === 'custom');
    }
});

test('legacy entries remain custom and custom additions override normal entries without losing context', t => {
    const { file, list } = store(t);
    const normal = list.add('123', 'ExampleUser', {
        kind: 'normal', threadUrl: 'https://discord.com/channels/111/222'
    });
    assert.equal(normal.note, 'User Was Reported Previously\nhttps://discord.com/channels/111/222');
    assert.equal(createWatchlist(file).get('123').kind, 'normal');
    const custom = list.add('123', 'ExampleUser');
    assert.deepEqual(custom, { ...normal, kind: 'custom' });
    list.setNote('123', 'Admin context');
    list.add('123', 'ExampleUser', { kind: 'normal' });
    assert.equal(createWatchlist(file).get('123').note, 'Admin context');
    assert.equal(list.get('123').kind, 'custom');

    fs.writeFileSync(file, JSON.stringify({ 456: {
        username: 'LegacyUser', addedAt: normal.addedAt, note: 'Original admin note'
    } }));
    const restored = createWatchlist(file);
    assert.equal(restored.get('456').kind, 'custom');
    restored.add('456', 'LegacyUser', { kind: 'normal' });
    assert.equal(restored.get('456').note, 'Original admin note');
    assert.equal(restored.get('456').kind, 'custom');
});

test('moderator toggles add default notes and thread links, and deny stale actions on custom entries', async t => {
    const { list } = store(t);
    let allowed = true;
    const client = {
        hardcodedAdmins: new Set(['admin']), watchlist: list,
        getAllowedRoleIds: () => new Set(['mod-role']),
        isMemberAllowed: () => allowed
    };
    const updates = [];
    const replies = [];
    const interaction = {
        user: { id: 'mod' }, guildId: '111', member: {},
        channel: { isThread: () => true, url: 'https://discord.com/channels/111/222' },
        customId: 'info_watchlist:add_normal:123:ExampleUser',
        message: {
            flags: { has: flag => flag === MessageFlags.Ephemeral },
            embeds: [info.buildInfoEmbed({ id: 123, name: 'ExampleUser', created: '2020-01-01T00:00:00Z' }, null, 'No game history')],
            components: [{ components: [{ customId: 'info_blacklist_menu:123' }] }]
        },
        reply: async payload => replies.push(payload),
        update: async payload => updates.push(payload)
    };
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(list.get('123').kind, 'normal');
    assert.equal(list.get('123').note, 'User Was Reported Previously\nhttps://discord.com/channels/111/222');
    assert.match(updates[0].embeds[0].toJSON().description,
        /Added <t:\d+:F>\nUser Was Reported Previously\nhttps:\/\/discord.com\/channels\/111\/222$/);
    assert.equal(updates[0].components[0].toJSON().components[2].label, 'Remove From Watchlist');

    interaction.customId = 'info_watchlist:remove_normal:123:ExampleUser';
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(list.get('123'), null);
    interaction.channel.isThread = () => false;
    interaction.customId = 'info_watchlist:add_normal:123:ExampleUser';
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(list.get('123').note, 'User Was Reported Previously');

    interaction.user.id = 'admin';
    interaction.customId = 'info_watchlist:add_custom:123:ExampleUser';
    const addedAt = list.get('123').addedAt;
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(list.get('123').kind, 'custom');
    assert.equal(list.get('123').addedAt, addedAt);
    assert.equal(updates.at(-1).components[0].toJSON().components[2].label, 'Remove From Custom Watchlist');
    list.setNote('123', 'Protected context');
    interaction.user.id = 'mod';
    for (const action of ['add_normal', 'remove_normal', 'remove_custom', 'remove']) {
        interaction.customId = `info_watchlist:${action}:123:ExampleUser`;
        await info.handleWatchlistButton({ client, interaction });
        assert.equal(list.get('123').kind, 'custom');
        assert.equal(list.get('123').note, 'Protected context');
        assert.match(replies.at(-1).content, /custom/i);
    }
    const buttons = info.buildInfoComponents('123', {
        watchlistModerator: true, watchlistEntry: list.get('123'), username: 'ExampleUser'
    })[0].toJSON().components;
    assert.equal(buttons[2].disabled, true);
    allowed = false;
    interaction.customId = 'info_watchlist:add_normal:456:OtherUser';
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(list.get('456'), null);
    assert.match(replies.at(-1).content, /permitted moderators/);
});

test('watchlist controls require configured moderator permissions and remain absent on public automatic info', () => {
    const client = {
        hardcodedAdmins: new Set(['admin']),
        getAllowedRoleIds: () => null,
        isMemberAllowed: () => true
    };
    const interaction = { user: { id: 'mod' }, guildId: '111', member: {} };
    assert.deepEqual(info.getWatchlistPermissions(client, interaction), {
        watchlistAdmin: false, watchlistModerator: false
    });
    client.getAllowedRoleIds = () => new Set(['mod-role']);
    assert.equal(info.getWatchlistPermissions(client, interaction).watchlistModerator, true);
    delete interaction.guildId;
    assert.equal(info.getWatchlistPermissions(client, interaction).watchlistModerator, false);
    interaction.user.id = 'admin';
    assert.equal(info.getWatchlistPermissions(client, interaction).watchlistAdmin, true);
    const automatic = info.getWatchlistPermissions(client, null);
    assert.equal(info.buildInfoComponents('123', automatic)[0].toJSON().components.length, 2);
});

test('watchlist command paginates and permits only admins to remove users', async t => {
    const { list } = store(t);
    for (let i = 0; i < 11; i++) list.add(String(100 + i), `User_${i}`);
    const client = { hardcodedAdmins: new Set(['admin']), watchlist: list };
    const first = watchlistCommand.buildPayload(client);
    assert.equal(first.components[0].toJSON().components[0].options.length, 10);
    const updates = [];
    const replies = [];
    const interaction = {
        user: { id: 'mod' }, customId: 'watchlist_remove:0', values: ['100'],
        reply: async payload => replies.push(payload), update: async payload => updates.push(payload)
    };
    await watchlistCommand.handleInteraction({ client, interaction });
    assert.equal(list.list().length, 11);
    assert.match(replies[0].content, /Only bot admins/);
    interaction.user.id = 'admin';
    await watchlistCommand.handleInteraction({ client, interaction });
    assert.equal(list.list().length, 10);
    assert.match(updates[0].content, /Removed 100/);
});

test('notes persist without changing the added date and appear beneath it in info', t => {
    const { list, file } = store(t);
    const added = list.add('123', 'ExampleUser');
    list.setNote('123', '  Review their previous reports  ');
    const restored = createWatchlist(file);
    assert.equal(restored.get('123').addedAt, added.addedAt);
    assert.equal(restored.get('123').note, 'Review their previous reports');
    const user = { id: 123, name: 'ExampleUser', created: '2020-01-01T00:00:00Z' };
    const embed = info.buildInfoEmbed(user, null, 'No game history', [], {
        watchlistEntry: restored.get('123'), automatic: true
    }).toJSON();
    assert.match(embed.description, /Added <t:\d+:F>\nReview their previous reports\n• Let a higher up handle this ticket$/);
    restored.setNote('123', '');
    assert.equal(createWatchlist(file).get('123').note, '');
});

test('note editor pre-fills existing notes and restricts changes to admins', async t => {
    const { list } = store(t);
    list.add('123', 'ExampleUser');
    list.setNote('123', 'Existing context');
    const client = { watchlist: list, hardcodedAdmins: new Set(['admin']) };
    const replies = [];
    let modal;
    const interaction = {
        user: { id: 'admin' }, values: ['123'], customId: 'watchlist_note:0',
        showModal: async value => { modal = value.toJSON(); },
        reply: async value => replies.push(value)
    };
    await watchlistCommand.handleInteraction({ client, interaction });
    assert.equal(modal.components[0].components[0].value, 'Existing context');
    interaction.customId = modal.custom_id;
    interaction.fields = { getTextInputValue: () => 'Updated context' };
    interaction.user.id = 'mod';
    await watchlistCommand.handleModalSubmit({ client, interaction });
    assert.equal(list.get('123').note, 'Existing context');
    assert.match(replies.at(-1).content, /Only bot admins/);
    interaction.user.id = 'admin';
    await watchlistCommand.handleModalSubmit({ client, interaction });
    assert.equal(list.get('123').note, 'Updated context');
    list.remove('123');
    await watchlistCommand.handleModalSubmit({ client, interaction });
    assert.equal(list.get('123'), null);
    assert.match(replies.at(-1).content, /no longer on the watchlist/);
});
