const {
    SlashCommandBuilder, ContainerBuilder, SectionBuilder, TextDisplayBuilder,
    ButtonBuilder, ButtonStyle, MessageFlags, ModalBuilder, ActionRowBuilder,
    TextInputBuilder, TextInputStyle, InteractionContextType, ApplicationIntegrationType
} = require('discord.js');
const { TimeInputError, resolveTime, formatTimestamps } = require('../lib/time');

function buildTimeContainer(timestamp, userId) {
    return new ContainerBuilder().setAccentColor(0x36393f).addSectionComponents(
        new SectionBuilder()
            .addTextDisplayComponents(new TextDisplayBuilder()
                .setContent('### Discord Timestamps'))
            .setButtonAccessory(new ButtonBuilder().setCustomId(`time_new:${userId}`)
                .setLabel('New Time').setStyle(ButtonStyle.Primary))
    ).addTextDisplayComponents(new TextDisplayBuilder().setContent(formatTimestamps(timestamp)));
}

module.exports = {
    name: 'time',
    data: new SlashCommandBuilder().setName('time')
        .setDescription('Generate Discord timestamps from a time, date, or duration.')
        .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel)
        .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall)
        .addStringOption(option => option.setName('time').setDescription('e.g. 9h, 9:00 PM, or 12/10/2026 9:00 PM').setRequired(true).setMaxLength(100)),
    async executeInteraction({ client, interaction }) {
        let timestamp;
        try {
            timestamp = resolveTime(interaction.options.getString('time', true), client.timezones.get(interaction.user.id));
        } catch (error) {
            if (!(error instanceof TimeInputError)) throw error;
            return interaction.reply({ content: error.message, flags: MessageFlags.Ephemeral });
        }
        return interaction.reply({
            components: [buildTimeContainer(timestamp, interaction.user.id)],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
        });
    },
    async handleButton({ interaction }) {
        const owner = interaction.customId.slice('time_new:'.length);
        if (owner !== interaction.user.id || !/^\d+$/.test(owner)) {
            return interaction.reply({ content: 'Only the person who requested these timestamps can change them.', flags: MessageFlags.Ephemeral });
        }
        const input = new TextInputBuilder().setCustomId('time').setLabel('Time, date, or duration')
            .setPlaceholder('e.g. 9h, 9:00 PM, or 12/10/2026 9:00 PM')
            .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100);
        return interaction.showModal(new ModalBuilder().setCustomId(`time_new_modal:${owner}`)
            .setTitle('New Time').addComponents(new ActionRowBuilder().addComponents(input)));
    },
    async handleModalSubmit({ client, interaction }) {
        const owner = interaction.customId.slice('time_new_modal:'.length);
        if (owner !== interaction.user.id || !/^\d+$/.test(owner)) {
            return interaction.reply({ content: 'Only the person who requested these timestamps can change them.', flags: MessageFlags.Ephemeral });
        }
        let timestamp;
        try {
            timestamp = resolveTime(interaction.fields.getTextInputValue('time'), client.timezones.get(owner));
        } catch (error) {
            if (!(error instanceof TimeInputError)) throw error;
            return interaction.reply({ content: error.message, flags: MessageFlags.Ephemeral });
        }
        return interaction.update({ components: [buildTimeContainer(timestamp, owner)] });
    }
};
