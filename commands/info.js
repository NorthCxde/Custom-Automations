const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlags,
    escapeMarkdown
} = require('discord.js');
const { randomUUID } = require('node:crypto');
const { requiresWatchlistReview } = require('../lib/watchlist');

const ROBLOX_USERS_API = 'https://users.roblox.com/v1';
const ROBLOX_PEOPLE_SEARCH_API = 'https://apis.roblox.com/search-api/omni-search';
const ROBLOX_THUMBNAILS_API = 'https://thumbnails.roblox.com/v1';
const ROBLOX_INVENTORY_API = 'https://inventory.roblox.com/v1';
const TRELLO_BOARD_ID = 'QpzzqyE8';
const TRELLO_LIST_NAMES = ['Blacklist', 'TB Duels Blacklist'];
const TIMEBOMB_BADGE_ID = '2142457718';
const CUSTOM_MINIGAMES_BADGE_ID = '2124646244';
const SEARCH_PAGE_SIZE = 15;
const SEARCH_MAX_RESULTS = 150;

async function fetchJson(url, options = {}) {
    const response = await fetch(url, options);
    if (!response.ok) {
        throw new Error(`Roblox request failed with status ${response.status}`);
    }
    return response.json();
}

async function resolveUser(input) {
    const value = String(input || '').trim();
    if (!value) throw new Error('A Roblox username or user ID is required.');

    const isNumeric = /^\d+$/.test(value);

    if (isNumeric) {
        try {
            const usernameResult = await fetchJson(`${ROBLOX_USERS_API}/usernames/users`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ usernames: [value], excludeBannedUsers: false })
            });

            const usernameMatch = usernameResult?.data?.find(user =>
                typeof user?.name === 'string' && user.name.toLowerCase() === value.toLowerCase()
            );

            if (usernameMatch?.id) {
                return fetchJson(`${ROBLOX_USERS_API}/users/${usernameMatch.id}`);
            }
        } catch (error) {
            // Fall through to numeric ID lookup if the username endpoint rejects the input.
        }

        return fetchJson(`${ROBLOX_USERS_API}/users/${value}`);
    }

    const result = await fetchJson(`${ROBLOX_USERS_API}/usernames/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames: [value], excludeBannedUsers: false })
    });

    const user = result?.data?.[0];
    if (!user?.id) throw new Error(`No Roblox user was found for \\"${value}\\".`);
    return fetchJson(`${ROBLOX_USERS_API}/users/${user.id}`);
}

async function fetchAvatarUrl(userId) {
    const result = await fetchJson(
        `${ROBLOX_THUMBNAILS_API}/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=true`
    );
    return result?.data?.[0]?.imageUrl || null;
}

async function fetchInventoryPrivacy(userId) {
    try {
        const result = await fetchJson(`${ROBLOX_INVENTORY_API}/users/${userId}/can-view-inventory`);
        return result?.canView === true;
    } catch {
        return false;
    }
}

async function fetchBadgeOwnership(userId, badgeId, options = {}) {
    const response = await fetch(`${ROBLOX_INVENTORY_API}/users/${userId}/items/Badge/${badgeId}`, options);
    if (!response.ok) {
        throw Object.assign(new Error(`Roblox badge check failed with status ${response.status}`), { status: response.status });
    }
    const result = await response.json();
    if (!Array.isArray(result.data)) throw new Error('Roblox returned invalid badge-ownership results');
    return result.data.some(item => String(item.id) === badgeId);
}

async function fetchAssetOwnership(userId, assetId, options = {}) {
    const response = await fetch(`${ROBLOX_INVENTORY_API}/users/${userId}/items/Asset/${assetId}/is-owned`, options);
    if (!response.ok) {
        throw Object.assign(new Error(`Roblox item check failed with status ${response.status}`), { status: response.status });
    }
    const result = await response.json();
    if (typeof result !== 'boolean') throw new Error('Roblox returned an invalid item-ownership result');
    return result;
}

async function ownsBadge(userId, badgeId) {
    try {
        return await fetchBadgeOwnership(userId, badgeId);
    } catch {
        return false;
    }
}

async function fetchGameActivity(userId) {
    const canViewInventory = await fetchInventoryPrivacy(userId);
    if (!canViewInventory) return '🔒 Inventory is private';

    const [hasTimebombBadge, hasCustomMinigamesBadge] = await Promise.all([
        ownsBadge(userId, TIMEBOMB_BADGE_ID),
        ownsBadge(userId, CUSTOM_MINIGAMES_BADGE_ID)
    ]);

    const history = [];
    if (hasTimebombBadge) history.push('✅ Has played Timebomb Duels');
    if (hasCustomMinigamesBadge) history.push('✅ Has played Custom Minigames');
    return history.length ? history.join('\n') : '❌ No game history';
}

async function fetchExistingTrelloCards(userId, discordUserId, { requireCredentials = false } = {}) {
    const { getEffectiveCredentials } = require('./trelloCredentials');
    const credentials = getEffectiveCredentials(discordUserId);
    if (!credentials) {
        if (requireCredentials) throw new Error('Registered Trello credentials are required to check blacklist status.');
        return [];
    }

    const cards = await fetchTrelloBlacklistSnapshot(credentials);
    return cards.filter(card => card.userId === String(userId))
        .map(({ userId: _userId, ...card }) => card);
}

async function fetchTrelloBlacklistSnapshot(credentials) {
    const auth = new URLSearchParams({ key: credentials.key, token: credentials.token });
    const listsResponse = await fetch(`https://api.trello.com/1/boards/${TRELLO_BOARD_ID}/lists?fields=id,name&${auth}`, {
        signal: AbortSignal.timeout(30000)
    });
    if (!listsResponse.ok) throw new Error(`Trello list lookup failed with status ${listsResponse.status}`);

    const lists = await listsResponse.json();
    const matchingCards = [];
    for (const listName of TRELLO_LIST_NAMES) {
        const list = lists.find(entry => String(entry.name || '').trim().toLowerCase() === listName.toLowerCase());
        if (!list) continue;

        const cardsResponse = await fetch(`https://api.trello.com/1/lists/${list.id}/cards?fields=id,name,shortUrl,url,due&${auth}`, {
            signal: AbortSignal.timeout(30000)
        });
        if (!cardsResponse.ok) throw new Error(`Trello card lookup failed with status ${cardsResponse.status}`);

        const cards = await cardsResponse.json();
        for (const card of cards) {
            const url = String(card.shortUrl || card.url || '').trim();
            if (url) matchingCards.push({
                userId: String(card.name || '').trim(),
                id: String(card.id || ''),
                listName,
                url,
                due: card.due || null
            });
        }
    }

    return matchingCards;
}

function formatCreatedDate(value) {
    const timestamp = Math.floor(new Date(value).getTime() / 1000);
    if (!Number.isFinite(timestamp)) return 'Unknown';
    return `<t:${timestamp}:F>`;
}

function formatDescription(description) {
    const text = String(description || '').trim();
    if (!text) return '• None';
    if (text.length <= 100) return text;
    return `${text.slice(0, 100)}...`;
}

function formatDueCountdown(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const timestamp = Math.floor(date.getTime() / 1000);
    return `Ends <t:${timestamp}:R>`;
}

function buildInfoEmbed(user, avatarUrl, gameActivity, trelloCards = [], {
    showTrelloCards = true, status = null, watchlistEntry = null, automatic = false
} = {}) {
    const username = String(user.name || 'Unknown');
    const displayName = String(user.displayName || '').trim();
    const titleName = displayName && displayName !== username ? `${displayName} (@${username})` : username;
    const userId = String(user.id);
    const profileUrl = `https://www.roblox.com/users/${userId}/profile`;
    const profileDescription = formatDescription(user.description);
    const gameNameMap = {
        blacklist: 'Custom Minigames',
        'tb duels blacklist': 'Timebomb Duels'
    };
    const trelloCardLines = trelloCards.length
        ? trelloCards.map(card => {
            const gameName = gameNameMap[String(card.listName || '').trim().toLowerCase()] || card.listName;
            const dueDate = formatDueCountdown(card.due);
            return `• [${gameName}](${card.url})${dueDate ? ` (${dueDate})` : ''}`;
        }).join('\n')
        : '• None';
    const usernameLink = `[${username}](${profileUrl})`;
    const embedDescription = [
        '**Roblox Information**',
        `${usernameLink} (${userId})`,
        '',
        '**Account Created**',
        formatCreatedDate(user.created),
        '',
        '**Description**',
        profileDescription,
        '',
        '**Game Activity**',
        gameActivity,
        ...(status ? ['', '**Status**', status] : [])
    ].join('\n');

    const description = showTrelloCards
        ? `${embedDescription}\n\n**Trello Cards**\n${trelloCardLines}`
        : embedDescription;

    const embed = new EmbedBuilder()
        .setColor(0x36393f)
        .setTitle(titleName)
        .setThumbnail(avatarUrl || null)
        .setDescription(description);
    setWatchlistNotice(embed, watchlistEntry, automatic);

    return embed;
}

function setWatchlistNotice(embed, entry, automatic = false) {
    const fields = (embed.data.fields || []).filter(field =>
        field.name !== '🚨User Is On Watchlist' && !(field.name === '\u200b' && field.value === '\u200b'));
    embed.setFields(fields);
    const marker = '\n\n**🚨User Is On Watchlist**\n';
    const description = embed.data.description || '';
    const index = description.indexOf(marker);
    const base = index === -1 ? description : description.slice(0, index);
    embed.setDescription(base);
    if (!entry) return embed;
    const timestamp = Math.floor(new Date(entry.addedAt).getTime() / 1000);
    return embed.setDescription(`${base}${marker}Added <t:${timestamp}:F>${entry.note ? `\n${entry.note}` : ''}${automatic && requiresWatchlistReview(entry) ? '\n• Let a higher up handle this ticket' : ''}`);
}

async function fetchInfoData(userId, discordUserId, options = {}) {
    const user = await fetchJson(`${ROBLOX_USERS_API}/users/${userId}`);
    const [avatarUrl, gameActivity, trelloCards] = await Promise.all([
        fetchAvatarUrl(user.id),
        fetchGameActivity(user.id),
        fetchExistingTrelloCards(user.id, discordUserId, options)
    ]);
    return { user, avatarUrl, gameActivity, trelloCards };
}

function getWatchlistPermissions(client, interaction) {
    const watchlistAdmin = Boolean(interaction && client.hardcodedAdmins.has(interaction.user.id));
    const configured = interaction?.guildId && client.getAllowedRoleIds?.(interaction.guildId) != null;
    const watchlistModerator = Boolean(configured && client.isMemberAllowed(interaction.member));
    return { watchlistAdmin, watchlistModerator };
}

function buildInfoComponents(userId, { alreadyBanned = false, watchlistAdmin = false, watchlistModerator = false, watchlistEntry = null, username = '' } = {}) {
    const buttons = [];
    if (!alreadyBanned) {
        buttons.push(new ButtonBuilder()
                .setCustomId(`info_blacklist_menu:${userId}`)
                .setLabel('Ban')
                .setStyle(ButtonStyle.Danger));
    }
    buttons.push(new ButtonBuilder()
        .setCustomId(`info_unban_menu:${userId}`)
        .setLabel('Unban')
        .setStyle(ButtonStyle.Secondary));
    if (watchlistAdmin) {
        const customEntry = watchlistEntry && watchlistEntry.kind !== 'normal';
        buttons.push(new ButtonBuilder()
            .setCustomId(`info_watchlist:${customEntry ? 'remove_custom' : 'add_custom'}:${userId}:${username}`)
            .setLabel(customEntry ? 'Remove From Custom Watchlist' : 'Add To Custom Watchlist')
            .setStyle(customEntry ? ButtonStyle.Danger : ButtonStyle.Primary));
    }
    if (watchlistAdmin || watchlistModerator) {
        buttons.push(new ButtonBuilder()
            .setCustomId(`info_watchlist:${watchlistEntry ? 'remove_normal' : 'add_normal'}:${userId}:${username}`)
            .setLabel(watchlistEntry ? 'Remove From Watchlist' : 'Add To Watchlist')
            .setStyle(watchlistEntry ? ButtonStyle.Danger : ButtonStyle.Primary)
            .setDisabled(Boolean(watchlistEntry && watchlistEntry.kind !== 'normal')));
    }
    return [new ActionRowBuilder().addComponents(buttons)];
}

async function searchDisplayNameSource(displayName, signal, peopleSearch) {
    const users = [];
    const seenIds = new Set();
    const seenCursors = new Set();
    const sessionId = peopleSearch ? randomUUID() : null;
    let cursor = null;
    let limited = false;
    for (let page = 0; page < 10; page++) {
        const params = peopleSearch
            ? new URLSearchParams({ verticalType: 'user', searchQuery: displayName, globalSessionId: sessionId, sessionId })
            : new URLSearchParams({ keyword: displayName, limit: '100' });
        if (cursor) params.set(peopleSearch ? 'pageToken' : 'cursor', cursor);
        const url = peopleSearch ? ROBLOX_PEOPLE_SEARCH_API : `${ROBLOX_USERS_API}/users/search`;
        const result = await fetchJson(`${url}?${params}`, { signal });
        const nextCursor = peopleSearch ? result.nextPageToken : result.nextPageCursor;
        if ((nextCursor != null && typeof nextCursor !== 'string') ||
            (peopleSearch
                ? !Array.isArray(result.searchResults) || result.searchResults.some(group => !Array.isArray(group.contents))
                : !Array.isArray(result.data))) {
            throw new Error('Roblox returned invalid user-search results');
        }
        const entries = peopleSearch
            ? result.searchResults.flatMap(group => group.contents.map(entry => ({
                id: entry.contentId, name: entry.username, displayName: entry.displayName
            })))
            : result.data;
        for (const user of entries) {
            if (!Number.isSafeInteger(user.id) || user.id <= 0 ||
                typeof user.name !== 'string' || typeof user.displayName !== 'string') {
                throw new Error('Roblox returned an invalid user-search entry');
            }
            if (user.displayName.toLowerCase() !== displayName.toLowerCase() || seenIds.has(user.id)) continue;
            seenIds.add(user.id);
            users.push({ id: user.id, name: user.name });
            if (users.length === SEARCH_MAX_RESULTS) break;
        }
        cursor = nextCursor;
        if (users.length === SEARCH_MAX_RESULTS) {
            limited = true;
            break;
        }
        if (!cursor) break;
        if (seenCursors.has(cursor)) throw new Error('Roblox repeated a user-search page cursor');
        seenCursors.add(cursor);
        if (page === 9) limited = true;
    }
    return { users, limited };
}

async function searchDisplayName(input) {
    const displayName = input.trim();
    const signal = AbortSignal.timeout(30000);
    const primary = await searchDisplayNameSource(displayName, signal, false);
    let people = { users: [], limited: false };
    let peopleSearchUnavailable = false;
    const peopleSearchSkipped = displayName.length < 3;
    if (!peopleSearchSkipped) {
        try {
            people = await searchDisplayNameSource(displayName, signal, true);
        } catch (error) {
            peopleSearchUnavailable = true;
            console.error('Failed to search Roblox people results:', error);
        }
    }

    const users = [];
    const seenIds = new Set();
    for (let i = 0; i < Math.max(primary.users.length, people.users.length); i++) {
        for (const user of [primary.users[i], people.users[i]]) {
            if (!user || seenIds.has(user.id)) continue;
            seenIds.add(user.id);
            users.push(user);
        }
    }
    return {
        displayName,
        users: users.slice(0, SEARCH_MAX_RESULTS),
        limited: primary.limited || people.limited || users.length > SEARCH_MAX_RESULTS,
        peopleSearchUnavailable,
        peopleSearchSkipped
    };
}

async function prioritizeGamePlayers(result, itemId = null) {
    const signal = AbortSignal.timeout(30000);
    const ranked = result.users.map(user => ({ ...user, games: [] }));
    let next = 0;
    let failures = 0;
    let itemFailures = 0;
    let rateLimited = false;
    await Promise.all(Array.from({ length: Math.min(4, ranked.length) }, async () => {
        while (next < ranked.length) {
            const user = ranked[next++];
            let checkFailed = false;
            for (const [badgeId, game] of [
                [TIMEBOMB_BADGE_ID, 'Timebomb Duels'], [CUSTOM_MINIGAMES_BADGE_ID, 'Custom Minigames']
            ]) {
                if (rateLimited || signal.aborted) {
                    checkFailed = true;
                    break;
                }
                try {
                    if (await fetchBadgeOwnership(user.id, badgeId, { signal })) {
                        user.games.push(game);
                    }
                } catch (error) {
                    checkFailed = true;
                    if (error.status === 429) rateLimited = true;
                    console.error(`Failed to check game badge ${badgeId} for Roblox user ${user.id}:`, error.message);
                }
            }
            if (checkFailed) failures++;
            if (itemId) {
                user.ownsItem = null;
                if (!rateLimited && !signal.aborted) {
                    try {
                        user.ownsItem = await fetchAssetOwnership(user.id, itemId, { signal });
                    } catch (error) {
                        if (error.status === 429) rateLimited = true;
                        console.error(`Failed to check asset ${itemId} for Roblox user ${user.id}:`, error.message);
                    }
                }
                if (user.ownsItem === null) itemFailures++;
            }
        }
    }));
    const rank = user => itemId
        ? (user.ownsItem === true ? (user.games.length ? 0 : 1) : (user.games.length ? 2 : 3))
        : (user.games.length ? 0 : 1);
    return {
        ...result,
        itemId,
        users: ranked.sort((a, b) => rank(a) - rank(b)),
        badgeCheckFailures: failures,
        itemCheckFailures: itemFailures
    };
}

function buildDisplayNamePage(result, page, interactionId) {
    const pageCount = Math.max(1, Math.ceil(result.users.length / SEARCH_PAGE_SIZE));
    const start = page * SEARCH_PAGE_SIZE;
    const lines = [];
    let section = null;
    for (const [index, user] of result.users.slice(start, start + SEARCH_PAGE_SIZE).entries()) {
        const heading = result.itemId && user.ownsItem === true
            ? (user.games?.length ? 'Item Owners with Game History' : 'Item Owners')
            : (user.games?.length ? 'Top Results' : 'Other Results');
        if (heading !== section) {
            if (lines.length) lines.push('');
            lines.push(`**${heading}**`);
            section = heading;
        }
        const played = user.games?.length
            ? ` - ${user.games.length === 2 ? 'Played Both Games' : `Played ${user.games[0]}`}`
            : '';
        lines.push(`${start + index + 1}. [${escapeMarkdown(user.name)}](https://www.roblox.com/users/${user.id}/profile) - ${user.id}${played}`);
    }
    const overflow = [];
    while (lines.join('\n').length > 4096) overflow.unshift(lines.pop());
    const embed = new EmbedBuilder()
        .setColor(0x36393f)
        .setTitle(`Display Name: ${result.displayName}`)
        .setDescription(lines.length ? lines.join('\n') : 'No exact display-name matches were found in the searched results.')
        .setFooter({
            text: `Page ${page + 1}/${pageCount} | ${result.users.length} exact matches${result.limited ? ' | Search limit reached' : ''}.${result.itemId ? ` Item ${result.itemId}.` : ''} Top results own a badge from a played game.${result.badgeCheckFailures ? ` ${result.badgeCheckFailures} badge checks unavailable; ranking incomplete.` : ''}${result.itemCheckFailures ? ` ${result.itemCheckFailures} item checks unavailable; ownership unknown.` : ''}${result.peopleSearchUnavailable ? ' People search unavailable; results incomplete.' : ''}${result.peopleSearchSkipped ? ' People search requires at least 3 characters.' : ''} Roblox search may omit accounts.`
        });
    if (overflow.length) embed.addFields({ name: 'Continued', value: overflow.join('\n') });
    const components = pageCount > 1 ? [new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`info_display_back:${interactionId}`)
            .setLabel('Back')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(page === 0),
        new ButtonBuilder()
            .setCustomId(`info_display_next:${interactionId}`)
            .setLabel('Next')
            .setStyle(ButtonStyle.Primary)
            .setDisabled(page === pageCount - 1)
    )] : [];
    return { content: '', embeds: [embed], components };
}

async function showDisplayNameSearch(interaction, displayName, itemId = null) {
    let result;
    try {
        result = await searchDisplayName(displayName);
        if (result.users.length) {
            await interaction.editReply({
                content: itemId ? 'Checking game history and item ownership... <a:Loading:1564411829290008737>'
                    : 'Checking game history... <a:Loading:1564411829290008737>',
                embeds: [], components: []
            });
            result = await prioritizeGamePlayers(result, itemId);
        }
    } catch (error) {
        console.error('Failed to search Roblox display names:', error);
        await interaction.editReply({
            content: 'Roblox display-name search failed or timed out. Please try again later.',
            embeds: [], components: []
        });
        return;
    }
    let page = 0;
    const message = await interaction.editReply(buildDisplayNamePage(result, page, interaction.id));
    if (result.users.length <= SEARCH_PAGE_SIZE) return;
    const backId = `info_display_back:${interaction.id}`;
    const nextId = `info_display_next:${interaction.id}`;
    const collector = message.createMessageComponentCollector({
        filter: button => button.user.id === interaction.user.id && [backId, nextId].includes(button.customId),
        time: 5 * 60 * 1000
    });
    collector.on('collect', async button => {
        page = Math.max(0, Math.min(Math.ceil(result.users.length / SEARCH_PAGE_SIZE) - 1,
            page + (button.customId === nextId ? 1 : -1)));
        try {
            await button.update(buildDisplayNamePage(result, page, interaction.id));
        } catch (error) {
            console.error('Failed to update Roblox display-name results:', error);
            collector.stop('error');
            try {
                await interaction.followUp({ content: 'Could not change search pages. Run /search again.', flags: MessageFlags.Ephemeral });
            } catch (replyError) {
                console.error('Failed to send display-name pagination error:', replyError);
            }
        }
    });
    collector.on('end', async () => {
        try {
            await interaction.editReply({ components: [] });
        } catch (error) {
            console.error('Failed to remove expired display-name search buttons:', error);
        }
    });
}

module.exports = {
    name: 'info',
    data: new SlashCommandBuilder()
        .setName('info')
        .setDescription('Get Roblox information for a user ID or username.')
        .addStringOption(option =>
            option
                .setName('user')
                .setDescription('Roblox user ID or username')
                .setRequired(true)
        ),
    async executeInteraction({ client, interaction }) {
        try {
            const input = interaction.options.getString('user', true).trim();
            if (!input) {
                return interaction.reply({
                    content: 'A Roblox username or user ID is required.',
                    flags: MessageFlags.Ephemeral
                });
            }
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const user = await resolveUser(input);
            const { avatarUrl, gameActivity, trelloCards } = await fetchInfoData(user.id, interaction.user.id);
            const watchlistEntry = client.watchlist.get(user.id);

            return interaction.editReply({
                embeds: [buildInfoEmbed(user, avatarUrl, gameActivity, trelloCards, { watchlistEntry })],
                components: buildInfoComponents(user.id, {
                    watchlistEntry, username: user.name, ...getWatchlistPermissions(client, interaction)
                })
            });
        } catch (err) {
            console.error('Failed to fetch Roblox user info:', err);
            const message = err.message?.includes('No Roblox user was found')
                ? err.message
                : 'I could not find that Roblox user right now.';

            if (!interaction.replied && !interaction.deferred) {
                return interaction.reply({ content: message, ephemeral: true });
            }
            return interaction.editReply({ content: message });
        }
    },
    async handleWatchlistButton({ client, interaction }) {
        const [, action, id, username] = interaction.customId.split(':');
        const permissions = getWatchlistPermissions(client, interaction);
        const normalAction = ['add_normal', 'remove_normal'].includes(action);
        if (!permissions.watchlistAdmin && !(normalAction && permissions.watchlistModerator)) {
            return interaction.reply({ content: 'Only bot admins or permitted moderators can change the watchlist. Custom entries are admin-only.', flags: MessageFlags.Ephemeral });
        }
        if (!['add', 'remove', 'add_custom', 'remove_custom', 'add_normal', 'remove_normal'].includes(action) || !/^\d+$/.test(id || '')
            || !/^[A-Za-z0-9_]{1,20}$/.test(username || '')
            || !interaction.message.flags.has(MessageFlags.Ephemeral) || !interaction.message.embeds?.[0]) {
            return interaction.reply({ content: 'Invalid watchlist action.', flags: MessageFlags.Ephemeral });
        }
        const existing = client.watchlist.get(id);
        if (normalAction && existing && existing.kind !== 'normal') {
            return interaction.reply({ content: 'This user is on the custom watchlist. Only bot admins can remove them.', flags: MessageFlags.Ephemeral });
        }
        if (action.startsWith('add')) client.watchlist.add(id, username, {
            kind: normalAction ? 'normal' : 'custom',
            threadUrl: normalAction && interaction.channel?.isThread() ? interaction.channel.url : null
        });
        else client.watchlist.remove(id);
        const watchlistEntry = client.watchlist.get(id);
        const embed = EmbedBuilder.from(interaction.message.embeds[0]);
        setWatchlistNotice(embed, watchlistEntry);
        const alreadyBanned = !interaction.message.components.some(row =>
            row.components.some(button => button.customId === `info_blacklist_menu:${id}`));
        return interaction.update({
            embeds: [embed],
            components: buildInfoComponents(id, { alreadyBanned, ...permissions, watchlistEntry, username })
        });
    },
    resolveUser,
    fetchInfoData,
    buildInfoEmbed,
    buildInfoComponents,
    getWatchlistPermissions,
    fetchExistingTrelloCards,
    fetchTrelloBlacklistSnapshot,
    searchDisplayName,
    prioritizeGamePlayers,
    buildDisplayNamePage,
    showDisplayNameSearch
};
