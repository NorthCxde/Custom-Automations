const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MessageFlags } = require('discord.js');
const { createWatchlist } = require('../lib/watchlist');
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
    assert.equal(buttons[0].toJSON().components[2].label, 'Add To Watchlist');
    assert.equal(info.buildInfoComponents('123')[0].toJSON().components.length, 2);
    interaction.user.id = 'admin';
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(updates[0].embeds[0].toJSON().fields[0].name, '🚨User Is On Watchlist');
    assert.match(updates[0].embeds[0].toJSON().fields[0].value, /Added <t:\d+:F>/);
    assert.equal(updates[0].components[0].toJSON().components[2].label, 'Remove From Watchlist');
    interaction.message.embeds = [updates[0].embeds[0]];
    interaction.customId = 'info_watchlist:remove:123:ExampleUser';
    await info.handleWatchlistButton({ client, interaction });
    assert.equal(updates[1].embeds[0].toJSON().fields.length, 0);
    assert.equal(list.get('123'), null);
});

test('automatic info includes higher-up instruction only for watchlisted users', () => {
    const user = { id: 123, name: 'ExampleUser', created: '2020-01-01T00:00:00Z' };
    const watchlistEntry = { addedAt: '2026-12-05T17:00:00.000Z' };
    const manual = info.buildInfoEmbed(user, null, 'No game history', [], { watchlistEntry }).toJSON();
    const automatic = info.buildInfoEmbed(user, null, 'No game history', [], { watchlistEntry, automatic: true }).toJSON();
    assert.match(manual.fields[0].value, /<t:1796490000:F>/);
    assert.doesNotMatch(manual.fields[0].value, /higher up/);
    assert.match(automatic.fields[0].value, /Let a higher up handle this ticket/);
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
