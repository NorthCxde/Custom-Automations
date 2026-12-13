const test = require('node:test');
const assert = require('node:assert/strict');
const { ButtonStyle, TextInputStyle } = require('discord.js');
const {
    buildBlacklistMenu, handleWeekInteraction, getBlacklistRequest,
    createBlacklistCard, addBlacklistComment, setBlacklistDueDate, verifyBlacklistDueDate, applyFarmers, findSelectedCard
} = require('../lib/info-blacklist');
const { createWatchlist } = require('../lib/watchlist');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const client = { isManuallyAddedModerator: id => id === 'moderator' };
let sequence = 0;

function interaction(customId, modal = false) {
    return {
        id: `draft${++sequence}`,
        customId,
        user: { id: 'moderator' },
        guildId: 'guild',
        isButton: () => !modal,
        isModalSubmit: () => modal,
        fields: { getTextInputValue: () => '  alt farming\nContext & evidence: https://example.com/?a=1&b=2  ' },
        reply: async function (payload) { this.response = payload; },
        showModal: async function (payload) { this.modal = payload.toJSON(); }
    };
}

test('menu includes a green Farmers button alongside existing options', () => {
    const buttons = buildBlacklistMenu('531359446').toJSON().components;
    assert.deepEqual(buttons.map(button => [button.label, button.style]), [
        ['Custom Minigames', ButtonStyle.Danger], ['Timebomb Duels', ButtonStyle.Danger],
        ['1 Week', ButtonStyle.Success], ['Farmers', ButtonStyle.Success]
    ]);
    for (const [index, button] of buttons.slice(0, 2).entries()) {
        const request = getBlacklistRequest(interaction(button.custom_id));
        assert.equal(request.listName, ['Blacklist', 'TB Duels Blacklist'][index]);
        assert.equal(request.days, 14);
        assert.equal(request.comment, null);
    }
});

test('Farmers offers a game choice and binds its single-use request to the moderator and server', async t => {
    const start = interaction('info_blacklist_farmers:531359446');
    await handleWeekInteraction(client, start);
    assert.match(start.response.content, /180 days/);
    const buttons = start.response.components[0].toJSON().components;
    assert.deepEqual(buttons.map(button => button.label), ['Custom Minigames', 'Timebomb Duels']);
    assert.ok(buttons.every(button => button.custom_id.length <= 100));
    const wrongOwner = interaction(buttons[0].custom_id);
    wrongOwner.user.id = 'other';
    assert.throws(() => getBlacklistRequest(wrongOwner), /another moderator/);
    const wrongServer = interaction(buttons[0].custom_id);
    wrongServer.guildId = 'other';
    assert.throws(() => getBlacklistRequest(wrongServer), /another moderator or server/);
    assert.deepEqual(getBlacklistRequest(interaction(buttons[1].custom_id)), {
        userId: '531359446', listName: 'TB Duels Blacklist', days: 180,
        comment: 'API Ban Awaiting (Banned For Win Farming)', farmers: true
    });
    assert.throws(() => getBlacklistRequest(interaction(buttons[0].custom_id)), /already used/);
    const denied = interaction('info_blacklist_farmers:531359446');
    denied.user.id = 'outsider';
    await handleWeekInteraction(client, denied);
    assert.match(denied.response.content, /manually added/);
    const expired = interaction('info_blacklist_farmers:531359446');
    await handleWeekInteraction(client, expired);
    const expiredId = expired.response.components[0].toJSON().components[0].custom_id;
    t.mock.method(Date, 'now', () => new Date('2099-01-01').getTime());
    assert.throws(() => getBlacklistRequest(interaction(expiredId)), /expired/);
});

test('1 Week opens required paragraph modal before offering both lists and retaining context', async () => {
    const start = interaction('info_blacklist_week:531359446');
    assert.equal(await handleWeekInteraction(client, start), true);
    assert.equal(start.response, undefined);
    const input = start.modal.components[0].components[0];
    assert.equal(input.custom_id, 'blacklist_comment');
    assert.equal(input.style, TextInputStyle.Paragraph);
    assert.equal(input.required, true);
    assert.equal(input.max_length, 4000);

    for (const [listName, label] of [['Blacklist', 'Custom Minigames'], ['TB Duels Blacklist', 'Timebomb Duels']]) {
        const submit = interaction(start.modal.custom_id, true);
        assert.equal(await handleWeekInteraction(client, submit), true);
        assert.equal(submit.response.ephemeral, true);
        const buttons = submit.response.components[0].toJSON().components;
        assert.deepEqual(buttons.map(button => button.label), ['Custom Minigames', 'Timebomb Duels']);
        const button = buttons.find(button => button.label === label);
        assert.ok(button.custom_id.length <= 100);
        const selection = interaction(button.custom_id);
        assert.deepEqual(getBlacklistRequest(selection), {
            userId: '531359446', listName, days: 7,
            comment: 'alt farming\nContext & evidence: https://example.com/?a=1&b=2'
        });
        assert.throws(() => getBlacklistRequest(selection), /expired or was already used/);
    }
});

test('permission, owner, server, expiry and invalid-input guards prevent unauthorized drafts', async t => {
    const denied = interaction('info_blacklist_week:531359446');
    denied.user.id = 'outsider';
    await handleWeekInteraction(client, denied);
    assert.match(denied.response.content, /manually added/);
    assert.equal(denied.modal, undefined);
    const deniedModal = interaction('info_blacklist_week_comment:531359446', true);
    deniedModal.user.id = 'outsider';
    await handleWeekInteraction(client, deniedModal);
    assert.match(deniedModal.response.content, /manually added/);
    const blank = interaction('info_blacklist_week_comment:531359446', true);
    blank.fields.getTextInputValue = () => '   ';
    await handleWeekInteraction(client, blank);
    assert.match(blank.response.content, /Enter a Trello comment/);
    const invalid = interaction('info_blacklist_week:invalid');
    await handleWeekInteraction(client, invalid);
    assert.match(invalid.response.content, /Invalid Roblox/);

    const submit = interaction('info_blacklist_week_comment:531359446', true);
    await handleWeekInteraction(client, submit);
    const customId = submit.response.components[0].toJSON().components[0].custom_id;
    const wrongOwner = interaction(customId);
    wrongOwner.user.id = 'other';
    assert.throws(() => getBlacklistRequest(wrongOwner), /another moderator or server/);
    const wrongGuild = interaction(customId);
    wrongGuild.guildId = 'other';
    assert.throws(() => getBlacklistRequest(wrongGuild), /another moderator or server/);
    assert.throws(() => getBlacklistRequest(interaction(customId.replace('531359446', '123'))), /another moderator/);
    t.mock.method(Date, 'now', () => new Date('2099-01-01T00:00:00Z').getTime());
    assert.throws(() => getBlacklistRequest(interaction(customId)), /expired/);
    assert.throws(() => getBlacklistRequest(interaction('info_blacklist_add:531359446:Other list')), /Invalid blacklist/);
    assert.equal(await handleWeekInteraction(client, interaction('unrelated')), false);
});

test('Trello requests set exact seven/fourteen-day due dates and post context as a comment, not description', async t => {
    const now = new Date('2026-11-01T16:00:00Z').getTime();
    t.mock.method(Date, 'now', () => now);
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        calls.push({ url: new URL(url), options });
        return { ok: true, json: async () => ({ id: 'card', shortUrl: 'https://trello.com/c/card' }) };
    });
    const credentials = { key: 'test-key', token: 'test-token' };
    for (const days of [7, 14, 180]) {
        const { card, dueDate } = await createBlacklistCard(credentials, 'selected-list', '531359446', days);
        assert.equal(new Date(dueDate).getTime() - now, days * 86400000);
        assert.equal(card.id, 'card');
        const call = calls.at(-1);
        assert.equal(call.options.method, 'POST');
        assert.equal(call.url.searchParams.get('idList'), 'selected-list');
        assert.equal(call.url.searchParams.get('name'), '531359446');
        assert.equal(call.url.searchParams.get('due'), dueDate);
        assert.equal(call.url.searchParams.has('desc'), false);
    }
    const comment = 'alt farming & context\nhttps://example.com/?a=1&b=2';
    await addBlacklistComment(credentials, 'card', comment);
    const call = calls.at(-1);
    assert.equal(call.url.pathname, '/1/cards/card/actions/comments');
    assert.equal(call.options.method, 'POST');
    assert.equal(call.options.body.get('text'), comment);
    assert.equal(call.options.body.get('token'), 'test-token');
});

test('Farmers creates or updates the selected card, verifies 180 days and preserves watchlist context', async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farmers-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const watchlist = createWatchlist(path.join(dir, 'watchlist.json'));
    const old = watchlist.add('123', 'Example', { kind: 'normal' });
    watchlist.setNote('123', 'Prior context');
    const now = Date.parse('2026-12-12T12:00:00Z');
    t.mock.method(Date, 'now', () => now);
    t.mock.method(require('node:timers/promises'), 'setTimeout', async () => {});
    const calls = [];
    const due = new Date(now + 180 * 86400000).toISOString();
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        calls.push({ url: new URL(url), options });
        return { ok: true, json: async () => ({ id: 'card', shortUrl: 'https://trello.com/c/card', due }) };
    });
    const args = { credentials: { key: 'key', token: 'token' }, listId: 'chosen', userId: '123', username: 'Example', watchlist };
    const created = await applyFarmers(args);
    assert.equal(created.created, true);
    assert.equal(created.dueDate, due);
    assert.deepEqual(created.failures, []);
    assert.equal(calls[0].url.searchParams.get('idList'), 'chosen');
    assert.equal(calls.filter(call => call.options?.method === 'POST' && call.url.pathname.endsWith('/comments'))[0].options.body.get('text'),
        'API Ban Awaiting (Banned For Win Farming)');
    assert.equal(calls.filter(call => !call.options).length, 2);
    assert.equal(watchlist.get('123').kind, 'custom');
    assert.equal(watchlist.get('123').note, 'Prior context\nWin Farmer');
    assert.equal(watchlist.get('123').addedAt, old.addedAt);
    calls.length = 0;
    const updated = await applyFarmers({ ...args, existingCard: { id: 'existing', url: 'https://trello.com/c/existing' } });
    assert.equal(updated.created, false);
    assert.deepEqual(updated.failures, []);
    assert.equal(calls.some(call => call.url.pathname === '/1/cards' && call.options?.method === 'POST'), false);
    assert.equal(calls[0].url.pathname, '/1/cards/existing');
    assert.equal(watchlist.get('123').note, 'Prior context\nWin Farmer');
});

test('Farmers selects only the chosen game even when another game has an existing card', () => {
    const other = { id: 'other', listName: 'TB Duels Blacklist' };
    const selected = { id: 'selected', listName: 'Blacklist' };
    assert.equal(findSelectedCard([other], 'Blacklist'), undefined);
    assert.equal(findSelectedCard([other, selected], 'Blacklist'), selected);
    assert.equal(findSelectedCard([selected, other], 'TB Duels Blacklist'), other);
});

test('Farmers reports independent failures and does not erase long watchlist notes', async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farmers-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const watchlist = createWatchlist(path.join(dir, 'watchlist.json'));
    watchlist.add('123', 'Example', { kind: 'normal' });
    watchlist.setNote('123', 'x'.repeat(800));
    t.mock.method(console, 'error', () => {});
    t.mock.method(require('node:timers/promises'), 'setTimeout', async () => {});
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (options?.method === 'POST' || options?.method === 'PUT') return { ok: false, status: 403 };
        return { ok: false, status: 503 };
    });
    const result = await applyFarmers({
        credentials: { key: 'key', token: 'token' }, listId: 'chosen', userId: '123', username: 'Example',
        existingCard: { id: 'existing' }, watchlist
    });
    assert.equal(result.failures.length, 4);
    assert.match(result.failures.join('\n'), /due date could not be set/);
    assert.match(result.failures.join('\n'), /comment was not added/);
    assert.match(result.failures.join('\n'), /watchlist was not updated/);
    assert.match(result.failures.join('\n'), /could not be confirmed/);
    assert.equal(watchlist.get('123').kind, 'normal');
    assert.equal(watchlist.get('123').note, 'x'.repeat(800));
});

test('Trello card/comment failures reject explicitly and never appear successful', async t => {
    t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403 }));
    const credentials = { key: 'test-key', token: 'test-token' };
    await assert.rejects(createBlacklistCard(credentials, 'list', '123', 7), /card creation failed.*403/);
    await assert.rejects(addBlacklistComment(credentials, 'card', 'context'), /comment creation failed.*403/);
    await assert.rejects(addBlacklistComment(credentials, null, 'context'), /card ID/);
});

test('one-week due-date update overrides the board default and verifies the returned date', async t => {
    const credentials = { key: 'test-key', token: 'test-token' };
    const dueDate = '2026-11-08T16:00:00.000Z';
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        calls.push({ url, options });
        return {
            ok: true,
            json: async () => options.method === 'POST'
                ? { id: 'card', due: '2026-11-16T06:59:00.000Z' }
                : { id: 'card', due: dueDate }
        };
    });
    const { card } = await createBlacklistCard(credentials, 'list', '123', 7);
    await setBlacklistDueDate(credentials, card.id, dueDate);
    assert.equal(calls[1].url, 'https://api.trello.com/1/cards/card');
    assert.equal(calls[1].options.method, 'PUT');
    assert.equal(calls[1].options.body.get('due'), dueDate);
    assert.equal(calls[1].options.body.get('dueComplete'), 'false');
    assert.equal(calls[1].options.body.get('token'), 'test-token');
});

test('due-date updates reject API errors, missing IDs and dates overridden by Trello', async t => {
    const credentials = { key: 'test-key', token: 'test-token' };
    const dueDate = '2026-11-08T16:00:00.000Z';
    t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403 }));
    await assert.rejects(setBlacklistDueDate(credentials, 'card', dueDate), /due-date update failed.*403/);
    await assert.rejects(setBlacklistDueDate(credentials, null, dueDate), /card ID/);
    t.mock.method(globalThis, 'fetch', async () => ({
        ok: true, json: async () => ({ due: '2026-11-16T06:59:00.000Z' })
    }));
    await assert.rejects(setBlacklistDueDate(credentials, 'card', dueDate), /did not retain/);
});

test('delayed verification corrects an automation override and stops after two matching lookups', async t => {
    const timers = require('node:timers/promises');
    let elapsed = 0;
    t.mock.method(timers, 'setTimeout', async delay => { elapsed += delay; });
    const dueDate = '2026-11-08T16:00:00.000Z';
    let savedDate = '2026-11-16T06:59:00.000Z';
    let reads = 0;
    let writes = 0;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (options?.method === 'PUT') {
            writes++;
            savedDate = options.body.get('due');
        } else {
            reads++;
            assert.equal(new URL(url).searchParams.get('fields'), 'due');
        }
        return { ok: true, json: async () => ({ due: savedDate }) };
    });
    await verifyBlacklistDueDate({ key: 'test-key', token: 'test-token' }, 'card', dueDate);
    assert.equal(elapsed, 15000);
    assert.equal(reads, 3);
    assert.equal(writes, 1);
    assert.equal(savedDate, dueDate);
});

test('two matching delayed lookups stop all further checks and writes', async t => {
    const timers = require('node:timers/promises');
    let waits = 0;
    let reads = 0;
    t.mock.method(timers, 'setTimeout', async delay => {
        assert.equal(delay, 5000);
        waits++;
    });
    const dueDate = '2026-11-08T16:00:00.000Z';
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.equal(options, undefined, 'No update should be sent for an already matching date');
        reads++;
        return { ok: true, json: async () => ({ due: dueDate }) };
    });
    await verifyBlacklistDueDate({ key: 'test-key', token: 'test-token' }, 'card', dueDate);
    assert.equal(waits, 2);
    assert.equal(reads, 2);
});

test('an override between confirmations resets the count and requires two new matches', async t => {
    const timers = require('node:timers/promises');
    let waits = 0;
    let reads = 0;
    let writes = 0;
    t.mock.method(timers, 'setTimeout', async () => { waits++; });
    const dueDate = '2026-11-08T16:00:00.000Z';
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (options?.method === 'PUT') {
            writes++;
            return { ok: true, json: async () => ({ due: dueDate }) };
        }
        reads++;
        return {
            ok: true,
            json: async () => ({ due: reads === 2 ? '2026-11-16T06:59:00.000Z' : dueDate })
        };
    });
    await verifyBlacklistDueDate({ key: 'test-key', token: 'test-token' }, 'card', dueDate);
    assert.equal(reads, 4);
    assert.equal(waits, 4);
    assert.equal(writes, 1);
});

test('only one match at the end of the verification window is not success', async t => {
    const timers = require('node:timers/promises');
    t.mock.method(timers, 'setTimeout', async () => {});
    const dueDate = '2026-11-08T16:00:00.000Z';
    let reads = 0;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (options?.method === 'PUT') return { ok: true, json: async () => ({ due: dueDate }) };
        reads++;
        return {
            ok: true,
            json: async () => ({ due: reads === 6 ? dueDate : '2026-11-16T06:59:00.000Z' })
        };
    });
    await assert.rejects(
        verifyBlacklistDueDate({ key: 'test-key', token: 'test-token' }, 'card', dueDate),
        /did not confirm.*twice/
    );
    assert.equal(reads, 6);
});

test('persistent automation conflicts and verification API failures cannot report success', async t => {
    const timers = require('node:timers/promises');
    t.mock.method(timers, 'setTimeout', async () => {});
    const credentials = { key: 'test-key', token: 'test-token' };
    const dueDate = '2026-11-08T16:00:00.000Z';
    t.mock.method(globalThis, 'fetch', async (url, options) => ({
        ok: true,
        json: async () => ({ due: options?.method === 'PUT' ? dueDate : '2026-11-16T06:59:00.000Z' })
    }));
    await assert.rejects(verifyBlacklistDueDate(credentials, 'card', dueDate), /kept overriding/);
    t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403 }));
    await assert.rejects(verifyBlacklistDueDate(credentials, 'card', dueDate), /verification failed.*403/);
    await assert.rejects(verifyBlacklistDueDate(credentials, null, dueDate), /card ID/);
});
