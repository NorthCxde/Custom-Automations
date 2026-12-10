const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MessageFlags, InteractionContextType, ApplicationIntegrationType } = require('discord.js');
const { createTimezoneStore, resolveTime, formatTimestamps } = require('../lib/time');
const timeCommand = require('../commands/time');
const timezoneCommand = require('../commands/timezone');

const now = Date.parse('2026-12-10T01:00:00Z');
const zone = 'America/New_York';
const epoch = value => Date.parse(value) / 1000;

test('durations use the current instant and require the complete input to be valid', () => {
    assert.equal(resolveTime('9h', null, now), epoch('2026-12-10T10:00:00Z'));
    assert.equal(resolveTime('in 2 hours 30m', null, now), epoch('2026-12-10T03:30:00Z'));
    assert.throws(() => resolveTime('9h garbage', null, now), /Use a duration/);
    assert.throws(() => resolveTime('0h', null, now), /positive/);
    assert.throws(() => resolveTime('9999999999999999999999h', null, now), /positive|large/);
});

test('clock inputs use next occurrence and dates use midnight or an explicit time in the saved timezone', () => {
    assert.equal(resolveTime('9:00 PM', zone, now), epoch('2026-12-10T02:00:00Z'));
    assert.equal(resolveTime('5:00 PM', zone, now), epoch('2026-12-10T22:00:00Z'));
    assert.equal(resolveTime('21:00', zone, now), epoch('2026-12-10T02:00:00Z'));
    assert.equal(resolveTime('12/10/2026', zone, now), epoch('2026-12-10T05:00:00Z'));
    assert.equal(resolveTime('12/10/2026 12:01 AM', zone, now), epoch('2026-12-10T05:01:00Z'));
    assert.equal(resolveTime('12:01 AM 12/10/2026', zone, now), epoch('2026-12-10T05:01:00Z'));
    assert.equal(resolveTime('12/10/2026 12:00 PM', zone, now), epoch('2026-12-10T17:00:00Z'));
    assert.throws(() => resolveTime('9:00 PM', null, now), /\/timezone/);
    assert.throws(() => resolveTime('02/30/2026', zone, now), /Invalid calendar/);
    assert.throws(() => resolveTime('13:00 PM', zone, now), /Invalid clock/);
});

test('daylight saving offsets are respected and ambiguous or nonexistent times are rejected', () => {
    assert.equal(resolveTime('07/10/2026 9:00 PM', zone, now), epoch('2026-07-11T01:00:00Z'));
    assert.throws(() => resolveTime('03/08/2026 2:30 AM', zone, now), /does not exist/);
    assert.throws(() => resolveTime('11/01/2026 1:30 AM', zone, now), /occurs twice/);
});

test('timestamp output includes inline syntax and preview for each Discord style', () => {
    const output = formatTimestamps(1796871000);
    assert.equal(output.split('\n').length, 7);
    for (const style of ['t', 'T', 'd', 'D', 'f', 'F', 'R']) {
        assert.ok(output.includes(`\`<t:1796871000:${style}>\` — <t:1796871000:${style}>`));
    }
    assert.ok(output.length <= 2000);
});

test('timezone settings persist per user, reject invalid inputs, and fail on corrupted storage', t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timezone-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, 'timezones.json');
    const store = createTimezoneStore(file);
    assert.equal(store.get('123'), null);
    store.set('123', zone);
    store.set('456', 'UTC');
    assert.equal(createTimezoneStore(file).get('123'), zone);
    assert.throws(() => store.set('123', 'Not/A_Timezone'), /Invalid/);
    assert.equal(createTimezoneStore(file).get('123'), zone);
    fs.writeFileSync(file, '{"123":"Not/A_Timezone"}');
    assert.throws(() => createTimezoneStore(file), /Invalid timezone preferences/);
});

test('commands use private replies, saved settings and useful invalid-timezone errors', async () => {
    const data = {};
    const client = { timezones: { get: id => data[id] || null, set: (id, value) => { data[id] = value; } } };
    const replies = [];
    let input = '9:00 PM';
    const interaction = {
        user: { id: '123' }, options: { getString: () => input },
        reply: async payload => replies.push(payload)
    };
    await timeCommand.executeInteraction({ client, interaction });
    assert.match(replies.at(-1).content, /\/timezone/);
    input = 'invalid zone';
    await timezoneCommand.executeInteraction({ client, interaction });
    assert.match(replies.at(-1).content, /Invalid timezone/);
    assert.equal(data['123'], undefined);
    input = zone;
    await timezoneCommand.executeInteraction({ client, interaction });
    assert.equal(data['123'], zone);
    input = '9:00 PM';
    await timeCommand.executeInteraction({ client, interaction });
    const container = replies.at(-1).components[0].toJSON();
    assert.match(container.components[0].components[0].content, /Discord Timestamps/);
    assert.equal(container.components[0].accessory.label, 'New Time');
    assert.match(container.components[1].content, /<t:\d+:R>/);
    assert.ok(replies.every(reply => (reply.flags & MessageFlags.Ephemeral) !== 0));
    assert.ok((replies.at(-1).flags & MessageFlags.IsComponentsV2) !== 0);
});

test('timezone autocomplete offers matching zones and persistence errors are not hidden', async () => {
    let choices;
    await timezoneCommand.handleAutocomplete({
        interaction: {
            options: { getFocused: () => 'new_york' },
            respond: async result => { choices = result; }
        }
    });

    assert.ok(choices.some(choice => choice.value === zone));
    const interaction = {
        user: { id: '123' }, options: { getString: () => zone },
        reply: async () => { throw new Error('Should not reply on persistence failure'); }
    };
    await assert.rejects(timezoneCommand.executeInteraction({
        client: { timezones: { set: () => { throw new Error('Disk unavailable'); } } }, interaction
    }), /Disk unavailable/);
});

test('time and timezone work in bot DMs with the same saved preference', async () => {
    let saved;
    const client = { timezones: { get: () => saved, set: (_id, zone) => { saved = zone; } } };
    const replies = [];
    let input = zone;
    const interaction = {
        guildId: null, user: { id: '123' }, options: { getString: () => input },
        reply: async payload => replies.push(payload)
    };
    for (const command of [timeCommand, timezoneCommand]) {
        const definition = command.data.toJSON();
        assert.deepEqual(definition.contexts, [
            InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel
        ]);
        assert.deepEqual(definition.integration_types, [
            ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall
        ]);
    }
    await timezoneCommand.executeInteraction({ client, interaction });
    input = '12/10/2026 9:00 PM';
    await timeCommand.executeInteraction({ client, interaction });
    assert.match(replies[1].components[0].toJSON().components[1].content, /<t:1796954400:F>/);
    assert.ok(replies.every(reply => (reply.flags & MessageFlags.Ephemeral) !== 0));
});

test('New Time modal updates the existing result and leaves it intact for invalid or unauthorized input', async () => {
    const client = { timezones: { get: () => zone } };
    const replies = [];
    const updates = [];
    let modal;
    const button = {
        user: { id: '123' }, customId: 'time_new:123',
        showModal: async value => { modal = value.toJSON(); },
        reply: async value => replies.push(value)
    };
    await timeCommand.handleButton({ interaction: button });
    assert.equal(modal.title, 'New Time');
    assert.equal(modal.custom_id, 'time_new_modal:123');
    assert.equal(modal.components[0].components[0].max_length, 100);
    let input = '12/10/2026 9:00 PM';
    const submit = {
        user: { id: '123' }, customId: modal.custom_id,
        fields: { getTextInputValue: () => input },
        update: async payload => updates.push(payload),
        reply: async payload => replies.push(payload)
    };
    await timeCommand.handleModalSubmit({ client, interaction: submit });
    const container = updates[0].components[0].toJSON();
    assert.match(container.components[1].content, /<t:1796954400:F>/);
    assert.equal(container.components[0].accessory.custom_id, 'time_new:123');
    input = 'not a time';
    await timeCommand.handleModalSubmit({ client, interaction: submit });
    assert.equal(updates.length, 1);
    assert.match(replies.at(-1).content, /Use a duration/);
    submit.user.id = '456';
    await timeCommand.handleModalSubmit({ client, interaction: submit });
    assert.equal(updates.length, 1);
    assert.match(replies.at(-1).content, /Only the person/);
    button.user.id = '456';
    await timeCommand.handleButton({ interaction: button });
    assert.match(replies.at(-1).content, /Only the person/);
});
