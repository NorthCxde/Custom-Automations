const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { TimeInputError, resolveTime, formatTimestamps } = require('../lib/time');

module.exports = {
    name: 'time',
    data: new SlashCommandBuilder().setName('time')
        .setDescription('Generate Discord timestamps from a time, date, or duration.')
        .setDMPermission(true)
        .addStringOption(option => option.setName('time').setDescription('e.g. 9h, 9:00 PM, or 12/10/2026 9:00 PM').setRequired(true).setMaxLength(100)),
    async executeInteraction({ client, interaction }) {
        let timestamp;
        try {
            timestamp = resolveTime(interaction.options.getString('time', true), client.timezones.get(interaction.user.id));
        } catch (error) {
            if (!(error instanceof TimeInputError)) throw error;
            return interaction.reply({ content: error.message, flags: MessageFlags.Ephemeral });
        }
        const embed = new EmbedBuilder().setColor(0x36393f).setTitle('Discord Timestamps')
            .setDescription(formatTimestamps(timestamp));
        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }
};
