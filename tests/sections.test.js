const test = require('node:test');
const assert = require('node:assert/strict');
const { ComponentType, MessageFlags } = require('discord.js');
const command = require('../commands/sections');

test('/sections displays three sections each with its own button', async () => {
    let response;
    await command.executeInteraction({ interaction: { reply: async payload => { response = payload; } } });
    assert.equal(response.flags, MessageFlags.IsComponentsV2);
    const container = response.components[0].toJSON();
    assert.equal(container.type, ComponentType.Container);
    assert.equal(container.components.length, 3);
    for (const [index, section] of container.components.entries()) {
        const number = index + 1;
        assert.equal(section.type, ComponentType.Section);
        assert.match(section.components[0].content, new RegExp(`Section ${number}`));
        assert.equal(section.accessory.custom_id, `sections_demo:${number}`);
        assert.equal(section.accessory.label, `Button ${number}`);
    }
});

test('each sample button acknowledges the selected section privately', async () => {
    for (let number = 1; number <= 3; number++) {
        let response;
        const handled = await command.handleButton({ interaction: {
            customId: `sections_demo:${number}`,
            reply: async payload => { response = payload; }
        } });
        assert.equal(handled, true);
        assert.equal(response.content, `You clicked Button ${number}.`);
        assert.equal(response.flags, MessageFlags.Ephemeral);
    }
    assert.equal(await command.handleButton({ interaction: { customId: 'sections_demo:4' } }), false);
});
