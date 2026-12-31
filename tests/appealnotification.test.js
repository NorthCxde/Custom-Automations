const test = require('node:test');
const assert = require('node:assert/strict');
const { Collection, MessageType } = require('discord.js');
const command = require('../commands/appealnotification');

const BOT = '100000000000000001';
const TICKET_BOT = '1325579039888511056';
const PARENT = '1406849439104106677';
const LOG = '1553170746539516075';
const OPENER = '100000000000000002';
const ADMIN = '100000000000000003';
let interactionId = 0;

function log(id, threadId, status = 'Pending', authorId = BOT) {
    return {
        id, author: { id: authorId },
        embeds: [{ footer: { text: `appeal-thread:${threadId}` }, fields: [{ name: 'Status', value: status }] }]
    };
}

function manager(messages) {
    return {
        async fetch(options) {
            if (options.message) {
                const found = messages.find(message => message.id === options.message);
                if (!found) throw new Error('Message not found');
                return found;
            }
            const items = messages.filter(message => !options.before || BigInt(message.id) < BigInt(options.before))
                .sort((a, b) => BigInt(a.id) > BigInt(b.id) ? -1 : 1)
                .slice(0, options.limit);
            return new Map(items.map(item => [item.id, item]));
        }
    };
}

function fixture() {
    const logs = [];
    const threads = new Map();
    const sent = [];
    const guild = {
        id: 'guild', channels: {
            fetch: async id => {
                if (!threads.has(id)) throw new Error('Unknown thread');
                return threads.get(id);
            }
        }
    };
    const logChannel = { guildId: guild.id, messages: manager(logs) };
    const client = {
        user: { id: BOT }, hardcodedAdmins: new Set([ADMIN]),
        channels: { fetch: async id => { assert.equal(id, LOG); return logChannel; } }
    };
    function addThread(id, { parentId = PARENT, archived = false, opener = OPENER } = {}) {
        const messages = opener ? [{
            id: '100000000000000100', type: MessageType.RecipientAdd,
            author: { id: TICKET_BOT }, createdTimestamp: 1,
            mentions: { users: new Collection([[opener, { id: opener }]]) }
        }] : [];
        const thread = {
            id, parentId, archived, locked: false, isThread: () => true,
            messages: manager(messages), send: async payload => sent.push({ id, payload })
        };
        threads.set(id, thread);
        return thread;
    }
    function interaction(extra = {}) {
        const updates = [];
        return {
            id: String(++interactionId), guildId: guild.id, guild, user: { id: ADMIN }, updates,
            reply: async payload => updates.push(payload),
            deferReply: async () => {},
            editReply: async payload => updates.push(payload),
            update: async payload => updates.push(payload),
            ...extra
        };
    }
    return { client, guild, logs, threads, sent, addThread, interaction };
}

test('only admins can open the message modal and the required ping choice is preserved', async () => {
    const f = fixture();
    const nonAdmin = f.interaction({ user: { id: 'outsider' } });
    await command.executeInteraction({ client: f.client, interaction: nonAdmin });
    assert.match(nonAdmin.updates[0].content, /Only bot admins/);
    let displayed;
    const admin = f.interaction({
        options: { getBoolean: () => true },
        showModal: async modal => { displayed = modal.toJSON(); }
    });
    await command.executeInteraction({ client: f.client, interaction: admin });
    assert.equal(displayed.custom_id, `appealnotification_modal:${ADMIN}:1`);
    const option = command.data.toJSON().options.find(item => item.name === 'ping');
    assert.equal(option.required, true);
});

test('paginates filtered logs, deduplicates threads and excludes resolved, closed or foreign logs', async () => {
    const f = fixture();
    const open = '200000000000000001', closed = '200000000000000002', resolved = '200000000000000003';
    f.addThread(open);
    f.addThread(closed, { archived: true });
    f.addThread(resolved);
    f.logs.push(log('300000000000000001', open), log('300000000000000002', open),
        log('300000000000000003', closed), log('300000000000000004', resolved),
        log('300000000000000005', resolved, 'Resolved'),
        log('300000000000000006', '200000000000000004', 'Pending', 'another-bot'));
    for (let i = 0; i < 105; i++) f.logs.push({ id: String(400000000000000000n + BigInt(i)), author: { id: BOT }, embeds: [] });
    const result = await command.findTargets(f.client, f.guild, true);
    assert.deepEqual(result.failures, []);
    assert.equal(result.targets.length, 1);
    assert.equal(result.targets[0].threadId, open);
    assert.equal(result.targets[0].openerId, OPENER);
    assert.equal(result.targets[0].logIds.length, 2);
});

test('ping requires an identifiable opener and searches older message pages', async () => {
    const f = fixture();
    const thread = f.addThread('200000000000000001');
    const messages = Array.from({ length: 105 }, (_, index) => ({
        id: String(200000000000000000n + BigInt(index)), type: 0
    }));
    messages.push({
        id: '100000000000000100', type: MessageType.RecipientAdd,
        author: { id: TICKET_BOT }, createdTimestamp: 1,
        mentions: { users: new Collection([[OPENER, { id: OPENER }]]) }
    });
    thread.messages = manager(messages);
    assert.equal(await command.findOpener(thread), OPENER);
    const missing = f.addThread('200000000000000002', { opener: null });
    f.logs.push(log('300000000000000001', missing.id));
    const originalError = console.error;
    console.error = () => {};
    try {
        const result = await command.findTargets(f.client, f.guild, true);
        assert.deepEqual(result.targets, []);
        assert.deepEqual(result.failures, [missing.id]);
        assert.equal((await command.findTargets(f.client, f.guild, false)).targets.length, 1);
    } finally {
        console.error = originalError;
    }
});

test('confirmation sends only once to still-pending threads with restricted mentions', async () => {
    const f = fixture();
    const first = f.addThread('200000000000000001');
    const second = f.addThread('200000000000000002');
    f.logs.push(log('300000000000000001', first.id), log('300000000000000002', second.id));
    const modal = f.interaction({
        customId: `appealnotification_modal:${ADMIN}:1`,
        fields: { getTextInputValue: () => 'Please update your appeal. @everyone' }
    });
    await command.handleModalSubmit({ client: f.client, interaction: modal });
    assert.equal(f.sent.length, 0);
    assert.match(modal.updates[0].content, /2.*unresolved/);
    f.logs[1].embeds[0].fields[0].value = 'Resolved';
    const confirm = f.interaction({ customId: `appealnotification_confirm:${modal.id}` });
    await command.handleButton({ client: f.client, interaction: confirm });
    assert.equal(f.sent.length, 1);
    assert.deepEqual(f.sent[0], {
        id: first.id,
        payload: { content: `<@${OPENER}>\nPlease update your appeal. @everyone`, allowedMentions: { parse: [], users: [OPENER] } }
    });
    assert.match(confirm.updates[1], /Sent: 1.*Skipped.*: 1/);
    await command.handleButton({ client: f.client, interaction: confirm });
    assert.equal(f.sent.length, 1);
    assert.match(confirm.updates[2].content, /expired/);
});

test('cancel and unauthorized actions do not send, and no-ping blocks all mentions', async () => {
    const f = fixture();
    const thread = f.addThread('200000000000000001', { opener: null });
    f.logs.push(log('300000000000000001', thread.id));
    const modal = f.interaction({
        customId: `appealnotification_modal:${ADMIN}:0`,
        fields: { getTextInputValue: () => 'Hello <@123> @everyone' }
    });
    await command.handleModalSubmit({ client: f.client, interaction: modal });
    const outsider = f.interaction({ user: { id: 'outsider' }, customId: `appealnotification_confirm:${modal.id}` });
    await command.handleButton({ client: f.client, interaction: outsider });
    assert.equal(f.sent.length, 0);
    const cancel = f.interaction({ customId: `appealnotification_cancel:${modal.id}` });
    await command.handleButton({ client: f.client, interaction: cancel });
    assert.equal(f.sent.length, 0);
    const next = f.interaction({ customId: `appealnotification_modal:${ADMIN}:0`, fields: modal.fields });
    await command.handleModalSubmit({ client: f.client, interaction: next });
    await command.handleButton({ client: f.client, interaction: f.interaction({ customId: `appealnotification_confirm:${next.id}` }) });
    assert.deepEqual(f.sent[0].payload.allowedMentions, { parse: [], users: [] });
});

test('reports delivery failures and skips threads closed after confirmation', async () => {
    const f = fixture();
    const failed = f.addThread('200000000000000001');
    const closed = f.addThread('200000000000000002');
    failed.send = async () => { throw new Error('Missing send permission'); };
    f.logs.push(log('300000000000000001', failed.id), log('300000000000000002', closed.id));
    const modal = f.interaction({
        customId: `appealnotification_modal:${ADMIN}:0`,
        fields: { getTextInputValue: () => 'Update' }
    });
    await command.handleModalSubmit({ client: f.client, interaction: modal });
    closed.locked = true;
    const confirm = f.interaction({ customId: `appealnotification_confirm:${modal.id}` });
    const originalError = console.error;
    console.error = () => {};
    try {
        await command.handleButton({ client: f.client, interaction: confirm });
    } finally {
        console.error = originalError;
    }
    assert.match(confirm.updates[1], /Sent: 0.*closed: 1.*Failed: 1/);
    assert.match(confirm.updates[1], new RegExp(failed.id));
    assert.equal(f.sent.length, 0);
});

test('log scan failures abort before confirmation or delivery', async () => {
    const f = fixture();
    f.client.channels.fetch = async () => { throw new Error('Missing access'); };
    const modal = f.interaction({
        customId: `appealnotification_modal:${ADMIN}:0`,
        fields: { getTextInputValue: () => 'Update' }
    });
    const originalError = console.error;
    console.error = () => {};
    try {
        await command.handleModalSubmit({ client: f.client, interaction: modal });
    } finally {
        console.error = originalError;
    }
    assert.match(modal.updates[0], /Nothing was sent/);
    assert.equal(f.sent.length, 0);
});
