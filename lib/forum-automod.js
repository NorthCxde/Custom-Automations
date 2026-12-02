const { ChannelType, EmbedBuilder, PermissionsBitField } = require('discord.js');

const FORUM_ID = '1483292924673523815';
const inProgress = new Set();
const processed = new Set();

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

async function sendForumLog(thread, member, rule, word) {
    if (!rule.logChannelId) return;
    const serverUsername = String(member.displayName || member.user.username || member.user.tag);
    const embed = new EmbedBuilder()
        .setColor(0xED4245)
        .setTitle('Forum Automod Ban')
        .setDescription(`Permanently banned <@${member.id}> for suspected blackmarketing.`)
        .addFields(
            { name: 'Server Username', value: serverUsername.slice(0, 1024) },
            { name: 'Post Title', value: String(thread.name).slice(0, 1024) },
            { name: 'Matched Word', value: word.slice(0, 1024) }
        )
        .setFooter({ text: `Discord ID: ${member.id}` })
        .setTimestamp();
    try {
        const robloxId = await lookupRobloxId(serverUsername);
        if (robloxId) embed.spliceFields(1, 0, { name: 'Roblox User ID', value: robloxId });
    } catch (error) {
        console.error(`Forum AutoMod Roblox lookup failed for user ${member.id}:`, error);
        embed.spliceFields(1, 0, { name: 'Roblox User ID', value: 'Lookup failed' });
    }
    const channel = thread.guild.channels.cache.get(rule.logChannelId)
        || await thread.guild.channels.fetch(rule.logChannelId);
    if (!channel?.isTextBased() || typeof channel.send !== 'function') {
        throw new Error(`Forum AutoMod log channel ${rule.logChannelId} is not writable`);
    }
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function handleForumPost(client, thread, newlyCreated) {
    if (newlyCreated !== true || thread?.parentId !== FORUM_ID
        || !thread.guild || !thread.ownerId || !thread.id || processed.has(thread.id) || inProgress.has(thread.id)) return;
    const rule = client.getAutomodRules(thread.guild.id).find(entry => entry.type === 'forum_automod' && entry.enabled
        && findBlockedWord(thread.name, entry.trigger));
    if (!rule) return;
    const ownerKey = `${thread.guild.id}:${thread.ownerId}`;
    if (inProgress.has(ownerKey)) return;
    inProgress.add(thread.id);
    inProgress.add(ownerKey);
    try {
        const parent = thread.parent || await thread.guild.channels.fetch(thread.parentId);
        if (parent?.type !== ChannelType.GuildForum) return;
        const member = await thread.guild.members.fetch({ user: thread.ownerId, force: true });
        if (member.user?.bot || member.permissions.has(PermissionsBitField.Flags.Administrator)
            || client.hardcodedAdmins?.has(member.id)) return;
        const roles = member.roles.cache;
        if ((rule.allowedChannelIds || []).length && !rule.allowedChannelIds.includes(FORUM_ID)) return;
        if ((rule.ignoredRoleIds || []).some(id => roles.has(id))
            || (rule.ignoredUserIds || []).includes(member.id)
            || (rule.ignoredChannelIds || []).includes(FORUM_ID)) return;
        const allowedRoles = rule.allowedRoleIds || [];
        const allowedUsers = rule.allowedUserIds || [];
        if ((allowedRoles.length || allowedUsers.length)
            && !allowedRoles.some(id => roles.has(id)) && !allowedUsers.includes(member.id)) return;
        if (!member.bannable) throw new Error(`Member ${member.id} is not bannable`);
        const word = findBlockedWord(thread.name, rule.trigger);
        const reason = `Forum AutoMod: suspected blackmarketing (title matched "${word}")`;
        await member.ban({ reason });
        processed.add(thread.id);
        if (processed.size > 10000) processed.delete(processed.values().next().value);
        try {
            client.addModLog(thread.guild.id, {
                action: 'Ban', userId: member.id, userTag: member.user.tag,
                moderatorId: client.user?.id || '0', moderatorTag: client.user?.tag || 'AutoMod',
                reason, timestamp: new Date().toISOString(), infractionRule: 'automod',
                infractionRuleLabel: 'Forum AutoMod', skipLinkedPropagation: true
            });
        } catch (error) {
            console.error(`Forum AutoMod could not save ban log for ${member.id}:`, error);
        }
        try {
            await member.send(`You were permanently banned from ${thread.guild.name} for suspected blackmarketing.`);
        } catch (error) {
            console.error(`Forum AutoMod could not DM banned user ${member.id}:`, error);
        }
        try {
            await sendForumLog(thread, member, rule, word);
        } catch (error) {
            console.error(`Forum AutoMod could not send log for ${member.id}:`, error);
        }
        console.log(`Forum AutoMod banned user ${member.id} for forum post ${thread.id}.`);
    } catch (error) {
        console.error(`Forum AutoMod failed to process forum post ${thread.id}:`, error);
    } finally {
        inProgress.delete(thread.id);
        inProgress.delete(ownerKey);
    }
}

module.exports = { FORUM_ID, findBlockedWord, handleForumPost };
