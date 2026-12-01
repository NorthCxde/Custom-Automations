const {
    SlashCommandBuilder, ContainerBuilder, SectionBuilder, TextDisplayBuilder,
    ButtonBuilder, ButtonStyle, MessageFlags
} = require('discord.js');

module.exports = {
    name: 'sections',
    data: new SlashCommandBuilder()
        .setName('sections')
        .setDescription('Show a sample message with three sections and buttons.'),
    async executeInteraction({ interaction }) {
        const container = new ContainerBuilder();
        for (let number = 1; number <= 3; number++) {
            container.addSectionComponents(
                new SectionBuilder()
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`### Section ${number}\nThis is an example of section ${number}.`)
                    )
                    .setButtonAccessory(
                        new ButtonBuilder()
                            .setCustomId(`sections_demo:${number}`)
                            .setLabel(`Button ${number}`)
                            .setStyle(ButtonStyle.Primary)
                    )
            );
        }
        return interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
    },
    async handleButton({ interaction }) {
        const match = /^sections_demo:([1-3])$/.exec(interaction.customId);
        if (!match) return false;
        await interaction.reply({
            content: `You clicked Button ${match[1]}.`,
            flags: MessageFlags.Ephemeral
        });
        return true;
    }
};
