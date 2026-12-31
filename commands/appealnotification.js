const {
    SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
    ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, EmbedBuilder
} = require('discord.js');
const { findTicketOpenerId } = require('../lib/duplicate-report');

const LOG_CHANNEL_ID = '1553170746539516075';
const APPEALS_PARENT_ID = '1406849439104106677';
const TICKET_BOT_ID = '1325579039888511056';
const DRAFT_TTL = 10 * 60 * 1000;
const drafts = new Map();

async function forEachPage(manager, visit) {
    let before;
    for (;;) {
        const messages = await manager.fetch({ limit: 100, ...(before ? { before } : {}) });
        if (!messages.size) return;
        const ordered = [...messages.values()].sort((a, b) => BigInt(a.id) > BigInt(b.id) ? -1 : BigInt(a.id) < BigInt(b.id) ? 1 : 0);
        await visit(ordered);
        const oldest = ordered[ordered.length - 1].id;
        if (before && BigInt(oldest) >= BigInt(before)) throw new Error('Message pagination did not advance.');
        if (messages.size < 100) return;
        before = oldest;
    }
}

function logEntry(message, botId) {
    if (message.author?.id !== botId) return null;
    for (const embed of message.embeds || []) {
        const match = /^appeal-thread:(\d{17,20})$/.exec(embed.footer?.text || '');
        if (!match) continue;
        const status = (embed.fields || []).find(field => field.name === 'Status')?.value || '';
        if (/pending/i.test(status)) return { threadId: match[1], status: 'pending' };
        if (/resolved/i.test(status)) return { threadId: match[1], status: 'resolved' };
    }
    return null;
}

async function findOpener(thread) {
    let opener = null;
    await forEachPage(thread.messages, messages => {
        const found = findTicketOpenerId(new Map(messages.map(message => [message.id, message])), TICKET_BOT_ID);
        if (found) opener = found;
    });
    return opener;
}

async function getLogChannel(client, guildId) {
    const channel = await client.channels.fetch(LOG_CHANNEL_ID);
    if (!channel || channel.guildId !== guildId || !channel.messages?.fetch) {
        throw new Error('Appeals log channel is unavailable in this server.');
    }
    return channel;
}

async function findTargets(client, guild, ping) {
    const logChannel = await getLogChannel(client, guild.id);
    const entries = new Map();
    await forEachPage(logChannel.messages, messages => {
        for (const message of messages) {
            const entry = logEntry(message, client.user.id);
            if (!entry) continue;
            const current = entries.get(entry.threadId) || { pending: [], resolved: false };
            if (entry.status === 'resolved') current.resolved = true;
            else current.pending.push(message.id);
            entries.set(entry.threadId, current);
        }
    });
    const targets = [];
    const failures = [];
    for (const [threadId, entry] of entries) {
        if (entry.resolved || !entry.pending.length) continue;
        try {
            const thread = await guild.channels.fetch(threadId, { force: true });
            if (!thread?.isThread?.() || thread.parentId !== APPEALS_PARENT_ID) {
                throw new Error('Appeal thread is unavailable or has an unexpected parent.');
            }
            if (thread.archived || thread.locked) continue;
            const openerId = ping ? await findOpener(thread) : null;
            if (ping && !openerId) throw new Error('Could not identify the appeal opener.');
            targets.push({ threadId, logIds: entry.pending, openerId });
        } catch (error) {
            console.error(`Appeal notification could not inspect thread ${threadId}:`, error);
            failures.push(threadId);
        }
    }
    return { targets, failures };
}

function isAdmin(client, interaction) {
    return Boolean(interaction.guild && client.hardcodedAdmins?.has(interaction.user.id));
}

module.exports = {
    name: 'appealnotification',
    data: new SlashCommandBuilder().setName('appealnotification')
        .setDescription('Notify unresolved filtered appeal threads.')
        .addBooleanOption(option => option.setName('ping').setDescription('Ping each appeal opener').setRequired(true)),
    async executeInteraction({ client, interaction }) {
        if (!isAdmin(client, interaction)) {
            return interaction.reply({ content: 'Only bot admins can use this command in a server.', flags: MessageFlags.Ephemeral });
        }
        const ping = interaction.options.getBoolean('ping', true);
        const input = new TextInputBuilder().setCustomId('message').setLabel('Message to filtered appeals')
            .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1900);
        return interaction.showModal(new ModalBuilder().setCustomId(`appealnotification_modal:${interaction.user.id}:${ping ? '1' : '0'}`)
            .setTitle('Appeal notification').addComponents(new ActionRowBuilder().addComponents(input)));
    },
    async handleModalSubmit({ client, interaction }) {
        if (!isAdmin(client, interaction)) {
            return interaction.reply({ content: 'Only bot admins can use this action in a server.', flags: MessageFlags.Ephemeral });
        }
        const [, owner, rawPing] = interaction.customId.split(':');
        if (owner !== interaction.user.id || !['0', '1'].includes(rawPing)) {
            return interaction.reply({ content: 'This notification form is invalid or belongs to another user.', flags: MessageFlags.Ephemeral });
        }
        const message = interaction.fields.getTextInputValue('message').trim();
        if (!message || message.length > 1900) {
            return interaction.reply({ content: 'Enter a message of at most 1900 characters.', flags: MessageFlags.Ephemeral });
        }
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        let result;
        try {
            result = await findTargets(client, interaction.guild, rawPing === '1');
        } catch (error) {
            console.error('Failed to scan appeal notification logs:', error);
            return interaction.editReply('Could not scan the appeals log. Nothing was sent; check the bot logs and channel permissions.');
        }
        const skipped = result.failures.length ? `\nCould not inspect ${result.failures.length} appeal(s): ${result.failures.slice(0, 20).join(', ')}${result.failures.length > 20 ? ' (see bot logs for all)' : ''}.` : '';
        if (!result.targets.length) return interaction.editReply(`No eligible unresolved filtered appeals found.${skipped}`);
        for (const [id, draft] of drafts) if (draft.expiresAt <= Date.now()) drafts.delete(id);
        drafts.set(interaction.id, {
            owner, guildId: interaction.guildId, message, targets: result.targets,
            expiresAt: Date.now() + DRAFT_TTL
        });
        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`appealnotification_confirm:${interaction.id}`).setLabel('Send notifications').setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId(`appealnotification_cancel:${interaction.id}`).setLabel('Cancel').setStyle(ButtonStyle.Secondary)
        );
        return interaction.editReply({
            content: `Send to **${result.targets.length}** unresolved filtered appeal(s)? Ping: **${rawPing === '1' ? 'Yes' : 'No'}**.${skipped}`,
            embeds: [new EmbedBuilder().setTitle('Notification preview').setDescription(message)],
            components: [row], allowedMentions: { parse: [] }
        });
    },
    async handleButton({ client, interaction }) {
        if (!isAdmin(client, interaction)) {
            return interaction.reply({ content: 'Only bot admins can use this action in a server.', flags: MessageFlags.Ephemeral });
        }
        const [action, id] = interaction.customId.split(':');
        const draft = drafts.get(id);
        if (!draft || draft.expiresAt <= Date.now() || draft.owner !== interaction.user.id || draft.guildId !== interaction.guildId) {
            if (draft && draft.expiresAt <= Date.now()) drafts.delete(id);
            return interaction.reply({ content: 'This notification expired or belongs to another user or server.', flags: MessageFlags.Ephemeral });
        }
        if (action !== 'appealnotification_confirm' && action !== 'appealnotification_cancel') return false;
        drafts.delete(id);
        if (action === 'appealnotification_cancel') return interaction.update({ content: 'Notification cancelled. Nothing was sent.', embeds: [], components: [] });
        await interaction.update({ content: 'Sending appeal notifications...', embeds: [], components: [], allowedMentions: { parse: [] } });
        let logChannel;
        try {
            logChannel = await getLogChannel(client, interaction.guildId);
        } catch (error) {
            console.error('Failed to access appeal notification logs:', error);
            return interaction.editReply('Could not access the appeals log. Nothing was sent.');
        }
        let sent = 0;
        let skipped = 0;
        const failed = [];
        for (const target of draft.targets) {
            try {
                let pending = false;
                let resolved = false;
                for (const logId of target.logIds) {
                    const log = await logChannel.messages.fetch({ message: logId, force: true });
                    const entry = logEntry(log, client.user.id);
                    if (!entry || entry.threadId !== target.threadId) throw new Error('Appeal log no longer matches.');
                    if (entry.status === 'resolved') resolved = true;
                    if (entry.status === 'pending') pending = true;
                }
                const thread = await interaction.guild.channels.fetch(target.threadId, { force: true });
                if (!thread?.isThread?.() || thread.parentId !== APPEALS_PARENT_ID) throw new Error('Appeal thread is unavailable or has an unexpected parent.');
                if (resolved || !pending || thread.archived || thread.locked) {
                    skipped++;
                    continue;
                }
                await thread.send({
                    content: target.openerId ? `<@${target.openerId}>\n${draft.message}` : draft.message,
                    allowedMentions: { parse: [], users: target.openerId ? [target.openerId] : [] }
                });
                sent++;
            } catch (error) {
                console.error(`Appeal notification failed for thread ${target.threadId}:`, error);
                failed.push(target.threadId);
            }
        }
        return interaction.editReply(`Sent: ${sent}. Skipped because resolved or closed: ${skipped}. Failed: ${failed.length}${failed.length ? ` (${failed.slice(0, 20).join(', ')}${failed.length > 20 ? '; see bot logs for all' : ''})` : ''}.`);
    },
    findTargets,
    findOpener,
    logEntry
};
