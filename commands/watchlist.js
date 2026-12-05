const {
    SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder,
    ButtonStyle, StringSelectMenuBuilder, MessageFlags
} = require('discord.js');

const PAGE_SIZE = 10;

function buildPayload(client, page = 0, notice = null) {
    const entries = client.watchlist.list();
    const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
    page = Math.max(0, Math.min(page, pages - 1));
    const current = entries.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const embed = new EmbedBuilder().setColor(0x36393f).setTitle('Watchlist')
        .setDescription(current.length
            ? current.map(entry => `• [${entry.username}](https://www.roblox.com/users/${entry.id}/profile) · \`${entry.id}\` · <t:${Math.floor(Date.parse(entry.addedAt) / 1000)}:F>`).join('\n')
            : 'No users on the watchlist.')
        .setFooter({ text: `Page ${page + 1}/${pages} · ${entries.length} users` });
    const components = [];
    if (current.length) {
        components.push(new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder().setCustomId(`watchlist_remove:${page}`)
                .setPlaceholder('Remove a user from the watchlist')
                .addOptions(current.map(entry => ({ label: entry.username, description: entry.id, value: entry.id })))
        ));
    }
    if (pages > 1) {
        components.push(new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`watchlist_page:${page - 1}`).setLabel('Previous')
                .setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
            new ButtonBuilder().setCustomId(`watchlist_page:${page + 1}`).setLabel('Next')
                .setStyle(ButtonStyle.Secondary).setDisabled(page === pages - 1)
        ));
    }
    return { content: notice, embeds: [embed], components };
}

module.exports = {
    name: 'watchlist',
    data: new SlashCommandBuilder().setName('watchlist').setDescription('View and remove watchlisted Roblox users.'),
    async executeInteraction({ client, interaction }) {
        if (!client.hardcodedAdmins.has(interaction.user.id)) {
            return interaction.reply({ content: 'Only bot admins can use the watchlist.', flags: MessageFlags.Ephemeral });
        }
        return interaction.reply({ ...buildPayload(client), flags: MessageFlags.Ephemeral });
    },
    async handleInteraction({ client, interaction }) {
        if (!client.hardcodedAdmins.has(interaction.user.id)) {
            return interaction.reply({ content: 'Only bot admins can use the watchlist.', flags: MessageFlags.Ephemeral });
        }
        const [action, rawPage] = interaction.customId.split(':');
        const page = Number(rawPage);
        if (!Number.isSafeInteger(page) || page < 0) {
            return interaction.reply({ content: 'Invalid watchlist page.', flags: MessageFlags.Ephemeral });
        }
        if (action === 'watchlist_remove') {
            const id = interaction.values?.[0];
            if (!/^\d+$/.test(id || '')) {
                return interaction.reply({ content: 'Invalid Roblox user.', flags: MessageFlags.Ephemeral });
            }
            const removed = client.watchlist.remove(id);
            return interaction.update(buildPayload(client, page, removed ? `Removed ${id} from the watchlist.` : 'That user is no longer on the watchlist.'));
        }
        return interaction.update(buildPayload(client, page));
    },
    buildPayload
};
