const test = require('node:test');
const assert = require('node:assert/strict');
const { MessageFlags } = require('discord.js');
const command = require('../commands/status');
const { markWatchlistedTicket } = require('../lib/watchlist');

function fixture(status = 'owner') {
    const names = [];
    const replies = [];
    const thread = {
        id: '123', parentId: '964450684613328916', name: 'exploiter-report-123',
        isThread: () => true,
        setName: async name => { names.push(name); thread.name = name; }
    };
    const interaction = {
        guildId: 'guild', channel: thread, user: { id: '456' },
        options: { getString: () => status },
        reply: async payload => replies.push(payload)
    };
    return { names, replies, thread, interaction, setStatus: value => { status = value; } };
}

test('status changes and removal preserve the title and watchlist marker', async () => {
    const f = fixture();
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.thread.name, 'exploiter-report-123 ❗');
    await markWatchlistedTicket(f.thread, { kind: 'custom' }, true);
    assert.equal(f.thread.name, 'exploiter-report-123 ❗ 🚨');
    f.setStatus('head');
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.thread.name, 'exploiter-report-123 💼 🚨');
    f.setStatus('dmca');
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.thread.name, 'exploiter-report-123 🎮 🚨');
    await markWatchlistedTicket(f.thread, { kind: 'custom' }, true);
    assert.equal(f.thread.name, 'exploiter-report-123 🎮 🚨');
    f.setStatus('remove');
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.thread.name, 'exploiter-report-123 🚨');
    assert.ok(f.replies.every(reply => reply.flags === MessageFlags.Ephemeral));
});

test('no-ops do not rename, and unrelated title text and emojis remain unchanged', async () => {
    const f = fixture('remove');
    f.thread.name = 'report 🎲 🚨';
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.thread.name, 'report 🎲 🚨');
    assert.equal(f.names.length, 0);
    f.setStatus('owner');
    await command.executeInteraction({ interaction: f.interaction });
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.thread.name, 'report 🎲 ❗ 🚨');
    assert.equal(f.names.length, 1);
    assert.equal(command.getStatusName('report ❗️ 🚨', 'head'), 'report 💼 🚨');
    assert.equal(command.getStatusName('report ❗ middle', 'remove'), 'report ❗ middle');
    assert.equal(command.getStatusName('report🚨', 'head'), 'report 💼🚨');
    assert.equal(command.getStatusName('report 💼🚨', 'remove'), 'report🚨');
});

test('only exploiter report threads accept the command', async () => {
    const f = fixture();
    f.thread.parentId = 'another-channel';
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.names.length, 0);
    assert.match(f.replies.at(-1).content, /exploiter report thread/);
    f.thread.parentId = '964450684613328916';
    f.thread.isThread = () => false;
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.names.length, 0);
    f.interaction.guildId = null;
    f.interaction.channel = null;
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.names.length, 0);
});

test('too-long titles, invalid choices and rename errors are reported without changing the title', async t => {
    const f = fixture();
    f.thread.name = 'x'.repeat(100);
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.thread.name, 'x'.repeat(100));
    assert.match(f.replies.at(-1).content, /100-character/);
    f.setStatus('invalid');
    await command.executeInteraction({ interaction: f.interaction });
    assert.match(f.replies.at(-1).content, /Invalid/);
    f.setStatus('head');
    f.thread.name = 'report';
    f.thread.setName = async () => { throw new Error('Missing permission'); };
    t.mock.method(console, 'error', () => {});
    await command.executeInteraction({ interaction: f.interaction });
    assert.equal(f.thread.name, 'report');
    assert.match(f.replies.at(-1).content, /Manage Threads/);
});
