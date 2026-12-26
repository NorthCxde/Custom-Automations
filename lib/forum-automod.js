const {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder,
    PermissionsBitField, inlineCode
} = require('discord.js');

const FORUM_ID = '1483292924673523815';
const TBD_FORUM_ID = '1586251870375247912';
const FORUM_LABELS = {
    [FORUM_ID]: 'CM Trading Forum',
    [TBD_FORUM_ID]: 'TBD Trading Forum'
};
const RESTRICTION_ROLE_ID = '1483285097015673024';
const ALERT_ROLE_ID = '1586255921212956764';
const REVOKE_PREFIX = 'forum_automod_revoke:';
const inProgress = new Set();
const processed = new Set();
const revoking = new Set();

function findBlockedWord(title, trigger) {
    const words = String(title || '').toLocaleLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];
    return String(trigger || '').split(/[,\n]+/).map(word => word.trim().toLocaleLowerCase())
        .find(word => word && words.includes(word)) || null;
}

async function lookupRobloxId(username) {
    const response = await fetch('https://users.roblox.com/v1/usernames/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames: [username], excludeBannedUsers: false }),
        signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error(`Roblox username lookup returned HTTP ${response.status}`);
    const result = await response.json();
    if (!Array.isArray(result?.data)) throw new Error('Invalid Roblox username lookup response');
    const match = result.data.find(item => String(item.requestedUsername || '').toLowerCase() === username.toLowerCase());
    if (!match) return null;
    if (!Number.isSafeInteger(match.id) || match.id <= 0) throw new Error('Invalid Roblox user ID');
    return String(match.id);
}

async function sendForumLog(thread, member, rule, word, deleted, restricted) {
    if (!rule.logChannelId) return;
    const serverUsername = String(member.displayName || member.user.username || member.user.tag);
    const embed = new EmbedBuilder()
        .setColor(0xED4245)
        .setTitle('Forum Automod Action')
        .setDescription(restricted
            ? `<@${member.id}> was banned from creating posts for suspected blackmarketing.`
            : `Failed to restrict <@${member.id}> from creating posts for suspected blackmarketing.`)
        .addFields(
            { name: 'Server Username', value: inlineCode(serverUsername.slice(0, 1022)) },
            { name: 'Forum', value: FORUM_LABELS[thread.parentId] },
            { name: 'Post Title', value: inlineCode(String(thread.name).slice(0, 1022)) },
            { name: 'Matched Word', value: inlineCode(word.slice(0, 1022)) },
            { name: 'Post Deletion', value: deleted ? 'Deleted' : 'Failed - check bot logs' },
            { name: 'Posting Restriction', value: restricted ? 'Active' : 'Failed - check bot logs' }
        )
        .setFooter({ text: `Discord ID: ${member.id}` })
        .setTimestamp();
    try {
        const robloxId = await lookupRobloxId(serverUsername);
        if (robloxId) embed.spliceFields(1, 0, { name: 'Roblox User ID', value: inlineCode(robloxId) });
    } catch (error) {
        console.error(`Forum AutoMod Roblox lookup failed for user ${member.id}:`, error);
        embed.spliceFields(1, 0, { name: 'Roblox User ID', value: 'Lookup failed' });
    }
    const channel = thread.guild.channels.cache.get(rule.logChannelId)
        || await thread.guild.channels.fetch(rule.logChannelId);
    if (!channel?.isTextBased() || typeof channel.send !== 'function') {
        throw new Error(`Forum AutoMod log channel ${rule.logChannelId} is not writable`);
    }
    const components = restricted ? [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${REVOKE_PREFIX}${member.id}`)
            .setLabel('Revoke Action').setStyle(ButtonStyle.Danger)
    )] : [];
    await channel.send({
        content: `<@&${ALERT_ROLE_ID}>`,
        embeds: [embed],
        components,
        allowedMentions: { parse: [], roles: [ALERT_ROLE_ID] }
    });
}

async function handleForumRevoke(client, interaction) {
    if (!interaction.guild) {
        return interaction.reply({ content: 'This action must be used in a server.', ephemeral: true });
    }
    if (!client.isManuallyAddedModerator(interaction.user.id)) {
        return interaction.reply({ content: 'Only manually added moderators and bot admins can revoke this action.', ephemeral: true });
    }
    const userId = interaction.customId.slice(REVOKE_PREFIX.length);
    if (!/^\d{17,20}$/.test(userId)) {
        return interaction.reply({ content: 'Invalid user on this button.', ephemeral: true });
    }
    const key = `${interaction.guild.id}:${userId}`;
    if (revoking.has(key)) {
        return interaction.reply({ content: 'A revocation for this user is already in progress.', ephemeral: true });
    }
    revoking.add(key);
    try {
        await interaction.deferReply({ ephemeral: true });
        const member = await interaction.guild.members.fetch({ user: userId, force: true });
        const hadRole = member.roles.cache.has(RESTRICTION_ROLE_ID);
        if (hadRole) {
            await member.roles.remove(RESTRICTION_ROLE_ID, `Forum Automod restriction revoked by ${interaction.user.tag} (${interaction.user.id})`);
        }
        try {
            const embed = EmbedBuilder.from(interaction.message.embeds[0]);
            const fields = embed.data.fields || [];
            const statusIndex = fields.findIndex(field => field.name === 'Posting Restriction');
            if (statusIndex !== -1) {
                embed.spliceFields(statusIndex, 1, {
                    name: 'Posting Restriction',
                    value: hadRole ? `Revoked by <@${interaction.user.id}>` : 'Role was already removed'
                });
            }
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`${REVOKE_PREFIX}${userId}`)
                    .setLabel('Action Revoked').setStyle(ButtonStyle.Secondary).setDisabled(true)
            );
            await interaction.message.edit({ embeds: [embed], components: [row], allowedMentions: { parse: [] } });
        } catch (error) {
            console.error(`Forum AutoMod could not update revocation log for ${userId}:`, error);
            return interaction.editReply({ content: 'The role is removed, but the log message could not be updated. Check bot logs.' });
        }
        return interaction.editReply({ content: hadRole ? 'Posting restriction revoked.' : 'The restriction role was already removed.' });
    } catch (error) {
        console.error(`Forum AutoMod could not revoke restriction for ${userId}:`, error);
        if (interaction.deferred) return interaction.editReply({ content: 'Could not revoke the restriction. Check bot permissions and logs.' });
        throw error;
    } finally {
        revoking.delete(key);
    }
}

async function handleForumPost(client, thread, newlyCreated) {
    if (newlyCreated !== true || !Object.hasOwn(FORUM_LABELS, thread?.parentId)
        || !thread.guild || !thread.ownerId || !thread.id || processed.has(thread.id) || inProgress.has(thread.id)) return;
    const rule = client.getAutomodRules(thread.guild.id).find(entry => entry.type === 'forum_automod' && entry.enabled
        && findBlockedWord(thread.name, entry.trigger));
    if (!rule) return;
    inProgress.add(thread.id);
    try {
        const parent = thread.parent || await thread.guild.channels.fetch(thread.parentId);
        if (parent?.type !== ChannelType.GuildForum) return;
        const member = await thread.guild.members.fetch({ user: thread.ownerId, force: true });
        if (member.user?.bot || member.permissions.has(PermissionsBitField.Flags.Administrator)
            || client.hardcodedAdmins?.has(member.id)) return;
        const roles = member.roles.cache;
        const allowedChannels = rule.allowedChannelIds || [];
        // Existing default rules only listed the original forum; include the new forum without rewriting them.
        const legacyDefault = allowedChannels.length === 1 && allowedChannels[0] === FORUM_ID;
        if (allowedChannels.length && !allowedChannels.includes(thread.parentId)
            && !(legacyDefault && thread.parentId === TBD_FORUM_ID)) return;
        if ((rule.ignoredRoleIds || []).some(id => roles.has(id))
            || (rule.ignoredUserIds || []).includes(member.id)
            || (rule.ignoredChannelIds || []).includes(thread.parentId)) return;
        const allowedRoles = rule.allowedRoleIds || [];
        const allowedUsers = rule.allowedUserIds || [];
        if ((allowedRoles.length || allowedUsers.length)
            && !allowedRoles.some(id => roles.has(id)) && !allowedUsers.includes(member.id)) return;
        const word = findBlockedWord(thread.name, rule.trigger);
        const reason = `Forum AutoMod: suspected blackmarketing (title matched "${word}")`;
        let restricted = false;
        let deleted = false;
        try {
            await member.roles.add(RESTRICTION_ROLE_ID, reason);
            restricted = true;
        } catch (error) {
            console.error(`Forum AutoMod could not apply restriction to ${member.id}:`, error);
        }
        try {
            await thread.delete(reason);
            deleted = true;
        } catch (error) {
            console.error(`Forum AutoMod could not delete post ${thread.id}:`, error);
        }
        processed.add(thread.id);
        if (processed.size > 10000) processed.delete(processed.values().next().value);
        if (restricted || deleted) {
            try {
                client.addModLog(thread.guild.id, {
                    action: restricted ? 'Forum Restriction' : 'Forum Post Deletion',
                    userId: member.id, userTag: member.user.tag,
                    moderatorId: client.user?.id || '0', moderatorTag: client.user?.tag || 'AutoMod',
                    reason, timestamp: new Date().toISOString(), infractionRule: 'automod',
                    infractionRuleLabel: 'Forum AutoMod', skipLinkedPropagation: true
                });
            } catch (error) {
                console.error(`Forum AutoMod could not save moderation log for ${member.id}:`, error);
            }
        }
        if (restricted) {
            try {
                await member.send(`You were restricted from creating posts in ${thread.guild.name} for suspected blackmarketing.`);
            } catch (error) {
                console.error(`Forum AutoMod could not DM restricted user ${member.id}:`, error);
            }
        }
        try {
            await sendForumLog(thread, member, rule, word, deleted, restricted);
        } catch (error) {
            console.error(`Forum AutoMod could not send log for ${member.id}:`, error);
        }
        console.log(`Forum AutoMod processed post ${thread.id}: deleted=${deleted}, restricted=${restricted}.`);
    } catch (error) {
        console.error(`Forum AutoMod failed to process forum post ${thread.id}:`, error);
    } finally {
        inProgress.delete(thread.id);
    }
}

module.exports = { FORUM_ID, TBD_FORUM_ID, RESTRICTION_ROLE_ID, REVOKE_PREFIX, findBlockedWord, handleForumPost, handleForumRevoke };
