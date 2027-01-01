const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const performance = require('./performance');

module.exports = {
    name: 'adminperformance',
    data: new SlashCommandBuilder()
        .setName('adminperformance')
        .setDescription('View a moderator\'s performance.')
        .addUserOption(option => option.setName('moderator').setDescription('Moderator to view').setRequired(true)),
    async executeInteraction({ client, interaction }) {
        if (!interaction.guild || !client.hardcodedAdmins?.has(interaction.user.id)) {
            return interaction.reply({ content: 'Only bot admins can use this command in a server.', flags: MessageFlags.Ephemeral });
        }
        const moderator = interaction.options.getUser('moderator', true);
        return performance.replyForModerator({ client, interaction }, moderator, true);
    }
};
