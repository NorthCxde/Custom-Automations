const { SlashCommandBuilder, MessageFlags } = require('discord.js');

const REPORT_CHANNEL_ID = '964450684613328916';
const STATUS_EMOJI = {
    owner: '❗',
    head: '💼',
    dmca: '🎮'
};

function getStatusName(name, status) {
    if (status !== 'remove' && !Object.hasOwn(STATUS_EMOJI, status)) {
        throw new Error('Invalid status.');
    }
    const watchlistSuffix = name.match(/ ?🚨$/u)?.[0] || '';
    const original = watchlistSuffix ? name.slice(0, -watchlistSuffix.length) : name;
    const base = original.replace(/ ?(?:❗|💼|🎮)\uFE0F?$/u, '');
    const emoji = STATUS_EMOJI[status];
    return `${base}${emoji ? ` ${emoji}` : ''}${watchlistSuffix}`;
}

module.exports = {
    name: 'status',
    data: new SlashCommandBuilder().setName('status')
        .setDescription('Set the status of an exploiter report ticket.')
        .setDMPermission(false)
        .addStringOption(option => option.setName('status').setDescription('Status to apply to this report')
            .setRequired(true).addChoices(
                { name: '❗Owner Authority', value: 'owner' },
                { name: '💼 Head Authority', value: 'head' },
                { name: '🎮 DMCA Report', value: 'dmca' },
                { name: 'Remove Status', value: 'remove' }
            )),
    async executeInteraction({ interaction }) {
        const thread = interaction.channel;
        if (!interaction.guildId || !thread?.isThread() || thread.parentId !== REPORT_CHANNEL_ID) {
            return interaction.reply({ content: 'Use this command inside an exploiter report thread.', flags: MessageFlags.Ephemeral });
        }
        const status = interaction.options.getString('status', true);
        if (status !== 'remove' && !Object.hasOwn(STATUS_EMOJI, status)) {
            return interaction.reply({ content: 'Invalid report status.', flags: MessageFlags.Ephemeral });
        }
        const name = getStatusName(thread.name, status);
        if (name.length > 100) {
            return interaction.reply({ content: 'The status cannot be added without exceeding the 100-character thread name limit. The title was not changed.', flags: MessageFlags.Ephemeral });
        }
        if (name === thread.name) {
            return interaction.reply({ content: status === 'remove' ? 'This ticket has no status to remove.' : 'This ticket already has that status.', flags: MessageFlags.Ephemeral });
        }
        try {
            await thread.setName(name, `Report status changed by ${interaction.user.id}`);
        } catch (error) {
            console.error(`Failed to update report status for thread ${thread.id}:`, error);
            return interaction.reply({ content: 'I could not update the ticket title. Check my Manage Threads permission and try again.', flags: MessageFlags.Ephemeral });
        }
        return interaction.reply({
            content: status === 'remove' ? 'Ticket status removed.' : `Ticket status set to ${STATUS_EMOJI[status]}.`,
            flags: MessageFlags.Ephemeral
        });
    },
    getStatusName
};
