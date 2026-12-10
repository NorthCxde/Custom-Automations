const { SlashCommandBuilder, MessageFlags, InteractionContextType, ApplicationIntegrationType } = require('discord.js');
const { isValidTimezone } = require('../lib/time');

const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')];

module.exports = {
    name: 'timezone',
    data: new SlashCommandBuilder().setName('timezone')
        .setDescription('Set your timezone for /time.')
        .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel)
        .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall)
        .addStringOption(option => option.setName('timezone').setDescription('IANA timezone, e.g. America/New_York').setRequired(true).setAutocomplete(true).setMaxLength(100)),
    async handleAutocomplete({ interaction }) {
        const query = interaction.options.getFocused().trim().toLowerCase();
        return interaction.respond(zones.filter(zone => zone.toLowerCase().includes(query)).slice(0, 25)
            .map(zone => ({ name: zone, value: zone })));
    },
    async executeInteraction({ client, interaction }) {
        const zone = interaction.options.getString('timezone', true).trim();
        if (!isValidTimezone(zone)) {
            return interaction.reply({ content: 'Invalid timezone. Choose an IANA timezone such as America/New_York or UTC.', flags: MessageFlags.Ephemeral });
        }
        client.timezones.set(interaction.user.id, zone);
        return interaction.reply({ content: `Your timezone is set to \`${zone}\`.`, flags: MessageFlags.Ephemeral });
    }
};
