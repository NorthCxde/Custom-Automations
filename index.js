const config = require("./config.json");
const normalizeToken = (value) => String(value || '').trim().replace(/^['\"]|['\"]$/g, '');
const configToken = normalizeToken(config.token);
const envToken = normalizeToken(process.env.DISCORD_TOKEN);
const token = configToken || envToken;
const tokenSource = configToken ? 'config.json' : (envToken ? 'DISCORD_TOKEN env' : 'none');
const {
    Client,
    GatewayIntentBits,
    Partials,
    PermissionsBitField,
    ApplicationCommandPermissionType,
    ActivityType,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
    MessageType,
    EmbedBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ChannelSelectMenuBuilder,
    RoleSelectMenuBuilder,
    UserSelectMenuBuilder,
    ChannelType,
    Routes,
    MessageFlags,
    CommandInteraction,
    MessageComponentInteraction,
    ModalSubmitInteraction
} = require("discord.js");
const fs = require("fs");
const path = require("path");
const { GameStatistics } = require('./lib/game-statistics');
const duplicateReport = require('./lib/duplicate-report');
const { warnAboutOldVideos } = require('./lib/video-age');
const { handleForumPost, handleForumRevoke, REVOKE_PREFIX } = require('./lib/forum-automod');
const { createWatchlist, markWatchlistedTicket, requiresWatchlistReview } = require('./lib/watchlist');
const { GAMES: ROBLOX_GAMES, fetchGameData: fetchRobloxGameData } = require('./lib/roblox-game');
const https = require("https");
const { DEFAULT_INFRACTION_RULES, sanitizeInfractionRules, cloneInfractionRules, cloneInfractionRule, parseDurationMs } = require('./infractions');

if (!token) {
    throw new Error("Missing Discord token. Set DISCORD_TOKEN or add token to config.json.");
}

if (envToken && configToken && envToken !== configToken) {
    console.warn('DISCORD_TOKEN differs from config token; using config.json token for startup stability.');
}

const prefix = "?";
const TICKET_REPORTS_BOT_ID = '1325579039888511056';
const TICKET_RECONCILIATION_INTERVAL_MS = 15 * 60 * 1000;
const WHITELISTED_TICKET_CHANNEL_ID = '1406849874925719583';
const APPEALS_PARENT_CHANNEL_ID = '1406849439104106677';
const APPEALS_LOG_CHANNEL_ID = '1553170746539516075';
const APPEALS_LOG_ROLE_ID = '1553172407341162526';
const APPEALS_TRELLO_USER_ID = '1486503754617323530';
const TICKET_TRELLO_USER_ID = '1486503754617323530';
const STATS_OWNER_ID = '1486503754617323530';
const HARD_CODED_ADMINS = [
    '1486503754617323530',
    '1051287809132077136',
    '582686715702018078',
    '1335476704407191563'
];
const MODERATOR_WHITELIST = new Set([...HARD_CODED_ADMINS]);
const TRUSTED_TRELLO_USER_IDS = new Set([...HARD_CODED_ADMINS]);
const STATIC_HARD_CODED_ADMINS = [...HARD_CODED_ADMINS];
const configuredGlobalSlashCommands = Array.isArray(config.globalSlashCommands)
    ? config.globalSlashCommands.map(name => String(name || '').trim().toLowerCase())
        .map(name => name === 'displayname' ? 'search' : name).filter(Boolean)
    : [];
const GLOBAL_SLASH_COMMAND_NAMES = new Set([...configuredGlobalSlashCommands, 'time', 'timezone']);

const trelloApiKey = String(config.trelloApiKey || process.env.TRELLO_API_KEY || '').trim();
const trelloToken = String(config.trelloToken || process.env.TRELLO_TOKEN || '').trim();
const trelloBoardId = String(config.trelloBoardId || process.env.TRELLO_BOARD_ID || '').trim();
const trelloAdminListName = String(config.trelloAdminListName || process.env.TRELLO_ADMIN_LIST_NAME || 'Hard Coded Admins').trim();
const trelloModeratorPermListName = String(config.trelloModeratorPermListName || process.env.TRELLO_MODERATOR_PERM_LIST_NAME || 'Moderator Level Perms').trim();
const configuredTrelloSyncMs = Number(config.trelloSyncIntervalMs || process.env.TRELLO_SYNC_INTERVAL_MS || 300000);
const trelloSyncIntervalMs = Number.isFinite(configuredTrelloSyncMs)
    ? Math.max(30000, configuredTrelloSyncMs)
    : 300000;
const STATIC_MODERATOR_LEVEL_PERM_ROLE_NAMES = [];

const HQ_GUILD_ID_DEFAULT = '1512252919423176875';
const HQ_PERMS_LOG_CHANNEL_ID_DEFAULT = '1517292575239704907';
const HQ_GLOBAL_LOG_CHANNEL_ID_DEFAULT = '1517325234712219718';
const BOOT_MARKER = 'trello-perms-sync-v3';
const ADMIN_ONLY_COMMAND_NAMES = new Set([
    'adminperformance',
    'appealnotification',
    'perms',
    'logs',
    'enablecommands',
    'setboostchannel',
    'setcontentchannel',
    'setfanartchannel',
    'addmod',
    'autoresponder',
    'synccommands',
    'manage',
    'manuallogschannel',
    'publicperms',
    'setinvitelogs',
    'infractions',
    'unban',
    'deletemymessages',
    'bank',
    'sell',
    'stats',
    'statsoverride',
    'duel',
    'daily',
    'work',
    'backup',
    'linkaccounts',
    'addinfraction',
    'removemod',
    'summary',
    'watchlist'
]);
const DEFAULT_PUBLIC_COMMAND_NAMES = new Set(['profile', 'avatar', 'remind', 'pumpkinmask', 'time', 'timezone']);
const MANUAL_MODERATOR_COMMAND_NAMES = new Set(['info', 'search', 'recentbans', 'performance', 'register', 'viewinfractions']);

function trelloRequestJson(url) {
    return new Promise((resolve, reject) => {
        https.get(url, (res) => {
            let data = '';
            res.on('data', (chunk) => {
                data += chunk;
            });
            res.on('end', () => {
                if (res.statusCode < 200 || res.statusCode >= 300) {
                    return reject(new Error(`Trello request failed (${res.statusCode}): ${data.slice(0, 300)}`));
                }
                try {
                    resolve(JSON.parse(data));
                } catch (err) {
                    reject(new Error(`Failed to parse Trello response: ${err.message}`));
                }
            });
        }).on('error', reject);
    });
}

function trelloPostJson(url) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(url);
        const req = https.request({
            protocol: parsed.protocol,
            hostname: parsed.hostname,
            port: parsed.port,
            path: `${parsed.pathname}${parsed.search}`,
            method: 'POST'
        }, (res) => {
            let data = '';
            res.on('data', (chunk) => {
                data += chunk;
            });
            res.on('end', () => {
                if (res.statusCode < 200 || res.statusCode >= 300) {
                    return reject(new Error(`Trello POST failed (${res.statusCode}): ${data.slice(0, 300)}`));
                }
                try {
                    resolve(JSON.parse(data));
                } catch (err) {
                    reject(new Error(`Failed to parse Trello POST response: ${err.message}`));
                }
            });
        });
        req.on('error', reject);
        req.end();
    });
}

function extractDiscordIdsFromText(text) {
    const ids = String(text || '').match(/\b\d{17,20}\b/g);
    return ids ? ids.map(String) : [];
}

function extractTrelloRoleNamesFromText(text) {
    return String(text || '')
        .split(/[\n,;]+/g)
        .map(part => part.trim())
        .map(part => part.replace(/^[*\-•\d.):-]+\s*/g, '').trim())
        .filter(Boolean);
}

function collectConfiguredPermRoleNames() {
    const names = new Set();

    for (const [guildId, roleSet] of client.allowedRoles.entries()) {
        if (!roleSet || roleSet.size === 0) continue;
        const guild = client.guilds.cache.get(guildId);
        if (!guild) continue;

        for (const roleId of roleSet) {
            const role = guild.roles.cache.get(roleId);
            if (!role?.name) continue;
            names.add(String(role.name).trim().toLowerCase());
        }
    }

    return names;
}

function setsAreEqual(left, right) {
    if (left === right) return true;
    if (!left || !right) return false;
    if (left.size !== right.size) return false;
    for (const value of left) {
        if (!right.has(value)) return false;
    }
    return true;
}

function normalizeEmojiKey(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    const customMatch = text.match(/^<a?:[^:>]+:(\d+)>$/);
    if (customMatch) return `custom:${customMatch[1]}`;
    if (/^\d{17,20}$/.test(text)) return `custom:${text}`;
    return `unicode:${text.replace(/\uFE0F/g, '')}`;
}

function getReactionEmojiKey(emoji) {
    if (!emoji) return '';
    if (emoji.id) return `custom:${String(emoji.id)}`;
    const name = String(emoji.name || '').trim().replace(/\uFE0F/g, '');
    return name ? `unicode:${name}` : '';
}

function getEmojiDisplayFromKey(key) {
    const text = String(key || '').trim();
    if (!text) return '';
    if (text.startsWith('custom:')) return `custom emoji ${text.slice('custom:'.length)}`;
    if (text.startsWith('unicode:')) return text.slice('unicode:'.length);
    return text;
}

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.MessageContent
    ],
    partials: [
        Partials.Message,
        Partials.Channel,
        Partials.Reaction,
        Partials.User,
        Partials.GuildMember
    ]
});

function normalizeEphemeralResponseOptions(options) {
    if (!options || typeof options !== 'object' || typeof options.ephemeral !== 'boolean') return options;

    const { ephemeral, ...normalizedOptions } = options;
    if (ephemeral) {
        normalizedOptions.flags = normalizedOptions.flags === undefined
            ? MessageFlags.Ephemeral
            : Number(normalizedOptions.flags) | MessageFlags.Ephemeral;
    }
    return normalizedOptions;
}

function patchInteractionResponseOptions(prototype) {
    for (const method of ['reply', 'deferReply', 'followUp', 'editReply']) {
        const original = prototype[method];
        if (typeof original !== 'function') continue;
        prototype[method] = function patchedInteractionResponse(options, ...args) {
            return original.call(this, normalizeEphemeralResponseOptions(options), ...args);
        };
    }
}

patchInteractionResponseOptions(CommandInteraction.prototype);
patchInteractionResponseOptions(MessageComponentInteraction.prototype);
patchInteractionResponseOptions(ModalSubmitInteraction.prototype);

client.commands = new Map();
const commandsPath = path.join(__dirname, "commands");
const dataPath = path.join(__dirname, "data");
client.watchlist = createWatchlist(path.join(dataPath, 'watchlist.json'));
client.timezones = require('./lib/time').createTimezoneStore(path.join(dataPath, 'timezones.json'));
const permsFile = path.join(dataPath, "perms.json");
const logsFile = path.join(dataPath, "logs.json");
const modLogsFile = path.join(dataPath, "modlogs.json");
const linkedAccountsFile = path.join(dataPath, "linked-accounts.json");
const boostChannelFile = path.join(dataPath, "boostchannel.json");
const contentReactChannelFile = path.join(dataPath, "contentreactchannel.json");
const fanartChannelFile = path.join(dataPath, "fanartchannel.json");
const prefixStateFile = path.join(dataPath, "prefix-state.json");
const ticketScanStateFile = path.join(dataPath, "ticket-scan-state.json");
const hideCommandStateFile = path.join(dataPath, "hidecommand-state.json");
const autorespondersFile = path.join(dataPath, "autoresponders.json");
const automodFile = path.join(dataPath, "automod.json");
const giveawaysFile = path.join(dataPath, "giveaways.json");
const remindersFile = path.join(dataPath, "reminders.json");
const tempBansFile = path.join(dataPath, "tempbans.json");
const afkFile = path.join(dataPath, "afk.json");
const afkSettingsFile = path.join(dataPath, "afkSettings.json");
const entryRolesFile = path.join(dataPath, "entryroles.json");
const infractionsFile = path.join(dataPath, "infractions.json");
const manualLogsChannelsFile = path.join(dataPath, "manualLogsChannels.json");
const forumPingsFile = path.join(dataPath, "forumPings.json");
const publicPermsFile = path.join(dataPath, "publicperms.json");
const inviteLogsFile = path.join(dataPath, "invitelogs.json");
const inviteMemberStatsFile = path.join(dataPath, "inviteMemberStats.json");
const revokedInvitesFile = path.join(dataPath, "revokedInvites.json");
const securityFile = path.join(dataPath, "security.json");
const commandAccessFile = path.join(dataPath, "commandAccess.json");
const manualModeratorsFile = path.join(dataPath, "manual-moderators.json");
const removedModeratorsFile = path.join(dataPath, "removed-moderators.json");
const statsOverridesFile = path.join(dataPath, "stats-overrides.json");
const discordModstatsFile = path.join(dataPath, "discord-modstats-overrides.json");
const appealsScanStateFile = path.join(dataPath, "appeals-scan-state.json");

client.allowedRoles = new Map();
client.logChannels = new Map();
client.modLogs = new Map();
client.linkedAccountGroups = new Map();
client.boostChannels = new Map();
client.contentReactChannels = new Map();
client.fanartChannels = new Map();
client.pendingModerationActions = new Map();
client.pendingPermsUndoActions = new Map();
client.pendingGlobalModUndoActions = new Map();
client.slashCommands = new Map();
client.autoresponders = new Map();
client.autoresponderDrafts = new Map();
client.autoresponderCooldowns = new Map();
client.automodRules = new Map();
client.automodDrafts = new Map();
client.automodMessageBuckets = new Map();
client.automodMentionBuckets = new Map();
client.automodReactionBuckets = new Map();
client.automodReactionCooldowns = new Map();
client.giveaways = new Map();
client.giveawayTimers = new Map();
client.giveawayDrafts = new Map();
client.reminders = new Map();
client.reminderTimers = new Map();
client.tempBans = new Map();
client.tempBanTimers = new Map();
client.afkStates = new Map();
client.afkSetCooldowns = new Map();
client.afkUserSettings = new Map();
client.processedMessageIds = new Set();
client.entryRoles = new Map();
client.infractionRules = new Map();
client.modStatsOverrides = new Map();
client.infractionResetSchedules = new Map();
client.infractionResetTimers = new Map();
client.manualLogsChannels = new Map();
client.forumPings = new Map();
client.publicAllowedRoles = new Map();
client.inviteLogChannels = new Map();
client.inviteMemberStats = new Map();
client.inviteCacheByGuild = new Map();
client.vanityUsesByGuild = new Map();
client.recentDeletedInvitesByGuild = new Map();
client.revokedInvites = new Map();
client.securitySettings = new Map();
client.commandAccessLevels = new Map();
client.manualModerators = new Set();
client.whitelistedModeratorIds = new Set(MODERATOR_WHITELIST);
client.statsOwnerId = STATS_OWNER_ID;
client.statsOverrides = new Map();
client.prefixCommandsEnabled = false; // default; can be changed with /enablecommands and is persisted
client.ticketScanEnabled = false; // default; can be changed with /ticketscan and is persisted
client.ticketScanHandledThreads = new Set();
client.ticketScanTimers = new Map();
client.appealsScanHandledThreads = new Set();
client.appealsScanTimers = new Map();
client.hideCommandState = new Map(); // per-guild set of userIds for deleting their moderation prefix command messages
client.prefixCommandReactionEmojiId = '1356003566925512934'; // Emoji ID for prefix command responses
client.hardcodedAdmins = new Set(STATIC_HARD_CODED_ADMINS);
client.trelloModeratorLevelPermRoleNames = new Set(STATIC_MODERATOR_LEVEL_PERM_ROLE_NAMES.map(name => String(name).toLowerCase()));
client.publicCommandNames = new Set(['profile', 'avatar', 'remind']);
DEFAULT_PUBLIC_COMMAND_NAMES.add('afk');

const AFK_PREFIX = '[AFK] ';
const AFK_RETURN_GRACE_MS = 30_000;
const AFK_REENABLE_COOLDOWN_MS = 10_000;

function getAfkStateKey(guildId, userId) {
    return `${String(guildId || '')}:${String(userId || '')}`;
}

function stripAfkPrefix(value) {
    return String(value || '').replace(/^\[AFK\]\s*/i, '').trim();
}

function buildAfkNickname(value) {
    const base = stripAfkPrefix(value) || 'AFK';
    const full = `${AFK_PREFIX}${base}`;
    return full.length <= 32 ? full : `${AFK_PREFIX}${base.slice(0, 32 - AFK_PREFIX.length)}`;
}

function formatAfkElapsed(startedAt) {
    const elapsedMs = Math.max(0, Date.now() - Number(startedAt || 0));
    const seconds = Math.floor(elapsedMs / 1000);
    if (seconds < 45) return 'a few seconds ago';
    if (seconds < 90) return 'a minute ago';

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;

    const days = Math.floor(hours / 24);
    return `${days} day${days === 1 ? '' : 's'} ago`;
}

client.applyHardcodedAdmins = (ids = []) => {
    const merged = [...new Set([...STATIC_HARD_CODED_ADMINS.map(String), ...ids.map(String)])];
    client.hardcodedAdmins = new Set(merged);
    HARD_CODED_ADMINS.splice(0, HARD_CODED_ADMINS.length, ...merged);
    return merged;
};

client.loadManualModerators = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(manualModeratorsFile)) fs.writeFileSync(manualModeratorsFile, '[]', 'utf8');

    let parsed = [];
    try {
        parsed = JSON.parse(fs.readFileSync(manualModeratorsFile, 'utf8') || '[]');
    } catch (err) {
        console.error('Failed to read manual moderators file:', err);
    }

    client.manualModerators = new Set(
        Array.isArray(parsed)
            ? parsed.map(String).filter(id => /^\d{17,20}$/.test(id))
            : []
    );
};

client.loadRemovedModerators = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(removedModeratorsFile)) fs.writeFileSync(removedModeratorsFile, '[]', 'utf8');

    let parsed = [];
    try {
        parsed = JSON.parse(fs.readFileSync(removedModeratorsFile, 'utf8') || '[]');
    } catch (err) {
        console.error('Failed to read removed moderators file:', err);
    }
    client.removedModerators = new Set(
        Array.isArray(parsed) ? parsed.map(String).filter(id => /^\d{17,20}$/.test(id)) : []
    );
};

client.loadDiscordModstats = () => {
    if (!fs.existsSync(discordModstatsFile)) return;
    const parsed = JSON.parse(fs.readFileSync(discordModstatsFile, 'utf8') || '{}');
    client.modStatsOverrides.clear();
    for (const [guildId, users] of Object.entries(parsed)) {
        client.modStatsOverrides.set(guildId, new Map(Object.entries(users)));
    }
};

client.saveDiscordModstats = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    const output = Object.fromEntries([...client.modStatsOverrides].map(([guildId, users]) =>
        [guildId, Object.fromEntries(users)]
    ));
    const temporaryFile = `${discordModstatsFile}.tmp`;
    fs.writeFileSync(temporaryFile, JSON.stringify(output, null, 2), 'utf8');
    fs.renameSync(temporaryFile, discordModstatsFile);
};

client.loadStatsOverrides = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(statsOverridesFile)) fs.writeFileSync(statsOverridesFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(statsOverridesFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read stats overrides file:', err);
    }

    client.statsOverrides.clear();
    for (const [guildId, months] of Object.entries(parsed || {})) {
        const monthMap = new Map();
        for (const [monthKey, users] of Object.entries(months || {})) {
            const userMap = new Map();
            for (const [userId, count] of Object.entries(users || {})) {
                const normalizedCount = Number(count);
                if (/^\d{17,20}$/.test(userId) && Number.isInteger(normalizedCount)) {
                    userMap.set(userId, normalizedCount);
                }
            }
            if (userMap.size) monthMap.set(monthKey, userMap);
        }
        if (monthMap.size) client.statsOverrides.set(guildId, monthMap);
    }
};

client.saveStatsOverrides = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    const output = {};
    for (const [guildId, months] of client.statsOverrides.entries()) {
        output[guildId] = {};
        for (const [monthKey, users] of months.entries()) {
            output[guildId][monthKey] = Object.fromEntries(users.entries());
        }
    }
    fs.writeFileSync(statsOverridesFile, JSON.stringify(output, null, 2), 'utf8');
};

client.loadStatsOverrides();

client.saveManualModerators = () => {
    fs.writeFileSync(manualModeratorsFile, `${JSON.stringify([...client.manualModerators], null, 2)}\n`, 'utf8');
};

client.saveRemovedModerators = () => {
    fs.writeFileSync(removedModeratorsFile, `${JSON.stringify([...client.removedModerators], null, 2)}\n`, 'utf8');
};

client.addManualModerator = (userId) => {
    const normalized = String(userId || '').trim();
    if (!/^\d{17,20}$/.test(normalized)) return false;
    client.manualModerators.add(normalized);
    if (client.removedModerators.delete(normalized)) client.saveRemovedModerators();
    client.saveManualModerators();
    return true;
};

client.removeManualModerator = (userId) => {
    const normalized = String(userId || '').trim();
    if (!/^\d{17,20}$/.test(normalized) || !client.manualModerators.has(normalized)) return false;
    client.manualModerators.delete(normalized);
    client.removedModerators.add(normalized);
    client.saveManualModerators();
    client.saveRemovedModerators();
    return true;
};

client.isManuallyAddedModerator = (userId) => {
    const normalized = String(userId || '').trim();
    return client.hardcodedAdmins?.has(normalized)
        || client.manualModerators.has(normalized)
        || client.whitelistedModeratorIds?.has(normalized);
};

client.applyModeratorLevelPermRoleNames = (names = []) => {
    const merged = [...new Set([
        ...STATIC_MODERATOR_LEVEL_PERM_ROLE_NAMES.map(name => String(name).toLowerCase()),
        ...names.map(name => String(name).toLowerCase())
    ])];
    client.trelloModeratorLevelPermRoleNames = new Set(merged);
    return merged;
};

client.ensureModeratorPermCardsByRoleNames = async (roleNames = []) => {
    if (!trelloApiKey || !trelloToken || !trelloBoardId) {
        return { enabled: false, trelloRoleNames: new Set(), createdCards: 0, source: 'static-only' };
    }

    const normalizedRoleNames = [...new Set(roleNames.map(name => String(name || '').trim().toLowerCase()).filter(Boolean))];
    const listsUrl = `https://api.trello.com/1/boards/${encodeURIComponent(trelloBoardId)}/lists?fields=id,name&key=${encodeURIComponent(trelloApiKey)}&token=${encodeURIComponent(trelloToken)}`;
    const lists = await trelloRequestJson(listsUrl);
    const targetList = Array.isArray(lists)
        ? lists.find(list => String(list?.name || '').trim().toLowerCase() === trelloModeratorPermListName.toLowerCase())
        : null;

    if (!targetList?.id) {
        return { enabled: true, trelloRoleNames: new Set(), createdCards: 0, source: 'trello-missing-list', listName: trelloModeratorPermListName };
    }

    const cardsUrl = `https://api.trello.com/1/lists/${encodeURIComponent(targetList.id)}/cards?fields=name,desc&key=${encodeURIComponent(trelloApiKey)}&token=${encodeURIComponent(trelloToken)}`;
    const cards = await trelloRequestJson(cardsUrl);
    const trelloRoleNames = new Set();

    if (Array.isArray(cards)) {
        for (const card of cards) {
            for (const roleName of extractTrelloRoleNamesFromText(card?.name)) trelloRoleNames.add(roleName.toLowerCase());
            for (const roleName of extractTrelloRoleNamesFromText(card?.desc)) trelloRoleNames.add(roleName.toLowerCase());
        }
    }

    let createdCards = 0;
    for (const roleName of normalizedRoleNames) {
        if (trelloRoleNames.has(roleName)) continue;

        const createCardUrl = `https://api.trello.com/1/cards?idList=${encodeURIComponent(targetList.id)}&name=${encodeURIComponent(roleName)}&desc=${encodeURIComponent('Auto-created from bot moderator level perms')}&key=${encodeURIComponent(trelloApiKey)}&token=${encodeURIComponent(trelloToken)}`;
        try {
            await trelloPostJson(createCardUrl);
            trelloRoleNames.add(roleName);
            createdCards += 1;
        } catch (err) {
            console.error(`Failed to create Trello moderator perm card for ${roleName}:`, err.message || err);
        }
    }

    return {
        enabled: true,
        trelloRoleNames,
        createdCards,
        listName: trelloModeratorPermListName,
        listId: targetList.id
    };
};

client.syncAllowedRolesFromModeratorPermNames = (roleNames = []) => {
    const normalizedRoleNames = new Set(roleNames.map(name => String(name || '').trim().toLowerCase()).filter(Boolean));
    let changedGuildCount = 0;

    for (const [guildId, currentRoleSet] of client.allowedRoles.entries()) {
        if (currentRoleSet === null) continue;
        const guild = client.guilds.cache.get(guildId);
        if (!guild) continue;

        const nextRoleSet = new Set(
            Array.from(guild.roles.cache.values())
                .filter(role => normalizedRoleNames.has(String(role.name || '').trim().toLowerCase()))
                .map(role => role.id)
        );

        if (setsAreEqual(currentRoleSet, nextRoleSet)) continue;

        client.allowedRoles.set(guildId, nextRoleSet);
        changedGuildCount += 1;
    }

    if (changedGuildCount > 0) {
        client.savePermissions();
    }

    return changedGuildCount;
};

client.refreshHardcodedAdminsFromTrello = async () => {
    if (!trelloApiKey || !trelloToken || !trelloBoardId) {
        client.applyHardcodedAdmins([]);
        return { enabled: false, total: client.hardcodedAdmins.size, source: 'static-only' };
    }

    const listsUrl = `https://api.trello.com/1/boards/${encodeURIComponent(trelloBoardId)}/lists?fields=id,name&key=${encodeURIComponent(trelloApiKey)}&token=${encodeURIComponent(trelloToken)}`;
    const lists = await trelloRequestJson(listsUrl);
    const targetList = Array.isArray(lists)
        ? lists.find(list => String(list?.name || '').trim().toLowerCase() === trelloAdminListName.toLowerCase())
        : null;

    if (!targetList?.id) {
        client.applyHardcodedAdmins([]);
        return { enabled: true, total: client.hardcodedAdmins.size, source: 'trello-missing-list', listName: trelloAdminListName };
    }

    const cardsUrl = `https://api.trello.com/1/lists/${encodeURIComponent(targetList.id)}/cards?fields=name,desc&key=${encodeURIComponent(trelloApiKey)}&token=${encodeURIComponent(trelloToken)}`;
    const cards = await trelloRequestJson(cardsUrl);
    const trelloIds = new Set();

    if (Array.isArray(cards)) {
        for (const card of cards) {
            for (const id of extractDiscordIdsFromText(card?.name)) trelloIds.add(id);
            for (const id of extractDiscordIdsFromText(card?.desc)) trelloIds.add(id);
        }
    }

    const missingStaticIds = STATIC_HARD_CODED_ADMINS
        .map(String)
        .filter(id => !trelloIds.has(id));

    let createdCards = 0;
    for (const adminId of missingStaticIds) {
        const createCardUrl = `https://api.trello.com/1/cards?idList=${encodeURIComponent(targetList.id)}&name=${encodeURIComponent(adminId)}&desc=${encodeURIComponent('Auto-created from bot static hard coded admins')}&key=${encodeURIComponent(trelloApiKey)}&token=${encodeURIComponent(trelloToken)}`;
        try {
            await trelloPostJson(createCardUrl);
            trelloIds.add(adminId);
            createdCards += 1;
        } catch (err) {
            console.error(`Failed to create Trello admin card for ${adminId}:`, err.message || err);
        }
    }

    const merged = client.applyHardcodedAdmins([...trelloIds]);
    client.trelloAdminListId = String(targetList.id);
    client.trelloHardcodedAdminsLastSyncAt = new Date().toISOString();

    return {
        enabled: true,
        total: merged.length,
        staticCount: STATIC_HARD_CODED_ADMINS.length,
        trelloCount: trelloIds.size,
        createdCards,
        listName: trelloAdminListName,
        listId: targetList.id
    };
};

client.refreshModeratorLevelPermsFromTrello = async () => {
    if (!trelloApiKey || !trelloToken || !trelloBoardId) {
        client.applyModeratorLevelPermRoleNames([]);
        return { enabled: false, total: client.trelloModeratorLevelPermRoleNames.size, source: 'static-only' };
    }

    const listsUrl = `https://api.trello.com/1/boards/${encodeURIComponent(trelloBoardId)}/lists?fields=id,name&key=${encodeURIComponent(trelloApiKey)}&token=${encodeURIComponent(trelloToken)}`;
    const lists = await trelloRequestJson(listsUrl);
    const targetList = Array.isArray(lists)
        ? lists.find(list => String(list?.name || '').trim().toLowerCase() === trelloModeratorPermListName.toLowerCase())
        : null;

    if (!targetList?.id) {
        client.applyModeratorLevelPermRoleNames([]);
        return { enabled: true, total: client.trelloModeratorLevelPermRoleNames.size, source: 'trello-missing-list', listName: trelloModeratorPermListName };
    }

    const cardsUrl = `https://api.trello.com/1/lists/${encodeURIComponent(targetList.id)}/cards?fields=name,desc&key=${encodeURIComponent(trelloApiKey)}&token=${encodeURIComponent(trelloToken)}`;
    const cards = await trelloRequestJson(cardsUrl);
    let trelloRoleNames = new Set();

    if (Array.isArray(cards)) {
        for (const card of cards) {
            for (const roleName of extractTrelloRoleNamesFromText(card?.name)) trelloRoleNames.add(roleName.toLowerCase());
            for (const roleName of extractTrelloRoleNamesFromText(card?.desc)) trelloRoleNames.add(roleName.toLowerCase());
        }
    }

    const configuredPermRoleNames = collectConfiguredPermRoleNames();

    let createdCards = 0;
    if (trelloRoleNames.size === 0 && configuredPermRoleNames.size > 0) {
        const seedResult = await client.ensureModeratorPermCardsByRoleNames([...configuredPermRoleNames]);
        if (seedResult.enabled && seedResult.trelloRoleNames instanceof Set) {
            trelloRoleNames = seedResult.trelloRoleNames;
            createdCards = seedResult.createdCards || 0;
        }
    }

    const syncedGuildCount = client.syncAllowedRolesFromModeratorPermNames([...trelloRoleNames]);
    const merged = client.applyModeratorLevelPermRoleNames([...trelloRoleNames]);
    const syncedConfiguredPermRoleNames = collectConfiguredPermRoleNames();
    client.trelloModeratorPermListId = String(targetList.id);
    client.trelloModeratorPermsLastSyncAt = new Date().toISOString();

    return {
        enabled: true,
        total: merged.length,
        staticCount: STATIC_MODERATOR_LEVEL_PERM_ROLE_NAMES.length,
        configuredPermCount: syncedConfiguredPermRoleNames.size,
        trelloCount: trelloRoleNames.size,
        createdCards,
        syncedGuildCount,
        listName: trelloModeratorPermListName,
        listId: targetList.id
    };
};

client.scheduleHardcodedAdminsSync = () => {
    const sync = async () => {
        try {
            console.log('Starting hardcoded admin Trello sync...');
            const result = await client.refreshHardcodedAdminsFromTrello();
            if (result.enabled) {
                console.log(`Hardcoded admin sync complete: total=${result.total}, static=${result.staticCount || 0}, trello=${result.trelloCount || 0}, created=${result.createdCards || 0}, list=${result.listName || 'unknown'}`);
            }
        } catch (err) {
            console.error('Failed to sync hardcoded admins from Trello:', err.message || err);
            client.applyHardcodedAdmins([]);
        }
    };

    sync().catch(() => null);
    setInterval(() => sync().catch(() => null), trelloSyncIntervalMs);
};

client.sendPrefixCommandResponse = async (channel, content, options = {}) => {
    try {
        if (!channel || typeof channel.send !== 'function') return null;

        const safeContent = typeof content === 'string' ? content.trim() : '';
        const payload = { ...options };

        if (safeContent.length > 0) {
            payload.content = safeContent;
        }

        if (!payload.allowedMentions) {
            payload.allowedMentions = {
                parse: [],
                users: [],
                roles: [],
                repliedUser: false
            };
        }

        const hasEmbeds = Array.isArray(payload.embeds) && payload.embeds.length > 0;
        const hasFiles = Array.isArray(payload.files) && payload.files.length > 0;
        const hasComponents = Array.isArray(payload.components) && payload.components.length > 0;
        if (!payload.content && !hasEmbeds && !hasFiles && !hasComponents) {
            return null;
        }

        return await channel.send(payload);
    } catch (error) {
        console.error('Failed to send prefix command response:', error);
        return null;
    }
};

client.sendActionStatusCard = async (channelOrId, text) => {
    try {
        let channel = channelOrId || null;
        if (typeof channel === 'string') {
            channel = await client.channels.fetch(channel).catch(() => null);
        } else if (channel && typeof channel.send !== 'function' && channel.id) {
            channel = await client.channels.fetch(channel.id).catch(() => null);
        }

        if (!channel || typeof channel.send !== 'function') return false;

        const embed = new EmbedBuilder()
            .setColor(0x57F287)
            .setDescription(`✅ ${text}`);

        await channel.send({
            embeds: [embed],
            allowedMentions: {
                parse: [],
                users: [],
                roles: [],
                repliedUser: false
            }
        });
        return true;
    } catch (error) {
        console.error('Failed to send action status card:', error);
        return false;
    }
};

client.sendModerationDm = async ({ user, userId, guildName, action, duration, reason }) => {
    try {
        const targetUser = user || (userId ? await client.users.fetch(userId) : null);
        if (!targetUser) return false;

        let content = null;
        const safeReason = reason || 'No reason provided';

        if (action === 'mute') {
            const formattedReason = safeReason.replace(
                /\[Rule: ([^\]]+)\] \[Infraction ([^\]]+)\]/,
                '**[Rule: $1]** **[Infraction $2]**'
            );
            content = `You were muted in ${guildName} for **${duration}**. | ${formattedReason}`;
        } else if (action === 'ban') {
            content = `You were banned in ${guildName}. | ${safeReason}`;
        } else if (action === 'kick') {
            content = `You were kicked from ${guildName}. | ${safeReason}`;
        }

        if (!content) return false;
        const embed = new EmbedBuilder()
            .setColor(0xED4245)
            .setDescription(content);

        await targetUser.send({ embeds: [embed] });
        return true;
    } catch (error) {
        return false;
    }
};

client.loadPrefixCommandState = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(prefixStateFile)) {
        fs.writeFileSync(prefixStateFile, JSON.stringify({ enabled: false }, null, 2), 'utf8');
    }

    let parsed = { enabled: false };
    try {
        parsed = JSON.parse(fs.readFileSync(prefixStateFile, 'utf8') || '{"enabled":false}');
    } catch (err) {
        console.error('Failed to read prefix state file:', err);
    }

    client.prefixCommandsEnabled = Boolean(parsed.enabled);
};

client.savePrefixCommandState = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    fs.writeFileSync(prefixStateFile, JSON.stringify({ enabled: Boolean(client.prefixCommandsEnabled) }, null, 2), 'utf8');
};

client.loadTicketScanState = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(ticketScanStateFile)) {
        fs.writeFileSync(ticketScanStateFile, JSON.stringify({ enabled: false }, null, 2), 'utf8');
    }

    let parsed = { enabled: false, scannedThreadIds: [] };
    try {
        parsed = JSON.parse(fs.readFileSync(ticketScanStateFile, 'utf8') || '{"enabled":false,"scannedThreadIds":[]}');
    } catch (err) {
        console.error('Failed to read ticket scan state file:', err);
    }

    client.ticketScanEnabled = Boolean(parsed.enabled);
    client.ticketScanHandledThreads = new Set(
        Array.isArray(parsed.scannedThreadIds)
            ? parsed.scannedThreadIds.map(String).filter(id => /^\d{17,20}$/.test(id))
            : []
    );
};

client.saveTicketScanState = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    fs.writeFileSync(ticketScanStateFile, JSON.stringify({
        enabled: Boolean(client.ticketScanEnabled),
        scannedThreadIds: [...client.ticketScanHandledThreads]
    }, null, 2), 'utf8');
};

client.loadAppealsScanState = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(appealsScanStateFile)) fs.writeFileSync(appealsScanStateFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(appealsScanStateFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read Appeals scan state file:', err);
    }

    client.appealsScanHandledThreads = new Set(
        Array.isArray(parsed.loggedThreadIds)
            ? parsed.loggedThreadIds.map(String).filter(id => /^\d{17,20}$/.test(id))
            : []
    );
};

client.saveAppealsScanState = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    fs.writeFileSync(appealsScanStateFile, JSON.stringify({
        loggedThreadIds: [...client.appealsScanHandledThreads]
    }, null, 2), 'utf8');
};

client.loadHideCommandState = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(hideCommandStateFile)) {
        fs.writeFileSync(hideCommandStateFile, '{}', 'utf8');
    }

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(hideCommandStateFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read hidecommand state file:', err);
    }

    client.hideCommandState.clear();
    for (const [guildId, value] of Object.entries(parsed)) {
        const userIds = Array.isArray(value)
            ? value
            : (value && typeof value === 'object' && Array.isArray(value.userIds) ? value.userIds : []);
        const sanitized = [...new Set(userIds.map(String).filter(id => /^\d{17,20}$/.test(id)))];
        client.hideCommandState.set(guildId, new Set(sanitized));
    }
};

client.saveHideCommandState = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }

    const out = {};
    for (const [guildId, userSet] of client.hideCommandState.entries()) {
        out[guildId] = [...(userSet || new Set())];
    }

    fs.writeFileSync(hideCommandStateFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getHideCommandState = (guildId, userId) => {
    if (!guildId || !userId) return false;
    const guildSet = client.hideCommandState.get(guildId);
    if (!guildSet) return false;
    return guildSet.has(String(userId));
};

client.setHideCommandState = (guildId, userId, enabled) => {
    if (!guildId || !userId) return false;

    const guildSet = client.hideCommandState.get(guildId) || new Set();
    if (enabled) {
        guildSet.add(String(userId));
    } else {
        guildSet.delete(String(userId));
    }

    client.hideCommandState.set(guildId, guildSet);
    client.saveHideCommandState();
    return Boolean(enabled);
};

client.loadSecuritySettings = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(securityFile)) {
        fs.writeFileSync(securityFile, '{}', 'utf8');
    }

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(securityFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read security settings file:', err);
    }

    client.securitySettings.clear();
    for (const [guildId, value] of Object.entries(parsed)) {
        client.securitySettings.set(guildId, client.sanitizeSecuritySettings(value));
    }
};

client.saveSecuritySettings = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }

    const out = {};
    for (const [guildId, settings] of client.securitySettings.entries()) {
        out[guildId] = client.sanitizeSecuritySettings(settings);
    }

    fs.writeFileSync(securityFile, JSON.stringify(out, null, 2), 'utf8');
};

client.sanitizeSecuritySettings = (settings = {}) => {
    const accountAge = settings && typeof settings === 'object' && settings.accountAge && typeof settings.accountAge === 'object'
        ? settings.accountAge
        : {};
    const joinFilter = settings && typeof settings === 'object' && settings.joinFilter && typeof settings.joinFilter === 'object'
        ? settings.joinFilter
        : {};

    return {
        accountAge: {
            enabled: accountAge.enabled !== false,
            minAgeDays: Math.max(0, Number.isFinite(Number(accountAge.minAgeDays)) ? Number(accountAge.minAgeDays) : 7),
            whitelistedUserIds: [...new Set((Array.isArray(accountAge.whitelistedUserIds) ? accountAge.whitelistedUserIds : [])
                .map(String)
                .filter(id => /^\d{17,20}$/.test(id)))]
        },
        joinFilter: {
            enabled: joinFilter.enabled !== false,
            keywordBlacklist: [...new Set((Array.isArray(joinFilter.keywordBlacklist) ? joinFilter.keywordBlacklist : [])
                .map(value => String(value || '').trim().toLowerCase())
                .filter(Boolean)
                .filter(value => value.length >= 2 && value.length <= 32))]
        }
    };
};

client.getSecuritySettings = (guildId) => {
    if (!guildId) return client.sanitizeSecuritySettings();
    if (!client.securitySettings.has(guildId)) {
        client.securitySettings.set(guildId, client.sanitizeSecuritySettings());
    }
    return client.securitySettings.get(guildId);
};

client.updateSecuritySettings = (guildId, updates = {}) => {
    if (!guildId) return client.sanitizeSecuritySettings();
    const existing = client.getSecuritySettings(guildId);
    const next = client.sanitizeSecuritySettings({
        ...existing,
        ...updates,
        accountAge: {
            ...(existing.accountAge || {}),
            ...((updates && typeof updates === 'object' && updates.accountAge) ? updates.accountAge : {})
        },
        joinFilter: {
            ...(existing.joinFilter || {}),
            ...((updates && typeof updates === 'object' && updates.joinFilter) ? updates.joinFilter : {})
        }
    });
    client.securitySettings.set(guildId, next);
    client.saveSecuritySettings();
    return next;
};

client.isAccountAgeWhitelisted = (guildId, userId) => {
    const settings = client.getSecuritySettings(guildId);
    return settings.accountAge.whitelistedUserIds.includes(String(userId));
};

client.buildAccountAgeKickLogPayload = (member, source, stats, settings) => {
    const createdTs = Number(member.user.createdTimestamp || Date.now());
    const joinedTs = Number(member.joinedTimestamp || Date.now());
    const staffEmoji = '<:Staff:1518753622618407062>';
    const wrap = (value) => {
        const normalized = value === undefined || value === null ? '' : String(value);
        return `\`${normalized.replace(/`/g, "'")}\``;
    };
    const formatAbsolute = (timestamp) => new Date(timestamp).toLocaleString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
    });
    const formatRelative = (timestamp) => {
        const diffMs = Math.max(0, Date.now() - Number(timestamp || Date.now()));
        const minutes = Math.floor(diffMs / 60_000);
        if (minutes < 1) return 'just now';
        if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
        const days = Math.floor(hours / 24);
        if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
        const months = Math.floor(days / 30);
        if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
        const years = Math.floor(months / 12);
        return `${years} year${years === 1 ? '' : 's'} ago`;
    };
    const fieldLine = (label, value) => `**${label}:** ${wrap(value)}`;
    const sourceLabel = source?.type === 'vanity'
        ? 'vanity invite'
        : source?.type === 'user_invite'
            ? 'user invite'
            : source?.type === 'bot'
                ? 'oauth'
                : source?.type === 'unknown'
                    ? 'unknown invite'
                    : 'possible discovery/external';

    const lines = [
        `<@${member.id}> was automatically ${wrap('kicked')} because the account age is below the minimum allowed threshold.`,
        '',
        fieldLine('User ID', member.id),
        fieldLine('Username', member.user.username),
        `**Account Created:** ${wrap(formatRelative(createdTs))} | ${wrap(formatAbsolute(createdTs))}`,
        `**Joined Server:** ${wrap(formatRelative(joinedTs))} | ${wrap(formatAbsolute(joinedTs))}`,
        fieldLine('Minimum Account Age', `${settings.accountAge.minAgeDays} day(s)`),
        fieldLine('Join Source', sourceLabel),
        fieldLine('Times Joined', Number(stats?.joins || 0)),
        fieldLine('Times Left', Number(stats?.leaves || 0))
    ];

    const embed = new EmbedBuilder()
        .setColor(0xF23F43)
        .setTitle(`${staffEmoji} Security Triggered (Account Age)`)
        .setDescription(lines.join('\n'))
        .setThumbnail(member.user.displayAvatarURL({ extension: 'png', size: 256 }))
        .setTimestamp();

    return {
        embeds: [embed],
        allowedMentions: {
            parse: [],
            users: [member.id],
            roles: [],
            repliedUser: false
        }
    };
};

client.logSecurityAccountAgeKick = async (member, source, stats, settings) => {
    if (!member?.guild) return null;
    const channelId = client.getInviteLogChannelId(member.guild.id);
    if (!channelId) return null;

    let channel = member.guild.channels.cache.get(channelId);
    if (!channel) {
        channel = await member.guild.channels.fetch(channelId).catch(() => null);
    }
    if (!channel || !channel.isTextBased()) return null;

    return await channel.send(client.buildAccountAgeKickLogPayload(member, source, stats, settings)).catch(() => null);
};

client.buildJoinFilterKickLogPayload = (member, source, stats, matchedKeyword) => {
    const staffEmoji = '<:Staff:1518753622618407062>';
    const sourceLabel = source?.type === 'vanity'
        ? 'vanity invite'
        : source?.type === 'user_invite'
            ? 'user invite'
            : source?.type === 'bot'
                ? 'oauth'
                : source?.type === 'unknown'
                    ? 'unknown invite'
                    : 'possible discovery/external';
    const createdTs = Number(member.user.createdTimestamp || Date.now());
    const joinedTs = Number(member.joinedTimestamp || Date.now());
    const username = String(member.user.username || 'Unknown');
    const displayName = String(member.displayName || username);

    const embed = new EmbedBuilder()
        .setColor(0xF23F43)
        .setTitle(`${staffEmoji} Security Triggered (Join Filter)`)
        .setDescription(`<@${member.id}> was automatically kicked for a suspicious Discord account username match.`)
        .addFields(
            { name: 'Matched Keyword', value: `\`${String(matchedKeyword || '').replace(/`/g, "'")}\``, inline: true },
            { name: 'Username', value: `\`${username.replace(/`/g, "'")}\``, inline: true },
            { name: 'Display Name', value: `\`${displayName.replace(/`/g, "'")}\``, inline: true },
            { name: 'User ID', value: `\`${member.id}\``, inline: false },
            { name: 'Join Source', value: `\`${sourceLabel}\``, inline: true },
            { name: 'Times Joined', value: `\`${Number(stats?.joins || 0)}\``, inline: true },
            { name: 'Times Left', value: `\`${Number(stats?.leaves || 0)}\``, inline: true },
            { name: 'Account Created', value: `<t:${Math.floor(createdTs / 1000)}:F>`, inline: true },
            { name: 'Joined Server', value: `<t:${Math.floor(joinedTs / 1000)}:F>`, inline: true },
            { name: 'Action', value: 'Reason: For suspicious Discord account.', inline: false }
        )
        .setThumbnail(member.user.displayAvatarURL({ extension: 'png', size: 256 }))
        .setTimestamp();

    return {
        embeds: [embed],
        allowedMentions: {
            parse: [],
            users: [member.id],
            roles: [],
            repliedUser: false
        }
    };
};

client.logSecurityJoinFilterKick = async (member, source, stats, matchedKeyword) => {
    if (!member?.guild) return null;
    const channelId = client.getInviteLogChannelId(member.guild.id);
    if (!channelId) return null;

    let channel = member.guild.channels.cache.get(channelId);
    if (!channel) {
        channel = await member.guild.channels.fetch(channelId).catch(() => null);
    }
    if (!channel || !channel.isTextBased()) return null;

    return await channel.send(client.buildJoinFilterKickLogPayload(member, source, stats, matchedKeyword)).catch(() => null);
};

client.loadAutoresponders = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(autorespondersFile)) {
        fs.writeFileSync(autorespondersFile, '{}', 'utf8');
    }

    let raw = '{}';
    try {
        raw = fs.readFileSync(autorespondersFile, 'utf8') || '{}';
    } catch (err) {
        console.error('Failed to read autoresponders file:', err);
    }

    let parsed = {};
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        console.error('Failed to parse autoresponders file:', err);
    }

    client.autoresponders.clear();
    for (const [guildId, entries] of Object.entries(parsed)) {
        const normalized = Array.isArray(entries)
            ? entries
                .filter(entry => entry && typeof entry === 'object')
                .map((entry, index) => ({
                    id: String(entry.id || `ar_${Date.now()}_${index}`),
                    trigger: String(entry.trigger || '').trim(),
                    response: String(entry.response || ''),
                    enabled: entry.enabled !== false,
                    matchType: entry.matchType === 'exact' ? 'exact' : 'contains',
                    allowedChannelIds: Array.isArray(entry.allowedChannelIds) ? entry.allowedChannelIds.map(String) : [],
                    ignoredChannelIds: Array.isArray(entry.ignoredChannelIds) ? entry.ignoredChannelIds.map(String) : [],
                    allowedRoleIds: Array.isArray(entry.allowedRoleIds) ? entry.allowedRoleIds.map(String) : [],
                    ignoredRoleIds: Array.isArray(entry.ignoredRoleIds) ? entry.ignoredRoleIds.map(String) : [],
                    allowedUserIds: Array.isArray(entry.allowedUserIds) ? entry.allowedUserIds.map(String) : [],
                    ignoredUserIds: Array.isArray(entry.ignoredUserIds) ? entry.ignoredUserIds.map(String) : [],
                    createdBy: String(entry.createdBy || ''),
                    createdAt: String(entry.createdAt || new Date().toISOString())
                }))
                .filter(entry => entry.trigger.length > 0 && entry.response.length > 0)
            : [];

        client.autoresponders.set(guildId, normalized);
    }
};

client.saveAutoresponders = () => {
    const out = {};
    for (const [guildId, entries] of client.autoresponders.entries()) {
        out[guildId] = entries;
    }
    fs.writeFileSync(autorespondersFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getAutoresponders = (guildId) => {
    if (!guildId) return [];
    return client.autoresponders.get(guildId) || [];
};

client.addAutoresponder = (guildId, entry) => {
    const existing = client.getAutoresponders(guildId);
    const next = [...existing, entry];
    client.autoresponders.set(guildId, next);
    client.saveAutoresponders();
};

client.upsertAutoresponder = (guildId, entry) => {
    const existing = client.getAutoresponders(guildId);
    const idx = existing.findIndex(item => item.id === entry.id);
    const next = [...existing];
    if (idx === -1) {
        next.push(entry);
    } else {
        next[idx] = { ...next[idx], ...entry };
    }
    client.autoresponders.set(guildId, next);
    client.saveAutoresponders();
};

client.deleteAutoresponder = (guildId, entryId) => {
    const existing = client.getAutoresponders(guildId);
    const next = existing.filter(item => item.id !== entryId);
    const deleted = next.length !== existing.length;
    if (!deleted) return false;
    client.autoresponders.set(guildId, next);
    client.saveAutoresponders();
    return true;
};

client.loadAutomodRules = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(automodFile)) {
        fs.writeFileSync(automodFile, '{}', 'utf8');
    }

    let raw = '{}';
    try {
        raw = fs.readFileSync(automodFile, 'utf8') || '{}';
    } catch (err) {
        console.error('Failed to read automod file:', err);
    }

    let parsed = {};
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        console.error('Failed to parse automod file:', err);
    }

    client.automodRules.clear();
    for (const [guildId, entries] of Object.entries(parsed)) {
        const validTypes = new Set([
            'mentions_cooldown',
            'reaction_cooldown',
            'blacklisted_emojis',
            'masked_links',
            'invite_links',
            'fast_message_spam',
            'anti_newline',
            'character_count',
            'zalgo_text',
            'word_blacklist',
            'forum_automod',
            'emoji_spam',
            'anti_links',
            'keyword'
        ]);
        const validActions = new Set(['delete', 'delete_warn', 'timeout', 'kick', 'ban']);
        const normalizeActions = (raw, fallback) => {
            const source = Array.isArray(raw) ? raw : [raw || fallback || 'delete'];
            const values = [...new Set(source
                .map(v => String(v || '').trim().toLowerCase())
                .filter(v => validActions.has(v)))];
            return values.length ? values : ['delete'];
        };

        const normalized = Array.isArray(entries)
            ? entries
                .filter(entry => entry && typeof entry === 'object')
                .map((entry, index) => {
                    const action = String(entry.action || 'delete').trim().toLowerCase();
                    const type = String(entry.type || (entry.trigger ? 'keyword' : 'anti_links')).trim().toLowerCase();
                    const actions = type === 'forum_automod' ? ['delete'] : normalizeActions(entry.actions, action);
                    return {
                        id: String(entry.id || `am_${Date.now()}_${index}`),
                        name: String(entry.name || '').trim() || String(type || 'Automod Rule').replace(/_/g, ' '),
                        type: validTypes.has(type) ? type : 'keyword',
                        trigger: String(entry.trigger || '').trim(),
                        enabled: entry.enabled !== false,
                        matchType: entry.matchType === 'exact' ? 'exact' : 'contains',
                        actions,
                        action: actions[0],
                        timeoutDuration: String(entry.timeoutDuration || '10m').trim() || '10m',
                        ignoreAdmins: entry.ignoreAdmins !== false,
                        allowedChannelIds: Array.isArray(entry.allowedChannelIds) ? entry.allowedChannelIds.map(String) : [],
                        ignoredChannelIds: Array.isArray(entry.ignoredChannelIds) ? entry.ignoredChannelIds.map(String) : [],
                        allowedRoleIds: Array.isArray(entry.allowedRoleIds) ? entry.allowedRoleIds.map(String) : [],
                        ignoredRoleIds: Array.isArray(entry.ignoredRoleIds) ? entry.ignoredRoleIds.map(String) : [],
                        allowedUserIds: Array.isArray(entry.allowedUserIds) ? entry.allowedUserIds.map(String) : [],
                        ignoredUserIds: Array.isArray(entry.ignoredUserIds) ? entry.ignoredUserIds.map(String) : [],
                        custom: entry.custom && typeof entry.custom === 'object' ? entry.custom : {},
                        logChannelId: String(entry.logChannelId || '').trim(),
                        customResponse: String(entry.customResponse || '').trim(),
                        createdBy: String(entry.createdBy || ''),
                        createdAt: String(entry.createdAt || new Date().toISOString())
                    };
                })
                .filter(entry => entry.type !== 'keyword' || entry.trigger.length > 0)
            : [];

        client.automodRules.set(guildId, normalized);
    }
};

client.saveAutomodRules = () => {
    const out = {};
    for (const [guildId, entries] of client.automodRules.entries()) {
        out[guildId] = entries;
    }
    fs.writeFileSync(automodFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getAutomodRules = (guildId) => {
    if (!guildId) return [];
    return client.automodRules.get(guildId) || [];
};

client.upsertAutomodRule = (guildId, entry) => {
    const existing = client.getAutomodRules(guildId);
    const idx = existing.findIndex(item => item.id === entry.id);
    const next = [...existing];
    if (idx === -1) {
        next.push(entry);
    } else {
        next[idx] = { ...next[idx], ...entry };
    }
    client.automodRules.set(guildId, next);
    client.saveAutomodRules();
};

client.deleteAutomodRule = (guildId, entryId) => {
    const existing = client.getAutomodRules(guildId);
    const next = existing.filter(item => item.id !== entryId);
    const deleted = next.length !== existing.length;
    if (!deleted) return false;
    client.automodRules.set(guildId, next);
    client.saveAutomodRules();
    return true;
};

client.parseAutoresponderExpiry = (template) => {
    let deleteAfterMs = null;
    const output = String(template || '').replace(/<(\d+)s>/gi, (marker, seconds) => {
        const delay = Number(seconds) * 1000;
        if (!Number.isSafeInteger(delay) || delay <= 0 || delay > 2147483647) return marker;
        if (deleteAfterMs === null) deleteAfterMs = delay;
        return '';
    });
    return { output: deleteAfterMs === null ? output : output.trim(), deleteAfterMs };
};

client.applyAutoresponderVariables = (template, message) => {
    let output = String(template || '');
    const guild = message.guild;
    const channel = message.channel;
    const user = message.author;
    const mentionedRoleIds = [];

    output = output.replace(/\{user\}/gi, `<@${user.id}>`);
    output = output.replace(/\{avatar\}/gi, user.displayAvatarURL({ size: 1024, extension: 'png' }));
    output = output.replace(/\{username\}/gi, user.username);
    output = output.replace(/\{usenname\}/gi, user.username);
    output = output.replace(/\{server\}/gi, guild?.name || 'Unknown Server');
    output = output.replace(/\{channel\}/gi, channel?.name || 'unknown-channel');
    output = output.replace(/\{&([^}]+)\}/g, (_, roleName) => {
        if (!guild) return roleName;
        const target = String(roleName || '').trim().toLowerCase();
        if (!target) return roleName;
        const role = guild.roles.cache.find(r => r.name.toLowerCase() === target);
        if (!role) return roleName;
        mentionedRoleIds.push(role.id);
        return `<@&${role.id}>`;
    });

    return { output, mentionedRoleIds: [...new Set(mentionedRoleIds)] };
};

client.getAutoresponderDraftKey = (guildId, userId) => `${guildId}:${userId}`;

client.buildAutoresponderUserConfigPayload = (draft) => {
    const userMentions = (ids) => ids.length ? ids.map(id => `<@${id}>`).join(', ') : 'None';
    const embed = new EmbedBuilder()
        .setColor(0x2F3136)
        .setTitle('Autoresponder User Filters')
        .setDescription('Configure specific allowed or ignored users for this autoresponder.')
        .addFields(
            { name: 'Allowed Users', value: userMentions(draft.allowedUserIds), inline: false },
            { name: 'Ignored Users', value: userMentions(draft.ignoredUserIds), inline: false }
        );

    const allowedUsersMenu = new UserSelectMenuBuilder()
        .setCustomId('ar_allowed_users')
        .setPlaceholder('Allowed Users')
        .setMinValues(0)
        .setMaxValues(25);
    if (typeof allowedUsersMenu.setDefaultUsers === 'function' && draft.allowedUserIds.length) {
        allowedUsersMenu.setDefaultUsers(draft.allowedUserIds.slice(0, 25));
    }

    const ignoredUsersMenu = new UserSelectMenuBuilder()
        .setCustomId('ar_ignored_users')
        .setPlaceholder('Ignored Users')
        .setMinValues(0)
        .setMaxValues(25);
    if (typeof ignoredUsersMenu.setDefaultUsers === 'function' && draft.ignoredUserIds.length) {
        ignoredUsersMenu.setDefaultUsers(draft.ignoredUserIds.slice(0, 25));
    }

    return {
        embeds: [embed],
        components: [
            new ActionRowBuilder().addComponents(allowedUsersMenu),
            new ActionRowBuilder().addComponents(ignoredUsersMenu)
        ]
    };
};

client.buildAutoresponderConfigPayload = (draft) => {
    const channelMentions = (ids) => ids.length ? ids.map(id => `<#${id}>`).join(', ') : 'None';
    const roleMentions = (ids) => ids.length ? ids.map(id => `<@&${id}>`).join(', ') : 'None';
    const userMentions = (ids) => ids.length ? ids.map(id => `<@${id}>`).join(', ') : 'None';
    const responsePreview = draft.response.length > 180
        ? `${draft.response.slice(0, 177)}...`
        : draft.response;

    const embed = new EmbedBuilder()
        .setColor(0x2F3136)
        .setTitle('Autoresponder Setup')
        .setDescription('Configure filters, then press Save.')
        .addFields(
            { name: 'Trigger', value: `\`${draft.trigger}\``, inline: false },
            { name: 'Match Mode', value: draft.matchType === 'exact' ? 'Exact' : 'Contains', inline: true },
            { name: 'Enabled', value: draft.enabled ? 'Yes' : 'No', inline: true },
            { name: 'Response', value: responsePreview || 'No text', inline: false },
            { name: 'Allowed Channels', value: channelMentions(draft.allowedChannelIds), inline: false },
            { name: 'Ignored Channels', value: channelMentions(draft.ignoredChannelIds), inline: false },
            { name: 'Allowed Roles', value: roleMentions(draft.allowedRoleIds), inline: false },
            { name: 'Ignored Roles', value: roleMentions(draft.ignoredRoleIds), inline: false },
            { name: 'Allowed Users', value: userMentions(draft.allowedUserIds), inline: false },
            { name: 'Ignored Users', value: userMentions(draft.ignoredUserIds), inline: false }
        );

    const allowedChannelsMenu = new ChannelSelectMenuBuilder()
        .setCustomId('ar_allowed_channels')
        .setPlaceholder('Allowed Channels')
        .setMinValues(0)
        .setMaxValues(25)
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);
    if (typeof allowedChannelsMenu.setDefaultChannels === 'function' && draft.allowedChannelIds.length) {
        allowedChannelsMenu.setDefaultChannels(draft.allowedChannelIds.slice(0, 25));
    }

    const ignoredChannelsMenu = new ChannelSelectMenuBuilder()
        .setCustomId('ar_ignored_channels')
        .setPlaceholder('Ignored Channels')
        .setMinValues(0)
        .setMaxValues(25)
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);
    if (typeof ignoredChannelsMenu.setDefaultChannels === 'function' && draft.ignoredChannelIds.length) {
        ignoredChannelsMenu.setDefaultChannels(draft.ignoredChannelIds.slice(0, 25));
    }

    const allowedRolesMenu = new RoleSelectMenuBuilder()
        .setCustomId('ar_allowed_roles')
        .setPlaceholder('Allowed Roles')
        .setMinValues(0)
        .setMaxValues(25);
    if (draft.allowedRoleIds.length) {
        allowedRolesMenu.setDefaultRoles(draft.allowedRoleIds.slice(0, 25));
    }

    const ignoredRolesMenu = new RoleSelectMenuBuilder()
        .setCustomId('ar_ignored_roles')
        .setPlaceholder('Ignored Roles')
        .setMinValues(0)
        .setMaxValues(25);
    if (draft.ignoredRoleIds.length) {
        ignoredRolesMenu.setDefaultRoles(draft.ignoredRoleIds.slice(0, 25));
    }

    const primaryControlsRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('ar_toggle_exact')
            .setLabel(`Match: ${draft.matchType === 'exact' ? 'Exact' : 'Contains'}`)
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId('ar_toggle_enabled')
            .setLabel(draft.enabled ? 'Disable' : 'Enable')
            .setStyle(draft.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId('ar_edit_response')
            .setLabel('Field')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId('ar_config_users')
            .setLabel('Users')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId('ar_save')
            .setLabel('Save')
            .setStyle(ButtonStyle.Success),
    );

    return {
        embeds: [embed],
        components: [
            new ActionRowBuilder().addComponents(allowedChannelsMenu),
            new ActionRowBuilder().addComponents(ignoredChannelsMenu),
            new ActionRowBuilder().addComponents(allowedRolesMenu),
            new ActionRowBuilder().addComponents(ignoredRolesMenu),
            primaryControlsRow
        ]
    };
};

client.parseGiveawayDurationMs = (input) => {
    if (!input || typeof input !== 'string') return null;
    const normalized = input.trim().toLowerCase();
    const regex = /(\d+)\s*(d|day|days|h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)/g;
    let total = 0;
    let matched = false;
    let match;

    while ((match = regex.exec(normalized)) !== null) {
        matched = true;
        const value = Number(match[1]);
        const unit = match[2];
        if (!Number.isFinite(value) || value <= 0) continue;

        if (unit.startsWith('d')) total += value * 24 * 60 * 60 * 1000;
        else if (unit.startsWith('h')) total += value * 60 * 60 * 1000;
        else if (unit.startsWith('m')) total += value * 60 * 1000;
        else total += value * 1000;
    }

    if (!matched) return null;
    if (total < 5_000) return null;
    return total;
};

client.parseGiveawayRoleBonuses = (rawInput, guild) => {
    const text = String(rawInput || '').trim();
    if (!text) return { bonuses: [], invalidTokens: [] };

    const tokens = text.split(',').map(token => token.trim()).filter(Boolean);
    const bonusesMap = new Map();
    const invalidTokens = [];

    for (const token of tokens) {
        const [left, right] = token.split(':').map(part => String(part || '').trim());
        if (!left || !right) {
            invalidTokens.push(token);
            continue;
        }

        const parsedExtra = Number(String(right).replace(/^\+/, ''));
        if (!Number.isInteger(parsedExtra) || parsedExtra < 1 || parsedExtra > 50) {
            invalidTokens.push(token);
            continue;
        }

        let roleId = null;
        const mention = left.match(/^<@&(\d{17,20})>$/);
        if (mention) {
            roleId = mention[1];
        } else if (/^\d{17,20}$/.test(left)) {
            roleId = left;
        } else if (guild?.roles?.cache) {
            const byName = guild.roles.cache.find(role => role.name.toLowerCase() === left.toLowerCase());
            if (byName) roleId = byName.id;
        }

        if (!roleId) {
            invalidTokens.push(token);
            continue;
        }

        bonusesMap.set(roleId, parsedExtra);
    }

    const bonuses = Array.from(bonusesMap.entries()).map(([roleId, extraEntries]) => ({ roleId, extraEntries }));
    return { bonuses, invalidTokens };
};

client.getGiveawayDraftKey = (guildId, userId) => `${guildId}:${userId}`;

client.getGiveawayRoleBonusesFromPresetSelection = (guildId, selectedRoleIds = []) => {
    const selectedSet = new Set((selectedRoleIds || []).map(String));
    return client.getGiveawayEntryRoles(guildId)
        .filter(item => selectedSet.has(item.roleId))
        .map(item => ({ roleId: item.roleId, extraEntries: item.extraEntries }));
};

client.buildGiveawayDraftPayload = (draft) => {
    const preview = {
        ...draft,
        ended: false,
        winnerIds: [],
        entries: [],
        endAt: draft.endAt || (Date.now() + (draft.durationMs || 60_000))
    };

    const embed = client.buildGiveawayEmbed(preview)
        .setTitle(`${draft.prize || 'Giveaway'} (Preview)`);

    const entryRoleRules = client.getGiveawayEntryRoles(draft.guildId);
    const selectedRoleIds = (draft.selectedBonusRoleIds || []).map(String);
    const selectedBonuses = client.getGiveawayRoleBonusesFromPresetSelection(draft.guildId, selectedRoleIds);
    const selectedBonusMap = new Map(selectedBonuses.map(item => [item.roleId, item.extraEntries]));
    const guild = draft.guildId ? client.guilds.cache.get(draft.guildId) : null;

    const controls = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('gv_bonus_create')
            .setLabel('Create Giveaway')
            .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId('gv_bonus_cancel')
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Danger)
    );

    const selectedText = selectedBonuses.length
        ? selectedBonuses.map(item => `<@&${item.roleId}> (+${item.extraEntries})`).join(', ')
        : 'None selected';

    const components = [controls];
    let content = 'Select bonus roles and create the giveaway.';

    if (entryRoleRules.length) {
        const options = entryRoleRules.slice(0, 25).map(item => {
            const roleName = guild?.roles?.cache?.get(item.roleId)?.name || `Role ${item.roleId}`;
            return {
                label: roleName.slice(0, 100),
                value: item.roleId,
                description: `+${item.extraEntries} entries`,
                default: selectedBonusMap.has(item.roleId)
            };
        });

        const selector = new StringSelectMenuBuilder()
            .setCustomId('gv_bonus_roles')
            .setPlaceholder('Select preset bonus role(s)')
            .setMinValues(0)
            .setMaxValues(Math.max(1, options.length))
            .addOptions(options);

        components.unshift(new ActionRowBuilder().addComponents(selector));
        content = `Choose any preset bonus roles below.\nSelected roles: ${selectedText}`;
    } else {
        content = 'No preset entry roles configured yet. Use /entryroles to add them, or click Create Giveaway to continue with no bonus roles.';
    }

    return {
        content,
        embeds: [embed],
        components
    };
};

client.formatGiveawayWinnersValue = (ids) => {
    if (!Array.isArray(ids) || ids.length === 0) return 'No winner yet';
    return ids.map(id => `<@${id}>`).join(', ');
};

client.calculateGiveawayTicketsForMember = (member, roleBonuses = []) => {
    let tickets = 1;
    if (!member?.roles?.cache) return tickets;

    for (const rule of roleBonuses) {
        if (member.roles.cache.has(rule.roleId)) {
            tickets += Math.max(1, Number(rule.extraEntries || 1));
        }
    }

    return Math.min(100, Math.max(1, tickets));
};

client.getGiveawayTotalTickets = (giveaway) => {
    const entries = Array.isArray(giveaway?.entries) ? giveaway.entries : [];
    if (!entries.length) return 0;

    const weights = giveaway?.entryWeights && typeof giveaway.entryWeights === 'object'
        ? giveaway.entryWeights
        : null;

    if (!weights) return entries.length;

    let total = 0;
    for (const userId of entries) {
        const v = Number(weights[userId]);
        total += Number.isFinite(v) && v > 0 ? Math.floor(v) : 1;
    }
    return total;
};

client.buildGiveawayEmbed = (giveaway) => {
    const endUnix = Math.floor(Number(giveaway.endAt) / 1000);
    const ended = Boolean(giveaway.ended) || Date.now() >= Number(giveaway.endAt);

    const embed = new EmbedBuilder()
        .setColor(0x2F3136)
        .setTitle(giveaway.prize || 'Giveaway')
        .setDescription(giveaway.description || null)
        .addFields(
            {
                name: ended ? 'Ended' : 'Ends',
                value: ended
                    ? `<t:${endUnix}:R> (<t:${endUnix}:F>)`
                    : `<t:${endUnix}:R> (<t:${endUnix}:F>)`,
                inline: false
            },
            { name: 'Hosted by', value: `<@${giveaway.hostId}>`, inline: true },
            { name: 'Entries', value: String(client.getGiveawayTotalTickets(giveaway)), inline: true },
            { name: 'Winners', value: ended ? client.formatGiveawayWinnersValue(giveaway.winnerIds) : String(giveaway.winnerCount || 1), inline: true }
        )
        .setTimestamp(Number(giveaway.endAt));

    if (Array.isArray(giveaway.roleBonuses) && giveaway.roleBonuses.length) {
        const bonusText = giveaway.roleBonuses
            .map(item => `<@&${item.roleId}> +${item.extraEntries}`)
            .join('\n')
            .slice(0, 1024);
        embed.addFields({ name: 'Bonus Entries', value: bonusText || 'None', inline: false });
    }

    return embed;
};

client.buildGiveawayActionRow = (giveaway) => {
    if (giveaway.ended) {
        return null;
    }

    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`gv_join:${giveaway.id}`)
            .setLabel('🎉')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(`gv_edit:${giveaway.id}`)
            .setLabel('Edit')
            .setStyle(ButtonStyle.Secondary)
    );
};

client.buildGiveawayComponents = (giveaway) => {
    const row = client.buildGiveawayActionRow(giveaway);
    return row ? [row] : [];
};

client.loadGiveaways = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(giveawaysFile)) fs.writeFileSync(giveawaysFile, '{}', 'utf8');

    let raw = '{}';
    try {
        raw = fs.readFileSync(giveawaysFile, 'utf8') || '{}';
    } catch (err) {
        console.error('Failed to read giveaways file:', err);
    }

    let parsed = {};
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        console.error('Failed to parse giveaways file:', err);
    }

    client.giveaways.clear();
    for (const [guildId, entries] of Object.entries(parsed)) {
        const normalized = Array.isArray(entries)
            ? entries
                .filter(item => item && typeof item === 'object')
                .map(item => ({
                    id: String(item.id || `gv_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`),
                    guildId: String(guildId),
                    channelId: String(item.channelId || ''),
                    messageId: String(item.messageId || ''),
                    hostId: String(item.hostId || ''),
                    prize: String(item.prize || ''),
                    description: String(item.description || ''),
                    durationMs: Number(item.durationMs || 0),
                    winnerCount: Math.max(1, Number(item.winnerCount || 1)),
                    createdAt: Number(item.createdAt || Date.now()),
                    endAt: Number(item.endAt || Date.now()),
                    entries: Array.isArray(item.entries) ? [...new Set(item.entries.map(String))] : [],
                    entryWeights: item.entryWeights && typeof item.entryWeights === 'object'
                        ? Object.fromEntries(
                            Object.entries(item.entryWeights).map(([k, v]) => [String(k), Math.max(1, Number(v) || 1)])
                        )
                        : {},
                    ended: Boolean(item.ended),
                    winnerIds: Array.isArray(item.winnerIds) ? [...new Set(item.winnerIds.map(String))] : [],
                    roleBonuses: Array.isArray(item.roleBonuses)
                        ? item.roleBonuses
                            .filter(b => b && typeof b === 'object')
                            .map(b => ({ roleId: String(b.roleId || ''), extraEntries: Math.max(1, Number(b.extraEntries || 1)) }))
                            .filter(b => b.roleId)
                        : []
                }))
                .filter(item => item.channelId && item.messageId && item.hostId && item.prize)
            : [];

        client.giveaways.set(guildId, normalized);
    }
};

client.loadEntryRoles = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(entryRolesFile)) fs.writeFileSync(entryRolesFile, '{}', 'utf8');

    let raw = '{}';
    try {
        raw = fs.readFileSync(entryRolesFile, 'utf8') || '{}';
    } catch (err) {
        console.error('Failed to read entryroles file:', err);
    }

    let parsed = {};
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        console.error('Failed to parse entryroles file:', err);
    }

    client.entryRoles.clear();
    for (const [guildId, rules] of Object.entries(parsed)) {
        const normalized = Array.isArray(rules)
            ? rules
                .filter(item => item && typeof item === 'object')
                .map(item => ({
                    roleId: String(item.roleId || ''),
                    extraEntries: Math.max(1, Math.min(50, Number(item.extraEntries || 1)))
                }))
                .filter(item => item.roleId)
            : [];

        client.entryRoles.set(String(guildId), normalized);
    }
};

client.saveEntryRoles = () => {
    const out = {};
    for (const [guildId, rules] of client.entryRoles.entries()) {
        out[guildId] = rules;
    }
    fs.writeFileSync(entryRolesFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getGiveawayEntryRoles = (guildId) => {
    return client.entryRoles.get(String(guildId)) || [];
};

client.upsertGiveawayEntryRole = (guildId, roleId, extraEntries) => {
    const rules = [...client.getGiveawayEntryRoles(guildId)];
    const idx = rules.findIndex(item => item.roleId === String(roleId));
    const nextRule = {
        roleId: String(roleId),
        extraEntries: Math.max(1, Math.min(50, Number(extraEntries || 1)))
    };
    if (idx === -1) rules.push(nextRule);
    else rules[idx] = nextRule;

    client.entryRoles.set(String(guildId), rules);
    client.saveEntryRoles();
    return nextRule;
};

client.removeGiveawayEntryRole = (guildId, roleId) => {
    const rules = client.getGiveawayEntryRoles(guildId);
    const next = rules.filter(item => item.roleId !== String(roleId));
    client.entryRoles.set(String(guildId), next);
    client.saveEntryRoles();
    return next.length !== rules.length;
};

client.clearGiveawayEntryRoles = (guildId) => {
    client.entryRoles.set(String(guildId), []);
    client.saveEntryRoles();
};

client.saveGiveaways = () => {
    const out = {};
    for (const [guildId, entries] of client.giveaways.entries()) {
        out[guildId] = entries;
    }
    fs.writeFileSync(giveawaysFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getGuildGiveaways = (guildId) => {
    return client.giveaways.get(guildId) || [];
};

client.getGiveaway = (guildId, giveawayId) => {
    return client.getGuildGiveaways(guildId).find(item => item.id === giveawayId) || null;
};

client.findGiveawayByInput = (guildId, input) => {
    const normalized = String(input || '').trim();
    if (!normalized) return null;
    const giveaways = client.getGuildGiveaways(guildId);
    return giveaways.find(item => item.id === normalized || item.messageId === normalized) || null;
};

client.upsertGiveaway = (guildId, giveaway) => {
    const existing = client.getGuildGiveaways(guildId);
    const idx = existing.findIndex(item => item.id === giveaway.id);
    const next = [...existing];
    if (idx === -1) next.push(giveaway);
    else next[idx] = { ...next[idx], ...giveaway };
    client.giveaways.set(guildId, next);
    client.saveGiveaways();
};

client.cancelGiveawayTimer = (guildId, giveawayId) => {
    const timerKey = `${guildId}:${giveawayId}`;
    const timer = client.giveawayTimers.get(timerKey);
    if (timer) {
        clearTimeout(timer);
        client.giveawayTimers.delete(timerKey);
    }
};

client.deleteGiveawayRecord = (guildId, giveawayId) => {
    const existing = client.getGuildGiveaways(guildId);
    const next = existing.filter(item => item.id !== giveawayId);
    client.giveaways.set(guildId, next);
    client.saveGiveaways();
    client.cancelGiveawayTimer(guildId, giveawayId);
};

client.pickRandomUnique = (source, count, excluded = new Set()) => {
    const pool = source.filter(id => !excluded.has(id));
    const picked = [];
    while (pool.length > 0 && picked.length < count) {
        const idx = Math.floor(Math.random() * pool.length);
        picked.push(pool[idx]);
        pool.splice(idx, 1);
    }
    return picked;
};

client.pickWeightedWinners = async (giveaway, count, excluded = new Set()) => {
    const entries = Array.isArray(giveaway.entries) ? [...new Set(giveaway.entries)] : [];
    if (!entries.length) return [];

    giveaway.entryWeights = giveaway.entryWeights && typeof giveaway.entryWeights === 'object'
        ? giveaway.entryWeights
        : {};

    const guild = client.guilds.cache.get(giveaway.guildId) || await client.guilds.fetch(giveaway.guildId).catch(() => null);
    if (!guild) {
        return client.pickRandomUnique(entries, count, excluded);
    }

    const weightedPool = [];
    const bonusRules = Array.isArray(giveaway.roleBonuses) ? giveaway.roleBonuses : [];

    for (const userId of entries) {
        if (excluded.has(userId)) continue;

        let tickets = Number(giveaway.entryWeights[userId]);
        if (!Number.isFinite(tickets) || tickets < 1) {
            tickets = 1;
            if (bonusRules.length) {
                const member = guild.members.cache.get(userId) || await guild.members.fetch(userId).catch(() => null);
                if (member) {
                    tickets = client.calculateGiveawayTicketsForMember(member, bonusRules);
                    giveaway.entryWeights[userId] = tickets;
                }
            }
        }

        const safeTickets = Math.min(100, Math.max(1, tickets));
        for (let i = 0; i < safeTickets; i++) {
            weightedPool.push(userId);
        }
    }

    if (!weightedPool.length) return [];

    const winners = [];
    while (winners.length < count && weightedPool.length > 0) {
        const idx = Math.floor(Math.random() * weightedPool.length);
        const selected = weightedPool[idx];
        winners.push(selected);

        for (let i = weightedPool.length - 1; i >= 0; i--) {
            if (weightedPool[i] === selected) weightedPool.splice(i, 1);
        }
    }

    return winners;
};

client.resolveGiveawayMessage = async (giveaway) => {
    const guild = client.guilds.cache.get(giveaway.guildId) || await client.guilds.fetch(giveaway.guildId).catch(() => null);
    if (!guild) return null;

    const channel = guild.channels.cache.get(giveaway.channelId) || await guild.channels.fetch(giveaway.channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return null;

    const message = await channel.messages.fetch(giveaway.messageId).catch(() => null);
    if (!message) return null;

    return { guild, channel, message };
};

client.finalizeGiveaway = async (guildId, giveawayId) => {
    const giveaway = client.getGiveaway(guildId, giveawayId);
    if (!giveaway || giveaway.ended) return giveaway || null;

    giveaway.ended = true;
    const winners = await client.pickWeightedWinners(giveaway, giveaway.winnerCount || 1);
    giveaway.winnerIds = winners;
    client.upsertGiveaway(guildId, giveaway);

    const resolved = await client.resolveGiveawayMessage(giveaway);
    if (resolved) {
        const { channel, message } = resolved;
        await message.edit({
            embeds: [client.buildGiveawayEmbed(giveaway)],
            components: client.buildGiveawayComponents(giveaway)
        }).catch(() => null);

        if (winners.length) {
            await channel.send({
                content: `Congratulations ${winners.map(id => `<@${id}>`).join(', ')}! You won the **${giveaway.prize}**!`
            }).catch(() => null);
        } else {
            await channel.send({ content: `Giveaway **${giveaway.prize}** ended with no valid entries.` }).catch(() => null);
        }
    }

    client.cancelGiveawayTimer(guildId, giveawayId);

    return giveaway;
};

client.rerollGiveaway = async (guildId, giveawayId, count = 1) => {
    const giveaway = client.getGiveaway(guildId, giveawayId);
    if (!giveaway || !giveaway.ended) return { giveaway: null, winners: [] };

    const excluded = new Set(giveaway.winnerIds || []);
    const winners = await client.pickWeightedWinners(giveaway, Math.max(1, count), excluded);
    if (!winners.length) return { giveaway, winners: [] };

    giveaway.winnerIds = [...new Set([...(giveaway.winnerIds || []), ...winners])];
    client.upsertGiveaway(guildId, giveaway);

    return { giveaway, winners };
};

client.scheduleGiveaway = (giveaway) => {
    if (!giveaway || giveaway.ended) return;
    const timerKey = `${giveaway.guildId}:${giveaway.id}`;

    const existing = client.giveawayTimers.get(timerKey);
    if (existing) clearTimeout(existing);

    const delay = Math.max(0, Number(giveaway.endAt) - Date.now());
    const timer = setTimeout(() => {
        client.finalizeGiveaway(giveaway.guildId, giveaway.id)
            .catch(err => console.error('Failed to finalize giveaway:', err));
    }, delay);
    if (typeof timer.unref === 'function') timer.unref();
    client.giveawayTimers.set(timerKey, timer);
};

client.scheduleGiveawaysOnStartup = () => {
    for (const entries of client.giveaways.values()) {
        for (const giveaway of entries) {
            if (giveaway.ended) continue;
            if (Date.now() >= giveaway.endAt) {
                client.finalizeGiveaway(giveaway.guildId, giveaway.id)
                    .catch(err => console.error('Failed to finalize overdue giveaway:', err));
            } else {
                client.scheduleGiveaway(giveaway);
            }
        }
    }
};

client.loadReminders = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(remindersFile)) {
        fs.writeFileSync(remindersFile, '{}', 'utf8');
    }

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(remindersFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read reminders file:', err);
    }

    client.reminders.clear();
    for (const [id, entry] of Object.entries(parsed)) {
        if (!entry || typeof entry !== 'object') continue;

        const reminder = {
            id: String(entry.id || id),
            userId: String(entry.userId || ''),
            guildId: entry.guildId ? String(entry.guildId) : null,
            sourceChannelId: entry.sourceChannelId ? String(entry.sourceChannelId) : null,
            content: String(entry.content || '').trim(),
            createdAt: Number(entry.createdAt || Date.now()),
            nextAt: Number(entry.nextAt || 0),
            timezone: String(entry.timezone || '').trim(),
            tts: Boolean(entry.tts),
            intervalMs: Number(entry.intervalMs || 0) || null,
            expiresAt: Number(entry.expiresAt || 0) || null,
            status: String(entry.status || 'active'),
            targetKind: String(entry.targetKind || ''),
            targetId: String(entry.targetId || ''),
            confirmationChannelId: entry.confirmationChannelId ? String(entry.confirmationChannelId) : null,
            confirmationMessageId: entry.confirmationMessageId ? String(entry.confirmationMessageId) : null,
            lastTriggeredAt: Number(entry.lastTriggeredAt || 0) || null,
            canceledAt: Number(entry.canceledAt || 0) || null,
            completedAt: Number(entry.completedAt || 0) || null,
            media: entry.media && typeof entry.media === 'object'
                ? {
                    url: String(entry.media.url || '').trim(),
                    name: String(entry.media.name || 'media').trim(),
                    contentType: String(entry.media.contentType || '').trim()
                }
                : null
        };

        if (!reminder.id || !reminder.userId || !reminder.content || !reminder.targetKind || !reminder.targetId || !Number.isFinite(reminder.nextAt) || reminder.nextAt <= 0) {
            continue;
        }

        if (reminder.targetKind !== 'channel' && reminder.targetKind !== 'user') {
            continue;
        }

        if (reminder.status !== 'active' && reminder.status !== 'canceled' && reminder.status !== 'completed') {
            reminder.status = 'active';
        }

        client.reminders.set(reminder.id, reminder);
    }
};

client.saveReminders = () => {
    const out = {};
    for (const [id, entry] of client.reminders.entries()) {
        out[id] = entry;
    }
    fs.writeFileSync(remindersFile, JSON.stringify(out, null, 2), 'utf8');
};

client.loadAfkStates = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(afkFile)) {
        fs.writeFileSync(afkFile, '{}', 'utf8');
    }

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(afkFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read afk file:', err);
    }

    client.afkStates.clear();
    for (const [key, entry] of Object.entries(parsed || {})) {
        if (!entry || typeof entry !== 'object') continue;

        const guildId = String(entry.guildId || '').trim();
        const userId = String(entry.userId || '').trim();
        const message = String(entry.message || '').trim();
        if (!guildId || !userId || !message) continue;

        client.afkStates.set(key, {
            guildId,
            userId,
            message,
            setAt: Number(entry.setAt || Date.now()),
            returnEnabledAt: Number(entry.returnEnabledAt || 0),
            originalNickname: entry.originalNickname === null ? null : String(entry.originalNickname || '').trim(),
            notifyUsers: Array.isArray(entry.notifyUsers)
                ? entry.notifyUsers
                    .filter(item => item && typeof item === 'object')
                    .map(item => ({
                        userId: String(item.userId || '').trim(),
                        channelId: String(item.channelId || '').trim(),
                        createdAt: Number(item.createdAt || Date.now())
                    }))
                    .filter(item => item.userId && item.channelId)
                : [],
            leaveMessages: Array.isArray(entry.leaveMessages)
                ? entry.leaveMessages
                    .filter(item => item && typeof item === 'object')
                    .map(item => ({
                        fromUserId: String(item.fromUserId || '').trim(),
                        fromTag: String(item.fromTag || '').trim(),
                        channelId: String(item.channelId || '').trim(),
                        content: String(item.content || '').trim(),
                        createdAt: Number(item.createdAt || Date.now())
                    }))
                    .filter(item => item.fromUserId && item.content)
                : []
        });
    }
};

client.saveAfkStates = () => {
    const out = {};
    for (const [key, entry] of client.afkStates.entries()) {
        out[key] = entry;
    }
    fs.writeFileSync(afkFile, JSON.stringify(out, null, 2), 'utf8');
};

client.loadAfkUserSettings = () => {
    if (!fs.existsSync(afkSettingsFile)) {
        fs.writeFileSync(afkSettingsFile, '{}', 'utf8');
    }
    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(afkSettingsFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read afkSettings file:', err);
    }
    client.afkUserSettings.clear();
    for (const [key, entry] of Object.entries(parsed || {})) {
        if (!entry || typeof entry !== 'object') continue;
        client.afkUserSettings.set(key, { notifyButtonEnabled: entry.notifyButtonEnabled !== false });
    }
};

client.saveAfkUserSettings = () => {
    const out = {};
    for (const [key, entry] of client.afkUserSettings.entries()) {
        out[key] = entry;
    }
    fs.writeFileSync(afkSettingsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getAfkNotifyEnabled = (guildId, userId) => {
    const entry = client.afkUserSettings.get(getAfkStateKey(guildId, userId));
    return !entry || entry.notifyButtonEnabled !== false;
};

client.setAfkNotifyEnabled = (guildId, userId, enabled) => {
    const key = getAfkStateKey(guildId, userId);
    client.afkUserSettings.set(key, { notifyButtonEnabled: Boolean(enabled) });
    client.saveAfkUserSettings();
};

client.getAfkState = (guildId, userId) => {
    return client.afkStates.get(getAfkStateKey(guildId, userId)) || null;
};

client.setAfkState = (entry) => {
    if (!entry?.guildId || !entry?.userId) return null;
    const key = getAfkStateKey(entry.guildId, entry.userId);
    const next = {
        guildId: String(entry.guildId),
        userId: String(entry.userId),
        message: String(entry.message || '').trim(),
        setAt: Number(entry.setAt || Date.now()),
        returnEnabledAt: Number(entry.returnEnabledAt || (Date.now() + AFK_RETURN_GRACE_MS)),
        originalNickname: entry.originalNickname === null ? null : String(entry.originalNickname || '').trim(),
        notifyUsers: Array.isArray(entry.notifyUsers) ? entry.notifyUsers : [],
        leaveMessages: Array.isArray(entry.leaveMessages) ? entry.leaveMessages : []
    };
    client.afkStates.set(key, next);
    client.saveAfkStates();
    return next;
};

client.clearAfkState = (guildId, userId) => {
    const key = getAfkStateKey(guildId, userId);
    const existing = client.afkStates.get(key) || null;
    if (!existing) return null;

    client.afkStates.delete(key);
    client.afkSetCooldowns.set(key, Date.now() + AFK_REENABLE_COOLDOWN_MS);
    client.saveAfkStates();
    return existing;
};

client.addAfkNotificationSubscriber = (guildId, userId, subscriberUserId, channelId) => {
    const state = client.getAfkState(guildId, userId);
    if (!state) return false;

    const existing = Array.isArray(state.notifyUsers) ? state.notifyUsers : [];
    if (existing.some(item => item.userId === subscriberUserId && item.channelId === channelId)) {
        return false;
    }

    state.notifyUsers = [...existing, { userId: subscriberUserId, channelId, createdAt: Date.now() }].slice(-25);
    client.setAfkState(state);
    return true;
};

client.addAfkLeaveMessage = (guildId, userId, payload) => {
    const state = client.getAfkState(guildId, userId);
    if (!state) return false;

    const nextMessages = Array.isArray(state.leaveMessages) ? state.leaveMessages.slice(-24) : [];
    nextMessages.push({
        fromUserId: String(payload.fromUserId || '').trim(),
        fromTag: String(payload.fromTag || '').trim(),
        channelId: String(payload.channelId || '').trim(),
        content: String(payload.content || '').trim(),
        createdAt: Number(payload.createdAt || Date.now())
    });
    state.leaveMessages = nextMessages.filter(item => item.fromUserId && item.content);
    client.setAfkState(state);
    return true;
};

client.getReminder = (reminderId) => {
    if (!reminderId) return null;
    return client.reminders.get(String(reminderId)) || null;
};

client.upsertReminder = (entry) => {
    if (!entry?.id) return null;
    const id = String(entry.id);
    const merged = {
        ...(client.reminders.get(id) || {}),
        ...entry,
        id
    };
    client.reminders.set(id, merged);
    client.saveReminders();
    return merged;
};

client.cancelReminder = (reminderId) => {
    const reminder = client.getReminder(reminderId);
    if (!reminder) return null;
    reminder.status = 'canceled';
    reminder.canceledAt = Date.now();
    client.upsertReminder(reminder);

    const timer = client.reminderTimers.get(reminder.id);
    if (timer) clearTimeout(timer);
    client.reminderTimers.delete(reminder.id);
    return reminder;
};

client.completeReminder = (reminderId) => {
    const reminder = client.getReminder(reminderId);
    if (!reminder) return null;
    reminder.status = 'completed';
    reminder.completedAt = Date.now();
    client.upsertReminder(reminder);

    const timer = client.reminderTimers.get(reminder.id);
    if (timer) clearTimeout(timer);
    client.reminderTimers.delete(reminder.id);
    return reminder;
};

client.deliverReminder = async (reminderId) => {
    const reminder = client.getReminder(reminderId);
    if (!reminder || reminder.status !== 'active') return;

    const now = Date.now();

    let delivered = false;
    const reminderFiles = reminder.media?.url
        ? [{
            attachment: reminder.media.url,
            name: reminder.media.name || 'media'
        }]
        : [];
    try {
        if (reminder.targetKind === 'user') {
            const user = await client.users.fetch(reminder.targetId).catch(() => null);
            if (user) {
                await user.send({
                    content: String(reminder.content || ''),
                    files: reminderFiles,
                    tts: Boolean(reminder.tts),
                    allowedMentions: {
                        parse: [],
                        users: [],
                        roles: [],
                        repliedUser: false
                    }
                });
                delivered = true;
            }
        } else if (reminder.targetKind === 'channel') {
            const channel = await client.channels.fetch(reminder.targetId).catch(() => null);
            if (channel && channel.isTextBased()) {
                await channel.send({
                    content: String(reminder.content || ''),
                    files: reminderFiles,
                    tts: Boolean(reminder.tts),
                    allowedMentions: {
                        parse: [],
                        users: [],
                        roles: [],
                        repliedUser: false
                    }
                });
                delivered = true;
            }
        }
    } catch (err) {
        console.error(`Failed to deliver reminder ${reminder.id}:`, err);
    }

    if (!delivered) {
        client.completeReminder(reminder.id);
        return;
    }

    if (reminder.intervalMs && reminder.intervalMs > 0) {
        const nextAt = Math.max(now + 1000, Number(reminder.nextAt) + Number(reminder.intervalMs));
        if (reminder.expiresAt && nextAt > Number(reminder.expiresAt)) {
            client.completeReminder(reminder.id);
            return;
        }

        reminder.nextAt = nextAt;
        reminder.lastTriggeredAt = now;
        client.upsertReminder(reminder);
        client.scheduleReminder(reminder.id);
        return;
    }

    client.completeReminder(reminder.id);
};

client.scheduleReminder = (reminderId) => {
    const reminder = client.getReminder(reminderId);
    if (!reminder || reminder.status !== 'active') return;

    const existing = client.reminderTimers.get(reminder.id);
    if (existing) clearTimeout(existing);

    const remaining = Math.max(0, Number(reminder.nextAt) - Date.now());
    const maxDelay = 2_147_000_000;
    const delay = Math.min(remaining, maxDelay);

    const timer = setTimeout(async () => {
        const latest = client.getReminder(reminder.id);
        if (!latest || latest.status !== 'active') {
            client.reminderTimers.delete(reminder.id);
            return;
        }

        if (Date.now() + 1000 < Number(latest.nextAt)) {
            client.scheduleReminder(latest.id);
            return;
        }

        client.reminderTimers.delete(reminder.id);
        await client.deliverReminder(latest.id);
    }, delay);

    if (typeof timer.unref === 'function') timer.unref();
    client.reminderTimers.set(reminder.id, timer);
};

client.scheduleRemindersOnStartup = () => {
    for (const reminder of client.reminders.values()) {
        if (reminder.status !== 'active') continue;
        if (Date.now() >= Number(reminder.nextAt)) {
            client.deliverReminder(reminder.id).catch(err => console.error('Failed to deliver overdue reminder:', err));
        } else {
            client.scheduleReminder(reminder.id);
        }
    }
};

client.loadTempBans = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(tempBansFile)) fs.writeFileSync(tempBansFile, '[]', 'utf8');

    let entries = [];
    try {
        entries = JSON.parse(fs.readFileSync(tempBansFile, 'utf8') || '[]');
    } catch (err) {
        console.error('Failed to read temporary bans:', err);
    }

    client.tempBans.clear();
    for (const entry of Array.isArray(entries) ? entries : []) {
        if (!entry?.guildId || !entry?.userId || !Number(entry.unbanAt)) continue;
        client.tempBans.set(`${entry.guildId}:${entry.userId}`, entry);
    }
};

client.saveTempBans = () => {
    fs.writeFileSync(tempBansFile, JSON.stringify([...client.tempBans.values()], null, 2), 'utf8');
};

client.scheduleTempBanExpiry = (entry) => {
    if (!entry?.guildId || !entry?.userId) return;
    const key = `${entry.guildId}:${entry.userId}`;
    const existing = client.tempBanTimers.get(key);
    if (existing) clearTimeout(existing);

    const run = async () => {
        const latest = client.tempBans.get(key);
        if (!latest) return;
        const remaining = Number(latest.unbanAt) - Date.now();
        if (remaining > 0) {
            const timer = setTimeout(run, Math.min(remaining, 2_147_000_000));
            if (typeof timer.unref === 'function') timer.unref();
            client.tempBanTimers.set(key, timer);
            return;
        }

        client.tempBanTimers.delete(key);
        const guild = await client.guilds.fetch(latest.guildId).catch(() => null);
        if (guild) {
            await guild.members.unban(latest.userId, 'Temporary ban expired').catch(err => {
                if (err?.code !== 10026) console.error('Failed to auto-unban temporary ban:', err);
            });
        }
        client.tempBans.delete(key);
        client.saveTempBans();
    };

    run().catch(err => console.error('Failed to schedule temporary ban expiry:', err));
};

client.addTempBan = (entry) => {
    const stored = { ...entry, createdAt: entry.createdAt || Date.now() };
    client.tempBans.set(`${stored.guildId}:${stored.userId}`, stored);
    client.saveTempBans();
    client.scheduleTempBanExpiry(stored);
    return stored;
};

client.scheduleTempBansOnStartup = () => {
    for (const entry of client.tempBans.values()) client.scheduleTempBanExpiry(entry);
};

client.loadCommands = () => {
    client.commands.clear();
    client.slashCommands.clear();
    if (!fs.existsSync(commandsPath)) return;

    const commandFiles = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));
    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        try {
            delete require.cache[require.resolve(filePath)];
            const cmd = require(filePath);
            if (cmd && cmd.name && typeof cmd.execute === 'function') {
                client.commands.set(cmd.name, cmd);
                if (Array.isArray(cmd.aliases)) {
                    for (const alias of cmd.aliases) {
                        const aliasName = String(alias || '').trim().toLowerCase();
                        if (!aliasName) continue;
                        client.commands.set(aliasName, cmd);
                    }
                }
            }

            const registrationDefs = [cmd?.data, cmd?.contextData].filter(Boolean);
            if (registrationDefs.length) {
                for (const def of registrationDefs) {
                    const json = typeof def.toJSON === 'function' ? def.toJSON() : null;
                    if (!json?.name) continue;
                    client.slashCommands.set(json.name, cmd);
                }
            }
        } catch (err) {
            console.error(`Failed to load command ${file}:`, err);
        }
    }

    if (typeof client.rebuildPublicCommandNamesFromAccessLevels === 'function') {
        client.rebuildPublicCommandNamesFromAccessLevels();
    }
};

client.loadPermissions = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(permsFile)) {
        fs.writeFileSync(permsFile, '{}', 'utf8');
    }

    let raw = '{}';
    try {
        raw = fs.readFileSync(permsFile, 'utf8') || '{}';
    } catch (err) {
        console.error('Failed to read perms file:', err);
    }

    let parsed = {};
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        console.error('Failed to parse perms file:', err);
    }

    client.allowedRoles.clear();
    for (const [guildId, roleIds] of Object.entries(parsed)) {
        client.allowedRoles.set(guildId, Array.isArray(roleIds) ? new Set(roleIds) : null);
    }
};

client.savePermissions = () => {
    const out = {};
    for (const [guildId, roles] of client.allowedRoles.entries()) {
        out[guildId] = roles === null ? [] : Array.from(roles);
    }
    fs.writeFileSync(permsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.loadLogChannels = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(logsFile)) {
        fs.writeFileSync(logsFile, '{}', 'utf8');
    }
    try {
        raw = fs.readFileSync(logsFile, 'utf8') || '{}';
    } catch (err) {
        console.error('Failed to read logs file:', err);
    }

    let parsed = {};
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        console.error('Failed to parse logs file:', err);
    }

    client.logChannels.clear();
    for (const [guildId, channelId] of Object.entries(parsed)) {
        if (typeof channelId === 'string') {
            client.logChannels.set(guildId, channelId);
        }
    }
};

client.saveLogChannels = () => {
    const out = {};
    for (const [guildId, channelId] of client.logChannels.entries()) {
        out[guildId] = channelId;
    }
    fs.writeFileSync(logsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.loadModLogs = () => {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
    if (!fs.existsSync(modLogsFile)) {
        fs.writeFileSync(modLogsFile, '{}', 'utf8');
    }

    let raw = '{}';
    try {
        raw = fs.readFileSync(modLogsFile, 'utf8') || '{}';
    } catch (err) {
        console.error('Failed to read modlogs file:', err);
    }

    let parsed = {};
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        console.error('Failed to parse modlogs file:', err);
    }

    client.modLogs.clear();
    for (const [guildId, logs] of Object.entries(parsed)) {
        const loadedLogs = Array.isArray(logs) ? logs : [];
        const normalizedLogs = [];
        const orderedLogs = [...loadedLogs].reverse();
        for (let i = 0; i < orderedLogs.length; i++) {
            const entry = { ...orderedLogs[i] };
            entry.caseNumber = i + 1;
            normalizedLogs.push(entry);
        }
        client.modLogs.set(guildId, normalizedLogs.reverse());
    }
};

client.saveModLogs = () => {
    const out = {};
    for (const [guildId, logs] of client.modLogs.entries()) {
        out[guildId] = logs;
    }
    fs.writeFileSync(modLogsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.loadLinkedAccounts = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(linkedAccountsFile)) fs.writeFileSync(linkedAccountsFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(linkedAccountsFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to parse linked accounts file:', err);
    }

    client.linkedAccountGroups.clear();
    for (const [guildId, groups] of Object.entries(parsed || {})) {
        const normalizedGroups = Array.isArray(groups)
            ? groups.map(group => ({
                mainId: String(group?.mainId || ''),
                accountIds: [...new Set((Array.isArray(group?.accountIds) ? group.accountIds : [])
                    .map(String)
                    .filter(id => /^\d{17,20}$/.test(id)))],
                linkedAt: group?.linkedAt || null,
                linkedBy: group?.linkedBy || null
            })).filter(group => group.accountIds.length > 1)
            : [];
        client.linkedAccountGroups.set(guildId, normalizedGroups);
    }
};

client.saveLinkedAccounts = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    const output = {};
    for (const [guildId, groups] of client.linkedAccountGroups.entries()) {
        output[guildId] = groups;
    }
    fs.writeFileSync(linkedAccountsFile, JSON.stringify(output, null, 2), 'utf8');
};

client.getLinkedAccountIds = (guildId, userId) => {
    const normalizedUserId = String(userId || '').trim();
    if (!normalizedUserId) return [];

    const groups = client.linkedAccountGroups.get(String(guildId)) || [];
    const group = groups.find(entry => entry.accountIds.includes(normalizedUserId));
    return group ? [...group.accountIds] : [normalizedUserId];
};

client.linkAccounts = (guildId, mainId, altIds, linkedBy) => {
    const normalizedGuildId = String(guildId || '').trim();
    const normalizedMainId = String(mainId || '').trim();
    const normalizedIds = [...new Set([
        normalizedMainId,
        ...(Array.isArray(altIds) ? altIds : [])
    ].map(String).filter(id => /^\d{17,20}$/.test(id)))];

    if (!normalizedGuildId || !/^\d{17,20}$/.test(normalizedMainId) || normalizedIds.length < 2) {
        return null;
    }

    const groups = client.linkedAccountGroups.get(normalizedGuildId) || [];
    const matchingGroups = groups.filter(group => normalizedIds.some(id => group.accountIds.includes(id)));
    const mergedIds = [...new Set([
        ...normalizedIds,
        ...matchingGroups.flatMap(group => group.accountIds)
    ])];
    const remainingGroups = groups.filter(group => !matchingGroups.includes(group));
    remainingGroups.push({
        mainId: normalizedMainId,
        accountIds: mergedIds,
        linkedAt: new Date().toISOString(),
        linkedBy: String(linkedBy || '')
    });
    client.linkedAccountGroups.set(normalizedGuildId, remainingGroups);
    client.saveLinkedAccounts();
    return mergedIds;
};

client.unlinkAccount = (guildId, mainId, altId) => {
    const normalizedGuildId = String(guildId || '').trim();
    const normalizedMainId = String(mainId || '').trim();
    const normalizedAltId = String(altId || '').trim();
    const groups = client.linkedAccountGroups.get(normalizedGuildId) || [];
    const group = groups.find(entry =>
        entry.mainId === normalizedMainId
        && entry.accountIds.includes(normalizedAltId)
    );
    if (!group || normalizedMainId === normalizedAltId) return null;

    group.accountIds = group.accountIds.filter(id => id !== normalizedAltId);
    const remainingGroups = group.accountIds.length > 1
        ? groups
        : groups.filter(entry => entry !== group);
    client.linkedAccountGroups.set(normalizedGuildId, remainingGroups);
    client.saveLinkedAccounts();
    return group.accountIds;
};

client.getLinkedInfractionGroups = (guildId, userId, ruleKey) => {
    const linkedIds = client.getLinkedAccountIds(guildId, userId);
    const logs = client.getModLogs(guildId) || [];
    const groups = new Map();
    for (const entry of logs) {
        const action = String(entry.action || '').trim().toLowerCase();
        if (!linkedIds.includes(String(entry.userId || ''))
            || !['mute', 'infraction'].includes(action)
            || entry.infractionRule !== ruleKey
            || entry.infractionClearedOnEarlyUnmute
            || entry.infractionRemoved) {
            continue;
        }

        const actionKey = entry.linkedActionId
            ? `linked:${entry.linkedActionId}`
            : `case:${entry.caseNumber ?? entry.caseId ?? `${entry.userId}:${entry.timestamp}`}`;
        if (!groups.has(actionKey)) groups.set(actionKey, []);
        groups.get(actionKey).push(entry);
    }
    return [...groups.values()];
};

client.getLinkedInfractionCount = (guildId, userId, ruleKey) =>
    client.getLinkedInfractionGroups(guildId, userId, ruleKey).length;

client.removeLinkedInfractionLevels = (guildId, userId, ruleKey, level, removedBy) => {
    const groups = client.getLinkedInfractionGroups(guildId, userId, ruleKey);
    const groupsToRemove = groups.slice(0, Math.max(0, Number(level) || 0));
    const removedAt = new Date().toISOString();
    for (const entries of groupsToRemove) {
        for (const entry of entries) {
            entry.infractionRemoved = true;
            entry.infractionRemovedAt = removedAt;
            entry.infractionRemovedBy = String(removedBy || '');
        }
    }
    if (groupsToRemove.length) client.saveModLogs();
    return groupsToRemove.length;
};

client.propagateLinkedModerationAction = async (guildId, entry) => {
    if (entry?.linkedPropagation) return [];

    const action = String(entry?.action || '').trim().toLowerCase();
    if (!['mute', 'ban', 'temp ban'].includes(action)) return [];

    const linkedIds = client.getLinkedAccountIds(guildId, entry.userId);
    if (linkedIds.length < 2) return [];

    const guild = client.guilds.cache.get(String(guildId));
    if (!guild) return [];

    const linkedActionId = entry.linkedActionId || `${guildId}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const affectedIds = linkedIds.filter(userId => String(userId) !== String(entry.userId));
    const results = [];
    const reason = `${entry.reason || 'Linked account moderation action'} [Linked account action]`;
    const durationMs = action === 'mute' || action === 'temp ban'
        ? parseModerationDurationMs(entry.duration)
        : null;
    const entryTimestamp = new Date(entry.timestamp || '').getTime();

    for (const userId of affectedIds) {
        try {
            const alreadyPropagated = (client.getModLogs(guildId) || []).some(existing =>
                existing.linkedPropagation
                && String(existing.linkedSourceUserId || '') === String(entry.userId)
                && String(existing.userId || '') === String(userId)
                && String(existing.action || '').trim().toLowerCase() === action
                && (!Number.isFinite(entryTimestamp)
                    || Math.abs(new Date(existing.timestamp || '').getTime() - entryTimestamp) <= 30_000)
            );
            if (alreadyPropagated) {
                results.push({ userId, success: true, skipped: true });
                continue;
            }

            if (action === 'mute') {
                if (!durationMs) throw new Error('The original mute duration could not be parsed.');
                const member = await guild.members.fetch(userId).catch(() => null);
                if (!member) throw new Error('Account is not a member of this server.');
                await member.timeout(durationMs, reason);
            } else {
                await guild.members.ban(userId, { reason });
                if (action === 'temp ban' && durationMs && typeof client.addTempBan === 'function') {
                    const user = await client.users.fetch(userId).catch(() => null);
                    client.addTempBan({
                        guildId,
                        userId,
                        userTag: user?.tag || `<@${userId}>`,
                        unbanAt: Date.now() + durationMs
                    });
                }
            }

            const user = await client.users.fetch(userId).catch(() => null);
            results.push({ userId, success: true });
            const propagatedEntry = { ...entry };
            delete propagatedEntry.caseNumber;
            client.addModLog(guildId, {
                ...propagatedEntry,
                userId,
                userTag: user?.tag || `<@${userId}>`,
                linkedActionId,
                linkedPropagation: true,
                linkedSourceUserId: String(entry.userId),
                linkedAccountIds: linkedIds,
                reason
            });
        } catch (error) {
            results.push({ userId, success: false, error: error.message || 'Unknown error' });
        }
    }

    entry.linkedActionId = linkedActionId;
    entry.linkedAccountIds = linkedIds;
    entry.linkedActionResults = results;
    client.saveModLogs();
    return results;
};

client.propagateLinkedUnmute = async (guildId, entry) => {
    if (entry?.linkedPropagation) return [];

    const linkedIds = client.getLinkedAccountIds(guildId, entry.userId);
    if (linkedIds.length < 2) return [];

    const guild = client.guilds.cache.get(String(guildId));
    if (!guild) return [];

    const linkedActionId = entry.linkedActionId || `${guildId}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const affectedIds = linkedIds.filter(userId => String(userId) !== String(entry.userId));
    const results = [];

    for (const userId of affectedIds) {
        try {
            const member = await guild.members.fetch(userId).catch(() => null);
            if (!member) throw new Error('Account is not a member of this server.');

            await member.timeout(null, 'Unmuted through linked account synchronization');
            if (typeof client.markLatestInfractionMuteAsAppealed === 'function') {
                client.markLatestInfractionMuteAsAppealed(guildId, userId, Date.now());
            }

            const user = await client.users.fetch(userId).catch(() => null);
            results.push({ userId, success: true });
            const propagatedEntry = { ...entry };
            delete propagatedEntry.caseNumber;
            client.addModLog(guildId, {
                ...propagatedEntry,
                userId,
                userTag: user?.tag || `<@${userId}>`,
                linkedActionId,
                linkedPropagation: true,
                linkedSourceUserId: String(entry.userId),
                linkedAccountIds: linkedIds
            });
        } catch (error) {
            results.push({ userId, success: false, error: error.message || 'Unknown error' });
        }
    }

    entry.linkedActionId = linkedActionId;
    entry.linkedAccountIds = linkedIds;
    entry.linkedActionResults = results;
    client.saveModLogs();
    return results;
};

client.getNextModCaseNumber = (guildId) => {
    const logs = client.modLogs.get(guildId) || [];
    let maxNumber = 0;
    for (const log of logs) {
        const candidate = Number(log.caseNumber ?? log.caseId);
        if (Number.isInteger(candidate) && candidate > maxNumber) {
            maxNumber = candidate;
        }
    }
    return maxNumber + 1;
};

client.addModLog = (guildId, entry) => {
    const logs = client.modLogs.get(guildId) || [];
    const caseNumber = client.getNextModCaseNumber(guildId);
    const linkedIds = client.getLinkedAccountIds(guildId, entry?.userId);
    const linkedActionId = entry?.linkedActionId
        || (linkedIds.length > 1 ? `${guildId}:${Date.now()}:${Math.random().toString(36).slice(2)}` : null);
    const newEntry = {
        caseNumber,
        ...entry,
        ...(linkedActionId ? { linkedActionId, linkedAccountIds: linkedIds } : {})
    };
    logs.unshift(newEntry);
    client.modLogs.set(guildId, logs);
    client.saveModLogs();

    if (!newEntry.linkedPropagation && !newEntry.skipLinkedPropagation) {
        const propagation = String(newEntry.action || '').trim().toLowerCase() === 'unmute'
            ? client.propagateLinkedUnmute(guildId, newEntry)
            : client.propagateLinkedModerationAction(guildId, newEntry);
        propagation
            .catch(err => console.error('[LinkedModeration] Failed to propagate action:', err));
    }

    // Trello blacklist actions are game bans, not Discord server bans, so keep them out of the cross-server audit log.
    if (newEntry.source !== 'trello_blacklist' && typeof client.logGlobalModerationAudit === 'function') {
        client.logGlobalModerationAudit(guildId, newEntry)
            .catch(err => console.error('[GlobalAudit] Failed to write moderation audit log:', err));
    }
};

client.getModLogs = (guildId, userId) => {
    const logs = client.modLogs.get(guildId) || [];
    if (!userId) return logs;
    return logs.filter(log => log.userId === userId);
};

client.removeModLogCase = (guildId, caseNumber, userId = null) => {
    const logs = client.modLogs.get(guildId) || [];
    const caseIndex = logs.findIndex((log) => {
        const sameCase = String(log.caseNumber ?? log.caseId) === String(caseNumber);
        const sameUser = !userId || String(log.userId) === String(userId);
        return sameCase && sameUser;
    });

    if (caseIndex === -1) return null;

    const [removedLog] = logs.splice(caseIndex, 1);
    client.modLogs.set(guildId, logs);
    client.saveModLogs();
    return removedLog;
};

function parseModerationDurationMs(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (!raw) return null;

    const compact = parseDurationMs(raw);
    if (compact) return compact;

    const wordMatch = raw.match(/^(\d+)\s*(second|seconds|minute|minutes|hour|hours|day|days)$/i);
    if (!wordMatch) return null;

    const amount = Number(wordMatch[1]);
    const unit = String(wordMatch[2] || '').toLowerCase();
    if (!Number.isFinite(amount) || amount <= 0) return null;

    if (unit.startsWith('second')) return amount * 1000;
    if (unit.startsWith('minute')) return amount * 60 * 1000;
    if (unit.startsWith('hour')) return amount * 60 * 60 * 1000;
    if (unit.startsWith('day')) return amount * 24 * 60 * 60 * 1000;
    return null;
}

client.markLatestInfractionMuteAsAppealed = (guildId, userId, unmutedAtMs = Date.now()) => {
    const logs = client.modLogs.get(guildId) || [];
    const unmutedAt = Number(unmutedAtMs || Date.now());

    for (const log of logs) {
        const action = String(log?.action || '').trim().toLowerCase();
        if (action !== 'mute') continue;
        if (String(log?.userId || '') !== String(userId)) continue;
        if (!log?.infractionRule) continue;
        if (log?.infractionClearedOnEarlyUnmute) continue;

        const startTs = new Date(log.timestamp || '').getTime();
        if (!Number.isFinite(startTs)) continue;

        const durationMs = parseModerationDurationMs(log.duration);
        if (!durationMs) continue;

        const muteEndsAt = startTs + durationMs;
        if (muteEndsAt <= unmutedAt) continue;

        log.infractionClearedOnEarlyUnmute = true;
        log.infractionClearedAt = new Date(unmutedAt).toISOString();
        client.modLogs.set(guildId, logs);
        client.saveModLogs();
        return log;
    }

    return null;
};

client.resetAllInfractionProgress = (guildId) => {
    const logs = client.modLogs.get(guildId) || [];
    let resetCount = 0;

    for (const log of logs) {
        const hadInfractionData = Object.prototype.hasOwnProperty.call(log, 'infractionRule')
            || Object.prototype.hasOwnProperty.call(log, 'infractionRuleLabel')
            || Object.prototype.hasOwnProperty.call(log, 'infractionCount');
        if (!hadInfractionData) continue;

        delete log.infractionRule;
        delete log.infractionRuleLabel;
        delete log.infractionCount;
        resetCount += 1;
    }

    if (resetCount > 0) {
        client.modLogs.set(guildId, logs);
        client.saveModLogs();
    }

    return {
        resetCount,
        totalCases: logs.length
    };
};

function parseScheduleTimeParts(input) {
    const raw = String(input || '').trim();
    if (!/^\d{1,2}:\d{2}$/.test(raw)) return null;
    const [hours, minutes] = raw.split(':').map(Number);
    if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return { hours, minutes };
}

function getTimezoneOffsetMinutes(timezone) {
    const raw = String(timezone || '').trim();
    if (!raw) return 0;
    const normalized = raw.toUpperCase();
    if (normalized === 'EST' || normalized === 'EDT') return -5 * 60;
    if (normalized === 'UTC') return 0;
    if (/^UTC[+-]/i.test(normalized)) {
        const match = normalized.match(/^UTC([+-])(\d{1,2})(?::?(\d{2}))?$/i);
        if (!match) return 0;
        const sign = match[1] === '-' ? -1 : 1;
        const hours = Number(match[2] || 0);
        const minutes = Number(match[3] || 0);
        return sign * (hours * 60 + minutes);
    }
    if (/^[+-]\d{2}:?\d{2}$/.test(raw)) {
        const match = raw.match(/^([+-])(\d{2}):?(\d{2})$/);
        if (!match) return 0;
        const sign = match[1] === '-' ? -1 : 1;
        return sign * ((Number(match[2]) * 60) + Number(match[3] || 0));
    }
    return 0;
}

function addCalendarMonths(date, months) {
    const result = new Date(date.getTime());
    const originalDay = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + months);
    const lastDayOfTargetMonth = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
    result.setUTCDate(Math.min(originalDay, lastDayOfTargetMonth));
    return result;
}

function resolveScheduleNextRun(schedule) {
    if (!schedule || !schedule.enabled) return null;

    const intervalMonths = Number(schedule.intervalMonths || 1);
    const startDate = String(schedule.startDate || '').trim();
    const startTime = String(schedule.startTime || '00:00').trim();
    const timeParts = parseScheduleTimeParts(startTime);
    if (!startDate || !timeParts) return null;

    const [year, month, day] = startDate.split('-').map(Number);
    if (!year || !month || !day) return null;

    const offsetMinutes = getTimezoneOffsetMinutes(schedule.timezone || 'EST');
    const localDate = new Date(Date.UTC(year, month - 1, day, timeParts.hours, timeParts.minutes, 0, 0));
    if (localDate.getUTCFullYear() !== year
        || localDate.getUTCMonth() !== month - 1
        || localDate.getUTCDate() !== day
        || localDate.getUTCHours() !== timeParts.hours
        || localDate.getUTCMinutes() !== timeParts.minutes) return null;
    const localTimestamp = localDate.getTime() - (offsetMinutes * 60 * 1000);

    const now = Date.now();
    let next = new Date(localTimestamp);
    if (next.getTime() <= now) {
        let candidate = new Date(localDate.getTime());
        const jump = Math.max(1, intervalMonths || 1);
        while ((candidate.getTime() - (offsetMinutes * 60 * 1000)) <= now) {
            candidate = addCalendarMonths(candidate, jump);
        }
        next = new Date(candidate.getTime() - (offsetMinutes * 60 * 1000));
    }

    return next.toISOString();
}

client.getInfractionResetSchedule = (guildId) => {
    if (!guildId) return null;
    const schedule = client.infractionResetSchedules.get(guildId) || null;
    if (!schedule) return null;
    return {
        ...schedule,
        nextRunAt: resolveScheduleNextRun(schedule)
    };
};

client.setInfractionResetSchedule = (guildId, schedule) => {
    if (!guildId) return null;
    const intervalMonths = Math.max(1, Number(schedule?.intervalMonths || 1));
    const startDate = String(schedule?.startDate || '').trim();
    const startTime = String(schedule?.startTime || '00:00').trim();
    const timezone = String(schedule?.timezone || 'EST').trim() || 'EST';

    const nextSchedule = {
        enabled: Boolean(schedule?.enabled),
        intervalMonths,
        startDate,
        startTime,
        timezone,
        nextRunAt: null
    };

    if (nextSchedule.enabled) {
        nextSchedule.nextRunAt = resolveScheduleNextRun(nextSchedule);
    }

    client.infractionResetSchedules.set(guildId, nextSchedule);
    return { ...nextSchedule, nextRunAt: nextSchedule.nextRunAt };
};

client.scheduleInfractionResetForGuild = (guildId) => {
    if (!guildId) return null;
    const existing = client.infractionResetTimers.get(guildId);
    if (existing) {
        clearTimeout(existing);
        client.infractionResetTimers.delete(guildId);
    }

    const schedule = client.getInfractionResetSchedule(guildId);
    if (!schedule || !schedule.enabled || !schedule.nextRunAt) return null;

    const delayMs = new Date(schedule.nextRunAt).getTime() - Date.now();
    const maxTimeoutMs = 2_147_483_647;
    const safeDelayMs = Math.max(1, Math.min(maxTimeoutMs, delayMs));
    const timer = setTimeout(() => {
        if (delayMs > maxTimeoutMs) {
            client.scheduleInfractionResetForGuild(guildId);
            return;
        }

        const result = client.resetAllInfractionProgress(guildId);
        const nextSchedule = client.getInfractionResetSchedule(guildId);
        if (!nextSchedule || !nextSchedule.enabled) return;

        client.scheduleInfractionResetForGuild(guildId);
        console.log(`[InfractionReset] Guild ${guildId} reset completed: ${result.resetCount}/${result.totalCases} cases.`);
    }, safeDelayMs);

    client.infractionResetTimers.set(guildId, timer);
    return timer;
};

client.getAllowedRoleIds = (guildId) => {
    if (!client.allowedRoles.has(guildId)) return null;
    return client.allowedRoles.get(guildId);
};

client.getLogChannelId = (guildId) => {
    return client.logChannels.get(guildId) || null;
};

client.logToChannel = async (guild, payload) => {
    if (!guild) return;
    const channelId = client.getLogChannelId(guild.id);
    if (!channelId) return;

    let channel = guild.channels.cache.get(channelId);
    if (!channel) {
        try {
            channel = await guild.channels.fetch(channelId);
        } catch (err) {
            console.error(`Failed to fetch log channel for guild ${guild.id}:`, err);
            return;
        }
    }

    if (!channel || !channel.isTextBased()) return;
    try {
        const safeAllowedMentions = {
            parse: [],
            users: [],
            roles: [],
            repliedUser: false
        };

        if (typeof payload === 'string') {
            await channel.send({ content: payload, allowedMentions: safeAllowedMentions });
        } else {
            await channel.send({ ...payload, allowedMentions: safeAllowedMentions });
        }
    } catch (err) {
        console.error(`Failed to send log payload to channel ${channelId} in guild ${guild.id}:`, err);
    }
};

client.logGlobalModerationAudit = async (sourceGuildId, logEntry) => {
    const hqGuildId = process.env.HQ_GUILD_ID || config.hqGuildId || HQ_GUILD_ID_DEFAULT;
    const hqGlobalLogChannelId = process.env.HQ_GLOBAL_LOG_CHANNEL_ID || config.hqGlobalLogChannelId || HQ_GLOBAL_LOG_CHANNEL_ID_DEFAULT;
    if (!hqGuildId || !hqGlobalLogChannelId) {
        return;
    }

    let channel;
    try {
        channel = await client.channels.fetch(hqGlobalLogChannelId);
    } catch (err) {
        console.error(`[GlobalAudit] Failed to fetch HQ global log channel ${hqGlobalLogChannelId}:`, err);
        return;
    }

    if (!channel || !channel.isTextBased()) {
        console.error(`[GlobalAudit] Channel ${hqGlobalLogChannelId} is not text-based or is inaccessible.`);
        return;
    }

    if (channel.guildId !== hqGuildId) {
        console.error(`[GlobalAudit] Channel guild mismatch. Channel guild: ${channel.guildId}, expected HQ guild: ${hqGuildId}.`);
        return;
    }

    const now = new Date();
    const usedAtUnix = Math.floor(now.getTime() / 1000);
    const action = logEntry?.action || 'Unknown';
    const moderatorTag = logEntry?.moderatorTag || 'Unknown Moderator';
    const moderatorId = logEntry?.moderatorId || 'Unknown ID';
    const userTag = logEntry?.userTag || 'Unknown User';
    const userId = logEntry?.userId || 'Unknown ID';
    const sourceGuild = sourceGuildId ? client.guilds.cache.get(sourceGuildId) : null;
    const sourceGuildName = sourceGuild?.name || 'Unknown Server';
    const normalizedAction = String(action).toLowerCase();
    const canUndo = normalizedAction === 'mute' || normalizedAction === 'ban';

    const fields = [
        { name: 'Moderator', value: `${moderatorTag} (${moderatorId})`, inline: false },
        { name: 'Source Server', value: `${sourceGuildName} (${sourceGuildId || 'Unknown Guild ID'})`, inline: false },
        { name: 'Action', value: action, inline: false },
        { name: 'Target User', value: `${userTag} (${userId})`, inline: false }
    ];

    if (logEntry?.reason) {
        fields.push({ name: 'Reason', value: String(logEntry.reason), inline: false });
    }
    if (logEntry?.duration) {
        fields.push({ name: 'Duration', value: String(logEntry.duration), inline: false });
    }
    if (Number.isInteger(logEntry?.count) || (typeof logEntry?.count === 'number' && !Number.isNaN(logEntry.count))) {
        fields.push({ name: 'Count', value: String(logEntry.count), inline: false });
    }
    if (logEntry?.channelId) {
        fields.push({ name: 'Channel', value: `<#${logEntry.channelId}> (${logEntry.channelId})`, inline: false });
    }
    fields.push({ name: 'Used At', value: `<t:${usedAtUnix}:F>`, inline: false });

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Moderation Log')
        .setDescription('Cross-server moderation activity was recorded')
        .addFields(fields)
        .setTimestamp(now);

    let components = [];
    let undoKey = null;
    if (canUndo && sourceGuildId && userId && moderatorId) {
        undoKey = `globalmod_undo_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`globalmod_undo:${undoKey}`)
                .setLabel('Undo')
                .setStyle(ButtonStyle.Danger)
        );
        components = [row];

        client.pendingGlobalModUndoActions.set(undoKey, {
            sourceGuildId,
            action,
            userId,
            userTag
        });

        const expiryTimer = setTimeout(() => {
            client.pendingGlobalModUndoActions.delete(undoKey);
        }, 24 * 60 * 60 * 1000);
        if (typeof expiryTimer.unref === 'function') expiryTimer.unref();
    }

    try {
        await channel.send({
            embeds: [embed],
            components,
            allowedMentions: {
                parse: [],
                users: [],
                roles: [],
                repliedUser: false
            }
        });
    } catch (err) {
        if (undoKey) client.pendingGlobalModUndoActions.delete(undoKey);
        throw err;
    }
};

client.logPermsAudit = async (interaction, selectedRoleNames, previousConfig) => {
    const hqGuildId = process.env.HQ_GUILD_ID || config.hqGuildId || HQ_GUILD_ID_DEFAULT;
    const hqPermsLogChannelId = process.env.HQ_PERMS_LOG_CHANNEL_ID || config.hqPermsLogChannelId || HQ_PERMS_LOG_CHANNEL_ID_DEFAULT;
    if (!hqGuildId || !hqPermsLogChannelId) {
        console.warn('[PermsAudit] Missing HQ_GUILD_ID/hqGuildId or HQ_PERMS_LOG_CHANNEL_ID/hqPermsLogChannelId. Skipping perms audit log.');
        return;
    }

    let channel;
    try {
        channel = await client.channels.fetch(hqPermsLogChannelId);
    } catch (err) {
        console.error(`[PermsAudit] Failed to fetch HQ perms log channel ${hqPermsLogChannelId}:`, err);
        return;
    }

    if (!channel || !channel.isTextBased()) {
        console.error(`[PermsAudit] Channel ${hqPermsLogChannelId} is not text-based or is inaccessible.`);
        return;
    }

    if (channel.guildId !== hqGuildId) {
        console.error(`[PermsAudit] Channel guild mismatch. Channel guild: ${channel.guildId}, expected HQ guild: ${hqGuildId}.`);
        return;
    }

    const now = new Date();
    const unix = Math.floor(now.getTime() / 1000);
    const actorTag = interaction.user?.tag || interaction.user?.username || 'Unknown User';
    const sourceGuildName = interaction.guild?.name || 'Unknown Server';
    const sourceGuildId = interaction.guildId || 'Unknown Guild ID';
    const rolesText = selectedRoleNames.length
        ? selectedRoleNames.join(', ')
        : 'none (command access restricted to server admins only)';
    const undoKey = `perms_undo_${interaction.id}`;

    try {
        const embed = new EmbedBuilder()
            .setColor(0x000000)
            .setTitle('Perms Updated')
            .setDescription('Cross-server permission roles were updated')
            .addFields(
                { name: 'Moderator', value: `${actorTag} (${interaction.user.id})`, inline: false },
                { name: 'Source Server', value: `${sourceGuildName} (${sourceGuildId})`, inline: false },
                { name: 'Updated Roles', value: rolesText, inline: false },
                { name: 'Used At', value: `<t:${unix}:F>`, inline: false }
            )
            .setTimestamp(now);

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`perms_undo:${undoKey}`)
                .setLabel('Undo')
                .setStyle(ButtonStyle.Danger)
        );

        client.pendingPermsUndoActions.set(undoKey, {
            sourceGuildId,
            previousRoleIds: previousConfig.previousRoleIds,
            hadExistingPermConfig: previousConfig.hadExistingPermConfig
        });

        const expiryTimer = setTimeout(() => {
            client.pendingPermsUndoActions.delete(undoKey);
        }, 24 * 60 * 60 * 1000);
        if (typeof expiryTimer.unref === 'function') expiryTimer.unref();

        await channel.send({
            embeds: [embed],
            components: [row],
            allowedMentions: {
                parse: [],
                users: [],
                roles: [],
                repliedUser: false
            }
        });
        console.log(`[PermsAudit] Logged /perms update from guild ${sourceGuildId} to HQ channel ${hqPermsLogChannelId}.`);
    } catch (err) {
        client.pendingPermsUndoActions.delete(undoKey);
        console.error('[PermsAudit] Failed to write /perms HQ audit log:', err);
    }
};

client.isMemberAllowed = (member) => {
    if (!member || !member.guild) return false;
    const allowed = client.getAllowedRoleIds(member.guild.id);
    if (allowed === null) return true;
    if (allowed.size === 0) {
        const hasTrelloRoleName = member.roles.cache.some(role => client.trelloModeratorLevelPermRoleNames.has(String(role.name || '').toLowerCase()));
        return member.permissions.has(PermissionsBitField.Flags.Administrator) || member.permissions.has(PermissionsBitField.Flags.ManageGuild) || hasTrelloRoleName;
    }
    return member.roles.cache.some(role => allowed.has(role.id) || client.trelloModeratorLevelPermRoleNames.has(String(role.name || '').toLowerCase()));
};

client.loadBoostChannels = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(boostChannelFile)) fs.writeFileSync(boostChannelFile, '{}', 'utf8');
    let parsed = {};
    try { parsed = JSON.parse(fs.readFileSync(boostChannelFile, 'utf8') || '{}'); } catch (err) { console.error('Failed to read boostchannel file:', err); }
    client.boostChannels.clear();
    for (const [guildId, channelId] of Object.entries(parsed)) {
        if (typeof channelId === 'string') client.boostChannels.set(guildId, channelId);
    }
};

client.saveBoostChannels = () => {
    const out = {};
    for (const [guildId, channelId] of client.boostChannels.entries()) out[guildId] = channelId;
    fs.writeFileSync(boostChannelFile, JSON.stringify(out, null, 2), 'utf8');
};

client.loadContentReactChannels = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(contentReactChannelFile)) fs.writeFileSync(contentReactChannelFile, '{}', 'utf8');
    let parsed = {};
    try { parsed = JSON.parse(fs.readFileSync(contentReactChannelFile, 'utf8') || '{}'); } catch (err) { console.error('Failed to read content reaction channel file:', err); }
    client.contentReactChannels.clear();
    for (const [guildId, channelId] of Object.entries(parsed)) {
        if (typeof channelId === 'string') client.contentReactChannels.set(guildId, channelId);
    }
};

client.saveContentReactChannels = () => {
    const out = {};
    for (const [guildId, channelId] of client.contentReactChannels.entries()) out[guildId] = channelId;
    fs.writeFileSync(contentReactChannelFile, JSON.stringify(out, null, 2), 'utf8');
};

client.loadFanartChannels = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(fanartChannelFile)) fs.writeFileSync(fanartChannelFile, '{}', 'utf8');
    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(fanartChannelFile, 'utf8') || '{}');
    } catch (error) {
        console.error('Failed to read fanart channel file:', error);
    }
    client.fanartChannels.clear();
    for (const [guildId, channelId] of Object.entries(parsed)) {
        if (typeof channelId === 'string') client.fanartChannels.set(guildId, channelId);
    }
};

client.saveFanartChannels = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    fs.writeFileSync(fanartChannelFile, JSON.stringify(Object.fromEntries(client.fanartChannels), null, 2), 'utf8');
};

client.loadForumPings = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(forumPingsFile)) fs.writeFileSync(forumPingsFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(forumPingsFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read forum pings file:', err);
    }

    client.forumPings.clear();
    for (const [guildId, entries] of Object.entries(parsed)) {
        if (!entries || typeof entries !== 'object') continue;
        const channelMap = new Map();
        for (const [channelId, roleId] of Object.entries(entries)) {
            if (roleId) channelMap.set(String(channelId), String(roleId));
        }
        if (channelMap.size) client.forumPings.set(String(guildId), channelMap);
    }
};

client.saveForumPings = () => {
    const out = {};
    for (const [guildId, channelMap] of client.forumPings.entries()) {
        out[guildId] = Object.fromEntries(channelMap);
    }
    fs.writeFileSync(forumPingsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getForumPingRoleId = (guildId, channelId) => {
    return client.forumPings.get(String(guildId))?.get(String(channelId)) || null;
};

client.setForumPing = (guildId, channelId, roleId) => {
    const channelMap = client.forumPings.get(String(guildId)) || new Map();
    channelMap.set(String(channelId), String(roleId));
    client.forumPings.set(String(guildId), channelMap);
    client.saveForumPings();
};

client.clearForumPing = (guildId, channelId) => {
    const channelMap = client.forumPings.get(String(guildId));
    if (!channelMap) return false;
    const removed = channelMap.delete(String(channelId));
    if (removed) client.saveForumPings();
    return removed;
};

const FORUM_CLOSE_SOLVED_TAG_ID = '1542309566438576128';
const FORUM_CLOSE_NO_REASON_TAG_ID = '1542316857019859159';
const FORUM_CLOSE_TRANSCRIPT_CHANNEL_ID = '964450455247794246';

client.isForumPingThread = (thread) => {
    return Boolean(thread?.guildId && thread.parentId && client.getForumPingRoleId(thread.guildId, thread.parentId));
};

client.buildForumPingCloseRow = (threadId) => new ActionRowBuilder().addComponents(
    new ButtonBuilder()
        .setCustomId(`forumping_close:${threadId}`)
        .setLabel('Close')
        .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
        .setCustomId(`forumping_close_reason:${threadId}`)
        .setLabel('Close With Reason')
        .setStyle(ButtonStyle.Danger)
);

client.closeForumPost = async ({ thread, closedBy, reason = null, tagId = FORUM_CLOSE_SOLVED_TAG_ID }) => {
    if (!thread) return { success: false, error: 'Thread not found.' };
    if (thread.locked) return { success: false, error: 'This post is already closed.' };

    try {
        const existingTags = Array.isArray(thread.appliedTags) ? thread.appliedTags : [];
        if (!existingTags.includes(tagId) && existingTags.length < 5) {
            await thread.setAppliedTags([...existingTags, tagId]).catch(err => console.error(`Failed to tag forum post ${thread.id} as closed:`, err));
        }

        await thread.setLocked(true, reason || 'Closed');

        const embed = new EmbedBuilder()
            .setColor(0x000000)
            .setTitle('Exploiter Report Closed')
            .addFields(
                { name: 'Post', value: `${thread} (${thread.name})`, inline: false },
                { name: 'Forum Channel', value: thread.parentId ? `<#${thread.parentId}>` : 'Unknown', inline: true },
                { name: 'Closed By', value: `<@${closedBy.id}>`, inline: true },
                { name: 'Reason', value: reason ? reason.slice(0, 1024) : 'N/A', inline: false }
            )
            .setTimestamp();

        const transcriptChannel = await client.channels.fetch(FORUM_CLOSE_TRANSCRIPT_CHANNEL_ID).catch(() => null);
        const transcriptPromise = transcriptChannel?.isTextBased()
            ? transcriptChannel.send({
                embeds: [embed],
                components: [new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setLabel('View Ticket')
                        .setStyle(ButtonStyle.Link)
                        .setURL(thread.url)
                )]
            }).catch(err => console.error('Failed to send forum close transcript log:', err))
            : Promise.resolve();

        const creatorId = thread.ownerId;
        const creator = creatorId && creatorId !== client.user.id
            ? await client.users.fetch(creatorId).catch(() => null)
            : null;
        const dmPromise = creator
            ? creator.send({ embeds: [embed] }).catch(err => console.error(`Failed to DM forum post creator ${creatorId} about closure:`, err))
            : Promise.resolve();

        if (transcriptChannel?.isTextBased()) {
            await transcriptPromise;
        }

        try {
            const threadMembers = await thread.members.fetch();
            if (creatorId && creatorId !== client.user.id) {
                await thread.members.remove(creatorId).catch(err => console.error(`Failed to remove forum post creator ${creatorId} from thread ${thread.id}:`, err));
            }

            const remainingMemberIds = [...threadMembers.keys()]
                .filter(memberId => memberId !== client.user.id && memberId !== creatorId);
            await Promise.all(remainingMemberIds.map(memberId =>
                thread.members.remove(memberId).catch(err => console.error(`Failed to unfollow ${memberId} from forum post ${thread.id}:`, err))
            ));
        } catch (err) {
            console.error(`Failed to unfollow members from forum post ${thread.id}:`, err);
        }

        // archive separately from setLocked, since combining lock+archive in one edit can be rejected by Discord
        await thread.setArchived(true, reason || 'Closed').catch(err => console.error(`Failed to archive forum post ${thread.id}:`, err));
        await dmPromise;

        return { success: true };
    } catch (err) {
        console.error(`Failed to close forum post ${thread.id}:`, err);
        return { success: false, error: 'Failed to close this post. Check my Manage Threads permission.' };
    }
};

client.loadManualLogsChannels = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(manualLogsChannelsFile)) fs.writeFileSync(manualLogsChannelsFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(manualLogsChannelsFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read manual logs channels file:', err);
    }

    client.manualLogsChannels.clear();
    for (const [guildId, value] of Object.entries(parsed)) {
        if (!value || typeof value !== 'object') continue;
        client.manualLogsChannels.set(guildId, {
            muteChannelId: typeof value.muteChannelId === 'string' ? value.muteChannelId : null,
            banChannelId: typeof value.banChannelId === 'string' ? value.banChannelId : null
        });
    }
};

client.loadPublicPermissions = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(publicPermsFile)) fs.writeFileSync(publicPermsFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(publicPermsFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read public perms file:', err);
    }

    client.publicAllowedRoles.clear();
    for (const [guildId, roleIds] of Object.entries(parsed)) {
        client.publicAllowedRoles.set(guildId, Array.isArray(roleIds) ? new Set(roleIds.map(String)) : null);
    }
};

client.savePublicPermissions = () => {
    const out = {};
    for (const [guildId, roleSet] of client.publicAllowedRoles.entries()) {
        out[guildId] = roleSet === null ? [] : Array.from(roleSet);
    }
    fs.writeFileSync(publicPermsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.normalizeCommandAccessLevel = (value) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'admin' || normalized === 'public') return normalized;
    return 'moderator';
};

client.getDefaultCommandAccessLevel = (commandName) => {
    const name = String(commandName || '').trim().toLowerCase();
    if (!name) return 'moderator';
    if (ADMIN_ONLY_COMMAND_NAMES.has(name)) return 'admin';
    if (DEFAULT_PUBLIC_COMMAND_NAMES.has(name)) return 'public';
    return 'moderator';
};

client.rebuildPublicCommandNamesFromAccessLevels = () => {
    const next = new Set();
    for (const commandName of client.slashCommands.keys()) {
        if (client.getCommandAccessLevel(commandName) === 'public') {
            next.add(String(commandName || '').trim().toLowerCase());
        }
    }
    client.publicCommandNames = next;
};

client.loadCommandAccessLevels = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(commandAccessFile)) fs.writeFileSync(commandAccessFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(commandAccessFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read command access file:', err);
    }

    client.commandAccessLevels.clear();
    for (const [commandNameRaw, levelRaw] of Object.entries(parsed || {})) {
        const commandName = String(commandNameRaw || '').trim().toLowerCase();
        if (!commandName) continue;
        client.commandAccessLevels.set(commandName, client.normalizeCommandAccessLevel(levelRaw));
    }

    client.rebuildPublicCommandNamesFromAccessLevels();
};

client.saveCommandAccessLevels = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    const out = {};
    for (const [commandName, level] of client.commandAccessLevels.entries()) {
        out[String(commandName)] = client.normalizeCommandAccessLevel(level);
    }
    fs.writeFileSync(commandAccessFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getCommandAccessLevel = (commandName) => {
    const name = String(commandName || '').trim().toLowerCase();
    if (!name) return 'moderator';
    if (client.commandAccessLevels.has(name)) {
        return client.commandAccessLevels.get(name);
    }
    if (name === 'performance') {
        if (client.commandAccessLevels.has('modpanel')) return client.commandAccessLevels.get('modpanel');
        if (client.commandAccessLevels.has('quota')) return client.commandAccessLevels.get('quota');
    }
    if (name === 'search' && client.commandAccessLevels.has('displayname')) {
        return client.commandAccessLevels.get('displayname');
    }
    return client.getDefaultCommandAccessLevel(name);
};

client.setCommandAccessLevel = (commandName, level) => {
    const name = String(commandName || '').trim().toLowerCase();
    if (!name) return null;
    const normalizedLevel = client.normalizeCommandAccessLevel(level);
    client.commandAccessLevels.set(name, normalizedLevel);
    client.saveCommandAccessLevels();
    client.rebuildPublicCommandNamesFromAccessLevels();
    return normalizedLevel;
};

client.loadInviteLogChannels = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(inviteLogsFile)) fs.writeFileSync(inviteLogsFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(inviteLogsFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read invite logs file:', err);
    }

    client.inviteLogChannels.clear();
    for (const [guildId, channelId] of Object.entries(parsed)) {
        if (typeof channelId === 'string' && channelId.trim()) {
            client.inviteLogChannels.set(guildId, channelId.trim());
        }
    }
};

client.saveInviteLogChannels = () => {
    const out = {};
    for (const [guildId, channelId] of client.inviteLogChannels.entries()) {
        out[guildId] = channelId;
    }
    fs.writeFileSync(inviteLogsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getInviteLogChannelId = (guildId) => {
    return client.inviteLogChannels.get(guildId) || null;
};

client.setInviteLogChannelId = (guildId, channelId) => {
    if (!guildId) return null;
    if (!channelId) {
        client.inviteLogChannels.delete(guildId);
    } else {
        client.inviteLogChannels.set(guildId, String(channelId));
    }
    client.saveInviteLogChannels();
    return client.getInviteLogChannelId(guildId);
};

client.loadInviteMemberStats = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(inviteMemberStatsFile)) fs.writeFileSync(inviteMemberStatsFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(inviteMemberStatsFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read invite member stats file:', err);
    }

    client.inviteMemberStats.clear();
    for (const [guildId, users] of Object.entries(parsed)) {
        const guildMap = new Map();
        if (users && typeof users === 'object') {
            for (const [userId, stats] of Object.entries(users)) {
                const joins = Math.max(0, Number(stats?.joins || 0) || 0);
                const leaves = Math.max(0, Number(stats?.leaves || 0) || 0);
                guildMap.set(String(userId), { joins, leaves });
            }
        }
        client.inviteMemberStats.set(String(guildId), guildMap);
    }
};

client.saveInviteMemberStats = () => {
    const out = {};
    for (const [guildId, users] of client.inviteMemberStats.entries()) {
        out[guildId] = {};
        for (const [userId, stats] of users.entries()) {
            out[guildId][userId] = {
                joins: Math.max(0, Number(stats?.joins || 0) || 0),
                leaves: Math.max(0, Number(stats?.leaves || 0) || 0)
            };
        }
    }
    fs.writeFileSync(inviteMemberStatsFile, JSON.stringify(out, null, 2), 'utf8');
};
client.loadRevokedInvites = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(revokedInvitesFile)) fs.writeFileSync(revokedInvitesFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(revokedInvitesFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read revoked invites file:', err);
    }

    client.revokedInvites.clear();
    for (const [guildId, entries] of Object.entries(parsed)) {
        const normalized = Array.isArray(entries)
            ? entries
                .filter(entry => entry && typeof entry === 'object')
                .map(entry => ({
                    id: String(entry.id || `rvk_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`),
                    code: String(entry.code || '').trim(),
                    revokedById: String(entry.revokedById || ''),
                    revokedByTag: String(entry.revokedByTag || ''),
                    inviterId: entry.inviterId ? String(entry.inviterId) : null,
                    inviterTag: entry.inviterTag ? String(entry.inviterTag) : null,
                    usesAtRevoke: Number(entry.usesAtRevoke || 0) || 0,
                    revokedAt: String(entry.revokedAt || new Date().toISOString())
                }))
                .filter(entry => entry.code.length > 0)
            : [];
        client.revokedInvites.set(String(guildId), normalized);
    }
};

client.saveRevokedInvites = () => {
    const out = {};
    for (const [guildId, entries] of client.revokedInvites.entries()) {
        out[guildId] = entries;
    }
    fs.writeFileSync(revokedInvitesFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getRevokedInvites = (guildId) => {
    if (!guildId) return [];
    return client.revokedInvites.get(String(guildId)) || [];
};

client.addRevokedInvite = (guildId, entry) => {
    if (!guildId || !entry?.code) return null;
    const existing = client.getRevokedInvites(guildId);
    const id = String(entry.id || `rvk_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`);
    const nextEntry = {
        id,
        code: String(entry.code).trim(),
        revokedById: String(entry.revokedById || ''),
        revokedByTag: String(entry.revokedByTag || ''),
        inviterId: entry.inviterId ? String(entry.inviterId) : null,
        inviterTag: entry.inviterTag ? String(entry.inviterTag) : null,
        usesAtRevoke: Number(entry.usesAtRevoke || 0) || 0,
        revokedAt: String(entry.revokedAt || new Date().toISOString())
    };
    client.revokedInvites.set(String(guildId), [nextEntry, ...existing].slice(0, 500));
    client.saveRevokedInvites();
    return nextEntry;
};

client.removeRevokedInvite = (guildId, entryId) => {
    const existing = client.getRevokedInvites(guildId);
    const next = existing.filter(item => item.id !== String(entryId));
    const changed = next.length !== existing.length;
    if (!changed) return false;
    client.revokedInvites.set(String(guildId), next);
    client.saveRevokedInvites();
    return true;
};

client.clearRevokedInvites = (guildId) => {
    client.revokedInvites.set(String(guildId), []);
    client.saveRevokedInvites();
};

client.getInviteMemberStats = (guildId, userId) => {
    const guildMap = client.inviteMemberStats.get(String(guildId));
    if (!guildMap) return { joins: 0, leaves: 0 };
    return guildMap.get(String(userId)) || { joins: 0, leaves: 0 };
};

client.incrementInviteMemberJoins = (guildId, userId) => {
    const gId = String(guildId);
    const uId = String(userId);
    const guildMap = client.inviteMemberStats.get(gId) || new Map();
    const current = guildMap.get(uId) || { joins: 0, leaves: 0 };
    const next = { joins: Number(current.joins || 0) + 1, leaves: Number(current.leaves || 0) };
    guildMap.set(uId, next);
    client.inviteMemberStats.set(gId, guildMap);
    client.saveInviteMemberStats();
    return next;
};

client.incrementInviteMemberLeaves = (guildId, userId) => {
    const gId = String(guildId);
    const uId = String(userId);
    const guildMap = client.inviteMemberStats.get(gId) || new Map();
    const current = guildMap.get(uId) || { joins: 0, leaves: 0 };
    const next = { joins: Number(current.joins || 0), leaves: Number(current.leaves || 0) + 1 };
    guildMap.set(uId, next);
    client.inviteMemberStats.set(gId, guildMap);
    client.saveInviteMemberStats();
    return next;
};

client.refreshInviteCacheForGuild = async (guild) => {
    if (!guild) return;
    let inviteMap = new Map();
    try {
        const invites = await guild.invites.fetch();
        inviteMap = new Map(
            invites.map(invite => [
                invite.code,
                {
                    code: invite.code,
                    uses: Number(invite.uses || 0),
                    maxUses: Number(invite.maxUses || 0) || 0,
                    inviterId: invite.inviterId || null,
                    inviterTag: invite.inviter?.tag || null
                }
            ])
        );
    } catch (err) {
        // Skip noisy errors for guilds where invite fetch is restricted.
    }
    client.inviteCacheByGuild.set(guild.id, inviteMap);

    if (guild.features?.includes('VANITY_URL')) {
        try {
            const vanity = await guild.fetchVanityData();
            client.vanityUsesByGuild.set(guild.id, Number(vanity?.uses || 0));
        } catch {
            // Ignore vanity fetch errors and keep prior value.
        }
    }
};

client.bootstrapInviteCaches = async () => {
    for (const guild of client.guilds.cache.values()) {
        await client.refreshInviteCacheForGuild(guild);
    }
};

client.resolveMemberJoinSource = async (member) => {
    const guild = member.guild;
    const guildId = guild.id;

    if (member.user.bot) {
        return { type: 'bot', invite: null, vanityCode: guild.vanityURLCode || null };
    }

    // Retry a few times because invite usage updates and invite-delete events can lag behind memberAdd.
    for (let attempt = 0; attempt < 3; attempt++) {
        const previousInvites = client.inviteCacheByGuild.get(guildId) || new Map();
        const previousVanityUses = Number(client.vanityUsesByGuild.get(guildId) || 0);

        await client.refreshInviteCacheForGuild(guild);

        const currentInvites = client.inviteCacheByGuild.get(guildId) || new Map();
        const currentVanityUses = Number(client.vanityUsesByGuild.get(guildId) || 0);

        if (currentVanityUses > previousVanityUses) {
            return {
                type: 'vanity',
                invite: null,
                vanityCode: guild.vanityURLCode || null
            };
        }

        let matchedInvite = null;
        for (const [code, current] of currentInvites.entries()) {
            const previousUses = Number(previousInvites.get(code)?.uses || 0);
            const currentUses = Number(current?.uses || 0);
            if (currentUses > previousUses) {
                matchedInvite = {
                    code,
                    uses: currentUses,
                    inviterId: current?.inviterId || null,
                    inviterTag: current?.inviterTag || null
                };
                break;
            }
        }

        if (matchedInvite) {
            return { type: 'user_invite', invite: matchedInvite, vanityCode: guild.vanityURLCode || null };
        }

        if (attempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 1200));
        }
    }

    const recentlyDeleted = (client.recentDeletedInvitesByGuild.get(guildId) || [])
        .filter(entry => (Date.now() - Number(entry.deletedAt || 0)) <= 20_000)
        .sort((a, b) => Number(b.deletedAt || 0) - Number(a.deletedAt || 0));

    const inferredDeleted = recentlyDeleted.find(entry => {
        const maxUses = Number(entry.maxUses || 0);
        if (maxUses <= 0) return true;
        return Number(entry.uses || 0) >= maxUses;
    });

    if (inferredDeleted) {
        return {
            type: 'user_invite',
            invite: {
                code: inferredDeleted.code,
                uses: Number(inferredDeleted.uses || 0),
                inviterId: inferredDeleted.inviterId || null,
                inviterTag: inferredDeleted.inviterTag || null
            },
            vanityCode: guild.vanityURLCode || null
        };
    }

    return { type: 'possible_external', invite: null, vanityCode: guild.vanityURLCode || null };
};

client.buildInviteLogPayload = (member, source, stats) => {
    const createdTs = Number(member.user.createdTimestamp || Date.now());
    const joinedTs = Number(member.joinedTimestamp || Date.now());
    const staffEmoji = '<:Staff:1518753622618407062>';
    const wrap = (value) => {
        const normalized = value === undefined || value === null ? '' : String(value);
        return `\`${normalized.replace(/`/g, "'")}\``;
    };
    const formatAbsolute = (timestamp) => new Date(timestamp).toLocaleString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
    });
    const formatRelative = (timestamp) => {
        const diffMs = Math.max(0, Date.now() - Number(timestamp || Date.now()));
        const minutes = Math.floor(diffMs / 60_000);
        if (minutes < 1) return 'just now';
        if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
        const days = Math.floor(hours / 24);
        if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
        const months = Math.floor(days / 30);
        if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
        const years = Math.floor(months / 12);
        return `${years} year${years === 1 ? '' : 's'} ago`;
    };
    const fieldLine = (label, value) => `**${label}:** ${wrap(value)}`;

    let title = 'Invite Tracked (Possible Discovery/External)';
    let color = 0xF23F43;
    let description = `I could not detect an invite or vanity delta for <@${member.id}>. This is usually a Server Discovery or external join flow.`;

    if (source.type === 'vanity') {
        title = 'Invite Tracked (Vanity Invite)';
        color = 0x57F287;
        const vanityCode = source.vanityCode ? `/${source.vanityCode}` : '/vanity';
        description = `<@${member.id}> joined using a ${wrap('vanity')} invite. (${wrap(vanityCode)})`;
    } else if (source.type === 'user_invite') {
        title = 'Invite Tracked (User Invite)';
        color = 0x57F287;
        const inviterText = source.invite?.inviterId ? `<@${source.invite.inviterId}>` : 'an unknown inviter';
        const uses = Number(source.invite?.uses || 0);
        description = `<@${member.id}> has been invited by ${inviterText} and has now ${wrap(uses)} invites.`;
    } else if (source.type === 'bot') {
        title = 'Invite Tracked (Bot Invite)';
        color = 0x1F2328;
        description = `<@${member.id}> joined using ${wrap('OAuth')}.`;
    } else if (source.type === 'unknown') {
        title = 'Invite Tracked (Unknown Invite)';
        color = 0xF23F43;
        description = `I can not figure out how <@${member.id}> joined the server.`;
    }

    const lines = [
        description,
        '',
        fieldLine('User ID', member.id),
        fieldLine('Username', member.user.username),
        `**Account Created:** ${wrap(formatRelative(createdTs))} | ${wrap(formatAbsolute(createdTs))}`,
        `**Joined Server:** ${wrap(formatRelative(joinedTs))} | ${wrap(formatAbsolute(joinedTs))}`,
        fieldLine('Times Joined', Number(stats?.joins || 0)),
        fieldLine('Times Left', Number(stats?.leaves || 0))
    ];

    if (source.type === 'user_invite' && source.invite?.code) {
        lines.push('');
        lines.push(fieldLine('Invite', source.invite.code));
        lines.push(fieldLine('Uses', Number(source.invite.uses || 0)));
    }

    const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(`${staffEmoji} ${title}`)
        .setDescription(lines.join('\n'))
        .setThumbnail(member.user.displayAvatarURL({ extension: 'png', size: 256 }))
        .setTimestamp();

    const components = [];
    if (source.type === 'user_invite' && source.invite?.code) {
        const revokeButton = new ButtonBuilder()
            .setCustomId(`invite_revoke:${source.invite.code}`)
            .setLabel('Revoke Invite')
            .setStyle(ButtonStyle.Danger);
        components.push(new ActionRowBuilder().addComponents(revokeButton));
    }

    return {
        embeds: [embed],
        components,
        allowedMentions: {
            parse: [],
            users: [...new Set([member.id, source.invite?.inviterId].filter(Boolean))],
            roles: [],
            repliedUser: false
        }
    };
};

client.logInviteJoin = async (member, source, stats) => {
    if (!member?.guild) return null;
    const channelId = client.getInviteLogChannelId(member.guild.id);
    if (!channelId) return null;

    let channel = member.guild.channels.cache.get(channelId);
    if (!channel) {
        channel = await member.guild.channels.fetch(channelId).catch(() => null);
    }
    if (!channel || !channel.isTextBased()) return null;

    const payload = client.buildInviteLogPayload(member, source, stats);
    return await channel.send(payload);
};

client.getPublicRoleIds = (guildId) => {
    if (!client.publicAllowedRoles.has(guildId)) return null;
    return client.publicAllowedRoles.get(guildId);
};

client.isPublicMemberAllowed = (member) => {
    if (!member || !member.guild) return false;

    const hasAdminBypass = member.permissions.has(PermissionsBitField.Flags.Administrator)
        || member.permissions.has(PermissionsBitField.Flags.ManageGuild);

    const allowed = client.getPublicRoleIds(member.guild.id);
    if (allowed === null) return true;
    if (allowed.size === 0) return hasAdminBypass;
    if (hasAdminBypass) return true;
    return member.roles.cache.some(role => allowed.has(role.id));
};

client.isModerationImmuneMember = (member) => {
    if (!member || !member.guild) return false;

    const hasAdminBypass = member.permissions.has(PermissionsBitField.Flags.Administrator)
        || member.permissions.has(PermissionsBitField.Flags.ManageGuild);

    const allowed = client.getAllowedRoleIds(member.guild.id);
    if (allowed === null || allowed.size === 0) return hasAdminBypass;
    if (hasAdminBypass) return true;
    return member.roles.cache.some(role => allowed.has(role.id));
};

client.saveManualLogsChannels = () => {
    const out = {};
    for (const [guildId, value] of client.manualLogsChannels.entries()) {
        out[guildId] = {
            muteChannelId: value?.muteChannelId || null,
            banChannelId: value?.banChannelId || null
        };
    }
    fs.writeFileSync(manualLogsChannelsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getManualLogsChannels = (guildId) => {
    const existing = client.manualLogsChannels.get(guildId);
    if (existing) return existing;
    return { muteChannelId: null, banChannelId: null };
};

client.setManualLogsChannels = (guildId, updates = {}) => {
    const existing = client.getManualLogsChannels(guildId);
    const next = {
        muteChannelId: Object.prototype.hasOwnProperty.call(updates, 'muteChannelId') ? (updates.muteChannelId || null) : existing.muteChannelId,
        banChannelId: Object.prototype.hasOwnProperty.call(updates, 'banChannelId') ? (updates.banChannelId || null) : existing.banChannelId
    };
    client.manualLogsChannels.set(guildId, next);
    client.saveManualLogsChannels();
    return next;
};

client.logManualModerationAction = async (guild, payload) => {
    if (!guild || !payload || typeof payload !== 'object') return;
    const category = String(payload.category || '').toLowerCase();
    if (category !== 'mute' && category !== 'ban') return;

    const files = Array.isArray(payload.files) ? payload.files : [];

    const config = client.getManualLogsChannels(guild.id);
    const channelId = category === 'ban' ? config.banChannelId : config.muteChannelId;
    if (!channelId) return;

    let channel = guild.channels.cache.get(channelId);
    if (!channel) {
        try {
            channel = await guild.channels.fetch(channelId);
        } catch (err) {
            console.error(`Failed to fetch manual logs channel for guild ${guild.id}:`, err);
            return;
        }
    }

    if (!channel || !channel.isTextBased()) return;
    try {
        await channel.send({
            embeds: Array.isArray(payload.embeds) ? payload.embeds : [],
            files,
            allowedMentions: {
                parse: [],
                users: [],
                roles: [],
                repliedUser: false
            }
        });
    } catch (err) {
        console.error(`Failed to send manual moderation log to channel ${channelId} in guild ${guild.id}:`, err);
    }
};

client.loadInfractionRules = () => {
    if (!fs.existsSync(dataPath)) fs.mkdirSync(dataPath, { recursive: true });
    if (!fs.existsSync(infractionsFile)) fs.writeFileSync(infractionsFile, '{}', 'utf8');

    let parsed = {};
    try {
        parsed = JSON.parse(fs.readFileSync(infractionsFile, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read infractions file:', err);
    }

    client.infractionRules.clear();
    for (const [guildId, rules] of Object.entries(parsed)) {
        client.infractionRules.set(guildId, sanitizeInfractionRules(rules));
    }
};

client.saveInfractionRules = () => {
    const out = {};
    for (const [guildId, rules] of client.infractionRules.entries()) {
        out[guildId] = sanitizeInfractionRules(rules);
    }
    fs.writeFileSync(infractionsFile, JSON.stringify(out, null, 2), 'utf8');
};

client.getInfractionRules = (guildId) => {
    if (!guildId) return cloneInfractionRules(DEFAULT_INFRACTION_RULES);
    if (!client.infractionRules.has(guildId)) {
        client.infractionRules.set(guildId, cloneInfractionRules(DEFAULT_INFRACTION_RULES));
    }
    return client.infractionRules.get(guildId);
};

client.setInfractionRule = (guildId, ruleKey, ruleData) => {
    if (!guildId || !ruleKey) return null;
    if (!DEFAULT_INFRACTION_RULES[ruleKey]) return null;

    const existing = client.getInfractionRules(guildId);
    const next = sanitizeInfractionRules({
        ...existing,
        [ruleKey]: ruleData
    });

    client.infractionRules.set(guildId, next);
    client.saveInfractionRules();
    return next[ruleKey] || null;
};

client.resetInfractionRule = (guildId, ruleKey) => {
    if (!guildId || !ruleKey) return null;
    const defaults = DEFAULT_INFRACTION_RULES[ruleKey];
    if (!defaults) return null;

    const existing = client.getInfractionRules(guildId);
    const next = sanitizeInfractionRules({
        ...existing,
        [ruleKey]: cloneInfractionRule(defaults)
    });

    client.infractionRules.set(guildId, next);
    client.saveInfractionRules();
    return next[ruleKey] || null;
};

client.loadCommands();
client.loadCommandAccessLevels();
client.loadManualModerators();
client.loadRemovedModerators();
client.loadPermissions();
client.loadLogChannels();
client.loadModLogs();
client.loadDiscordModstats();
client.loadBoostChannels();
client.loadContentReactChannels();
client.loadFanartChannels();
client.loadPrefixCommandState();
client.loadTicketScanState();
client.loadAppealsScanState();
client.loadLinkedAccounts();
client.loadHideCommandState();
client.loadAutoresponders();
client.loadAutomodRules();
client.loadGiveaways();
client.loadReminders();
client.loadTempBans();
client.loadAfkStates();
client.loadAfkUserSettings();
client.loadEntryRoles();
client.loadInfractionRules();
client.loadManualLogsChannels();
client.loadForumPings();
client.loadPublicPermissions();
client.loadInviteLogChannels();
client.loadInviteMemberStats();
client.loadRevokedInvites();
client.loadSecuritySettings();

client.addPendingModerationAction = (key, data) => {
    client.pendingModerationActions.set(key, data);
};

client.getPendingModerationAction = (key) => {
    return client.pendingModerationActions.get(key);
};

client.deletePendingModerationAction = (key) => {
    client.pendingModerationActions.delete(key);
};

client.getPendingPermsUndoAction = (key) => {
    return client.pendingPermsUndoActions.get(key);
};

client.deletePendingPermsUndoAction = (key) => {
    client.pendingPermsUndoActions.delete(key);
};

client.getPendingGlobalModUndoAction = (key) => {
    return client.pendingGlobalModUndoActions.get(key);
};

client.deletePendingGlobalModUndoAction = (key) => {
    client.pendingGlobalModUndoActions.delete(key);
};

client.isIgnorableInteractionError = (error) => {
    const code = Number(error?.code ?? error?.rawError?.code);
    return code === 40060 || code === 10062;
};

client.syncSlashCommands = async (options = {}) => {
    const {
        guildIds,
        perGuildTimeoutMs = 45_000
    } = options;

    const slashData = [];
    const seenCommands = new Set();
    for (const cmd of client.slashCommands.values()) {
        const registrationDefs = [cmd?.data, cmd?.contextData].filter(Boolean);
        for (const def of registrationDefs) {
            if (typeof def.toJSON !== 'function') continue;
            const json = def.toJSON();
            if (!json?.name) continue;
            const commandType = json.type ?? 1;
            const key = `${commandType}:${json.name}`;
            if (seenCommands.has(key)) continue;
            seenCommands.add(key);
            slashData.push(json);
        }
    }

    const globalSlashData = slashData.filter(cmd => GLOBAL_SLASH_COMMAND_NAMES.has(String(cmd.name || '').toLowerCase()));
    const guildSlashData = slashData.filter(cmd => !GLOBAL_SLASH_COMMAND_NAMES.has(String(cmd.name || '').toLowerCase()));
    const configuredGlobalButMissing = [...GLOBAL_SLASH_COMMAND_NAMES]
        .filter(name => !slashData.some(cmd => String(cmd.name || '').toLowerCase() === name));

    if (configuredGlobalButMissing.length) {
        console.warn(`Configured globalSlashCommands not found in loaded command set: ${configuredGlobalButMissing.join(', ')}`);
    }

    let globalResult = null;
    try {
        if (client.application?.commands) {
            await client.application.commands.set(globalSlashData);
            globalResult = { success: true, count: globalSlashData.length };
        } else {
            globalResult = { success: false, error: 'Client application commands API not ready.' };
        }
    } catch (err) {
        console.error('Failed to register global slash commands:', err);
        globalResult = { success: false, error: err.message || 'Unknown error' };
    }

    const guildsToSync = Array.isArray(guildIds) && guildIds.length
        ? guildIds.map(id => client.guilds.cache.get(id)).filter(Boolean)
        : Array.from(client.guilds.cache.values());

    const results = [];
    for (const guild of guildsToSync) {
        try {
            const syncPromise = guild.commands.set(guildSlashData);
            const timeoutPromise = new Promise((_, reject) => {
                setTimeout(() => reject(new Error('Timed out while syncing this guild.')), perGuildTimeoutMs);
            });
            await Promise.race([syncPromise, timeoutPromise]);
            results.push({ guildId: guild.id, guildName: guild.name, success: true, count: guildSlashData.length });
        } catch (err) {
            console.error(`Failed to register slash commands for guild ${guild.id}:`, err);
            results.push({ guildId: guild.id, guildName: guild.name, success: false, error: err.message || 'Unknown error' });
        }
    }

    return { slashData, globalSlashData, guildSlashData, globalResult, results };
};

client.on('clientReady', async () => {
    console.log(`Discord login successful. Token source: ${tokenSource}.`);
    console.log(`Boot marker: ${BOOT_MARKER}`);
    if (!client.gameStatistics) {
        client.gameStatistics = {};
        for (const game of Object.values(ROBLOX_GAMES)) {
            try {
                const service = new GameStatistics(path.join(dataPath, game.historyFile), () => fetchRobloxGameData(game, true));
                service.start();
                client.gameStatistics[game.key] = service;
            } catch (error) {
                console.error(`Failed to initialize ${game.label} statistics history:`, error);
            }
        }
    }
    const { slashData, globalSlashData, guildSlashData } = await client.syncSlashCommands();
    console.log(`Ready! Registered ${slashData.length} slash command definition(s) (${globalSlashData.length} global, ${guildSlashData.length} guild).`);

    client.user.setPresence({
        activities: [{ name: 'Automating Customs Community', type: ActivityType.Watching }],
        status: 'online'
    });

    client.scheduleHardcodedAdminsSync();
    client.scheduleGiveawaysOnStartup();
    client.scheduleRemindersOnStartup();
    client.scheduleTempBansOnStartup();
    client.bootstrapInviteCaches();
    client.startTicketReconciliation();
});

client.on('guildMemberAdd', async (member) => {
    const stats = client.incrementInviteMemberJoins(member.guild.id, member.user.id);
    let resolvedJoinSource = null;

    try {
        resolvedJoinSource = await client.resolveMemberJoinSource(member);
        const sentMessage = await client.logInviteJoin(member, resolvedJoinSource, stats);

        if ((resolvedJoinSource.type === 'unknown' || resolvedJoinSource.type === 'possible_external') && sentMessage) {
            const retryTimer = setTimeout(async () => {
                try {
                    const refreshedSource = await client.resolveMemberJoinSource(member);
                    if (!refreshedSource || refreshedSource.type === 'unknown' || refreshedSource.type === 'possible_external') return;

                    const payload = client.buildInviteLogPayload(member, refreshedSource, stats);
                    await sentMessage.edit(payload).catch(() => null);
                } catch {
                    // Best-effort refinement; keep original unknown log if resolution still fails.
                }
            }, 8000);
            if (typeof retryTimer.unref === 'function') retryTimer.unref();
        }
    } catch (err) {
        console.error(`Failed to resolve/log invite source for new member ${member.user.id}:`, err);
        try {
            await client.logInviteJoin(member, { type: 'unknown', invite: null, vanityCode: member.guild.vanityURLCode || null }, stats);
        } catch (fallbackErr) {
            console.error(`Failed to write fallback unknown invite log for member ${member.user.id}:`, fallbackErr);
        }
        resolvedJoinSource = { type: 'unknown', invite: null, vanityCode: member.guild.vanityURLCode || null };
    }

    try {
        const securitySettings = client.getSecuritySettings(member.guild.id);
        const minAgeDays = Math.max(0, Number(securitySettings.accountAge.minAgeDays || 0));
        const minAgeMs = minAgeDays * 24 * 60 * 60 * 1000;
        const accountAgeMs = Date.now() - Number(member.user.createdTimestamp || Date.now());
        const isWhitelisted = client.isAccountAgeWhitelisted(member.guild.id, member.user.id);

        if (securitySettings.accountAge.enabled && !isWhitelisted && minAgeMs > 0 && accountAgeMs < minAgeMs) {
            if (!member.kickable) {
                console.warn(`Could not enforce account age security for ${member.user.id} in guild ${member.guild.id}: member is not kickable.`);
            } else {
                await client.sendModerationDm({
                    userId: member.user.id,
                    guildName: member.guild.name,
                    action: 'kick',
                    reason: `Your account is too new for this server. Minimum account age is ${minAgeDays} day(s).`
                }).catch(() => false);

                await member.kick(`Account age below configured minimum (${minAgeDays} day(s))`);

                await client.logSecurityAccountAgeKick(
                    member,
                    resolvedJoinSource || { type: 'unknown', invite: null, vanityCode: member.guild.vanityURLCode || null },
                    stats,
                    securitySettings
                );

                return;
            }
        }

        const joinFilter = securitySettings.joinFilter && typeof securitySettings.joinFilter === 'object'
            ? securitySettings.joinFilter
            : { enabled: true, keywordBlacklist: [] };
        const joinKeywords = Array.isArray(joinFilter.keywordBlacklist)
            ? joinFilter.keywordBlacklist
            : [];

        if (joinFilter.enabled !== false && joinKeywords.length > 0) {
            const usernameLower = String(member.user.username || '').toLowerCase();
            const displayNameLower = String(member.displayName || '').toLowerCase();
            const globalNameLower = String(member.user.globalName || '').toLowerCase();

            // Raw contains matching only. We do not strip separators, so "boat" won't match "bo_at".
            const matchedKeyword = joinKeywords.find(keyword => {
                const needle = String(keyword || '').toLowerCase();
                if (!needle) return false;
                return usernameLower.includes(needle)
                    || displayNameLower.includes(needle)
                    || globalNameLower.includes(needle);
            });

            if (matchedKeyword) {
                if (!member.kickable) {
                    console.warn(`Could not enforce join filter for ${member.user.id} in guild ${member.guild.id}: member is not kickable.`);
                    return;
                }

                await client.sendModerationDm({
                    userId: member.user.id,
                    guildName: member.guild.name,
                    action: 'kick',
                    reason: 'For suspicious Discord account.'
                }).catch(() => false);

                await member.kick(`Join filter keyword match: ${matchedKeyword}`);

                if (typeof client.addModLog === 'function') {
                    client.addModLog(member.guild.id, {
                        action: 'Kick',
                        userId: member.user.id,
                        userTag: member.user.tag,
                        moderatorId: client.user?.id || '0',
                        moderatorTag: client.user?.tag || 'Security',
                        reason: `For suspicious Discord account. Matched keyword: ${matchedKeyword}`,
                        timestamp: new Date().toISOString(),
                        infractionRule: 'join_filter',
                        infractionRuleLabel: 'Join Filter'
                    });
                }

                await client.logSecurityJoinFilterKick(
                    member,
                    resolvedJoinSource || { type: 'unknown', invite: null, vanityCode: member.guild.vanityURLCode || null },
                    stats,
                    matchedKeyword
                );

                return;
            }
        }
    } catch (err) {
        console.error(`Failed to enforce account age security for new member ${member.user.id}:`, err);
    }

});

client.on('guildMemberRemove', async (member) => {
    try {
        client.incrementInviteMemberLeaves(member.guild.id, member.user.id);
    } catch (err) {
        console.error(`Failed to update invite leave stats for ${member.user.id}:`, err);
    }
});

client.on('guildCreate', async (guild) => {
    try {
        await client.refreshInviteCacheForGuild(guild);
    } catch (err) {
        console.error(`Failed to initialize invite cache for guild ${guild.id}:`, err);
    }
});

client.on('inviteCreate', async (invite) => {
    const guildId = invite.guild?.id;
    if (!guildId) return;

    const existing = client.inviteCacheByGuild.get(guildId) || new Map();
    existing.set(invite.code, {
        code: invite.code,
        uses: Number(invite.uses || 0),
        maxUses: Number(invite.maxUses || 0) || 0,
        inviterId: invite.inviterId || null,
        inviterTag: invite.inviter?.tag || null
    });
    client.inviteCacheByGuild.set(guildId, existing);
});

client.on('inviteDelete', async (invite) => {
    const guildId = invite.guild?.id;
    if (!guildId) return;

    const existing = client.inviteCacheByGuild.get(guildId);
    const cachedInvite = existing?.get(invite.code) || null;

    const deletedList = client.recentDeletedInvitesByGuild.get(guildId) || [];
    deletedList.unshift({
        code: invite.code,
        uses: Number(invite.uses || cachedInvite?.uses || 0),
        maxUses: Number(invite.maxUses || cachedInvite?.maxUses || 0) || 0,
        inviterId: invite.inviterId || cachedInvite?.inviterId || null,
        inviterTag: invite.inviter?.tag || cachedInvite?.inviterTag || null,
        deletedAt: Date.now()
    });
    client.recentDeletedInvitesByGuild.set(guildId, deletedList.slice(0, 50));

    if (!existing) return;
    existing.delete(invite.code);
});

function parseTicketThreadContent(content) {
    if (!content || typeof content !== 'string') return { username: null, userId: null, game: null };

    const lines = content
        .replace(/\r/g, '')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean);

    let username = null;
    let userId = null;
    let game = null;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        if (!username && /what is the roblox username of the exploiter/i.test(line)) {
            const next = lines[i + 1] || '';
            username = String(next || '').replace(/^[:\-]\s*/, '').trim();
        }

        if (!userId && /what is the user id of the exploiter/i.test(line)) {
            const next = lines[i + 1] || '';
            userId = String(next || '').replace(/^[:\-]\s*/, '').trim();
        }

        if (!game && /what game did this happen on/i.test(line)) {
            const next = lines[i + 1] || '';
            game = String(next || '').replace(/^[:\-]\s*/, '').trim();
        }
    }

    if (!username && content) {
        const usernameMatch = content.match(/Roblox Username\s*[:\-]?\s*([^\n]+)/i);
        if (usernameMatch?.[1]) username = usernameMatch[1].trim();
    }

    if (!userId && content) {
        const userIdMatch = content.match(/User ID\s*[:\-]?\s*(\d+)/i);
        if (userIdMatch?.[1]) userId = userIdMatch[1].trim();
    }

    return { username: username || null, userId: userId || null, game: game || null };
}

function getTicketMessageSearchText(message) {
    const parts = [message?.content || ''];

    for (const embed of message?.embeds || []) {
        parts.push(getTicketEmbedSearchText(embed));
    }

    return parts.filter(Boolean).join('\n');
}

function getTicketEmbedSearchText(embed) {
    const parts = [embed?.title || '', embed?.description || '', embed?.author?.name || '', embed?.footer?.text || ''];
    for (const field of embed?.fields || []) {
        parts.push(field.name || '', field.value || '');
    }
    return parts.filter(Boolean).join('\n');
}

function getTicketQuestionnaireEmbeds(message) {
    return (message?.embeds || []).filter(embed => {
        const text = getTicketEmbedSearchText(embed);
        return /what is the roblox username of the exploiter/i.test(text)
            && /what is the user id of the exploiter/i.test(text);
    });
}

function isTicketQuestionnaireMessage(message) {
    if (message?.author?.id !== TICKET_REPORTS_BOT_ID) return false;

    return getTicketQuestionnaireEmbeds(message).length > 0;
}

    function normalizeTicketUsername(value) {
        return String(value || '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
            .replace(/\\_/g, '_')
        .replace(/^[@`*_~<>()\[\]{}]+|[@`*_~<>()\[\]{}.,!?]+$/g, '')
        .trim();
    }

    function extractTicketUsernames(value) {
        const rawValue = String(value || '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
            .replace(/\\_/g, '_')
            .trim();
        return rawValue
            .split(/[\s,]+/)
            .map(normalizeTicketUsername)
            .filter(value => /^[A-Za-z0-9_]{3,20}$/.test(value));
    }

function extractTicketUserIds(value) {
    return String(value || '')
        .split(/[\s,]+/)
        .map(token => token.replace(/^[^\d]+|[^\d]+$/g, ''))
        .filter(token => /^\d+$/.test(token));
}

function getTicketQuestionnaireValues(messages) {
    const usernames = [];
    const userIds = [];

    for (const message of messages) {
        const plainLines = String(message?.content || '')
            .replace(/\r/g, '')
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean);

        for (let index = 0; index < plainLines.length; index++) {
            const line = plainLines[index];
            const nextLine = plainLines[index + 1] || '';
            if (/what is the roblox username of the exploiter/i.test(line)) {
                usernames.push(...extractTicketUsernames(nextLine));
            }
            if (/what is the user id of the exploiter/i.test(line)) {
                userIds.push(...extractTicketUserIds(nextLine));
            }
        }

        for (const embed of getTicketQuestionnaireEmbeds(message)) {
            for (const field of embed.fields || []) {
                const fieldName = String(field.name || '');
                const fieldValue = String(field.value || '').trim();
                if (!fieldValue) continue;

                if (/what is the roblox username of the exploiter/i.test(fieldName)) {
                    usernames.push(...extractTicketUsernames(fieldValue));
                }
                if (/what is the user id of the exploiter/i.test(fieldName)) {
                    userIds.push(...extractTicketUserIds(fieldValue));
                }
            }
        }

        for (const embed of getTicketQuestionnaireEmbeds(message)) {
            const lines = getTicketEmbedSearchText(embed)
                .replace(/\r/g, '')
                .split('\n')
                .map(line => line.trim())
                .filter(Boolean);

            for (let index = 0; index < lines.length; index++) {
                const nextLine = lines[index + 1] || '';
                if (/what is the roblox username of the exploiter/i.test(lines[index])) {
                    usernames.push(...extractTicketUsernames(nextLine));
                }
                if (/what is the user id of the exploiter/i.test(lines[index])) {
                    userIds.push(...extractTicketUserIds(nextLine));
                }
            }
        }
    }

    return {
        usernames: [...new Set(usernames.map(normalizeTicketUsername).filter(value => /^[A-Za-z0-9_]{3,20}$/.test(value)))],
        userIds: [...new Set(userIds.map(String))]
    };
}

function isTicketRobloxCandidate(user) {
    const username = String(user?.name || '');
    const accountCreatedAt = new Date(user?.created || '').getTime();
    return username.length >= 3
        && !(/^\d+$/.test(username) && username.length < 7)
        && Number.isFinite(accountCreatedAt);
}

function isAllowedTicketRobloxUser(user, gameActivity = '') {
    if (!isTicketRobloxCandidate(user)) return false;

    const accountCreatedAt = new Date(user.created).getTime();
    if (accountCreatedAt >= Date.UTC(2015, 0, 1)) return true;

    return /Has played (?:Timebomb Duels|Custom Minigames)/.test(String(gameActivity));
}

client.scanTicketThread = async (thread, {
    force = false, interaction = null, trelloUserId = null
} = {}) => {
    const isAutomaticTicket = thread?.parentId === '964450684613328916';
    const isWhitelistedScanThread = thread?.parentId === WHITELISTED_TICKET_CHANNEL_ID;
    if (!thread?.guildId || (!isAutomaticTicket && !isWhitelistedScanThread)) return { sentCount: 0 };
    if (!force && (!client.ticketScanEnabled || client.ticketScanHandledThreads.has(thread.id))) {
        return { sentCount: 0 };
    }

    try {
        const messages = await thread.messages.fetch({ limit: 100 }).catch(error => {
            console.error(`Failed to fetch messages for ticket thread ${thread.id}:`, error);
            return null;
        });
        if (!messages) return { sentCount: 0 };
        const questionnaireMessages = [...messages.values()].filter(isTicketQuestionnaireMessage);
        const ticketContent = questionnaireMessages
            .map(getTicketMessageSearchText)
            .join('\n');

        if (!ticketContent) return { sentCount: 0 };

        const questionnaireValues = getTicketQuestionnaireValues(questionnaireMessages);
        const userIdCandidates = questionnaireValues.userIds.filter(userId => /^\d{7,}$/.test(userId));
        const usernameCandidates = questionnaireValues.usernames.filter(username =>
            username.length >= 3 && !(/^\d+$/.test(username) && username.length < 7)
        );

        if (!usernameCandidates.length && !userIdCandidates.length) return { sentCount: 0 };

        if (!force) {
            client.ticketScanHandledThreads.add(thread.id);
            client.saveTicketScanState();
        }

        const { resolveUser, fetchInfoData, buildInfoEmbed, buildInfoComponents, getWatchlistPermissions } = require('./commands/info');
        const resolvedUsers = new Map();
        const ticketOpenerId = isAutomaticTicket
            ? duplicateReport.findTicketOpenerId(messages, TICKET_REPORTS_BOT_ID)
            : null;

        console.log(`Ticket scan ${thread.id}: username candidates [${usernameCandidates.join(', ')}], ID candidates [${userIdCandidates.join(', ')}].`);

        for (const userId of userIdCandidates) {
            try {
                const user = await resolveUser(userId);
                if (!isTicketRobloxCandidate(user)) continue;
                resolvedUsers.set(String(user.id), user);
            } catch (err) {
                continue;
            }
        }

        const resolvedUsernameCandidates = new Set();
        if (usernameCandidates.length) {
            try {
                const response = await fetch('https://users.roblox.com/v1/usernames/users', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ usernames: usernameCandidates, excludeBannedUsers: false })
                });
                if (!response.ok) throw new Error(`Roblox username lookup failed with status ${response.status}`);

                const result = await response.json();
                for (const match of result?.data || []) {
                    if (!match?.id) continue;
                    const user = await resolveUser(String(match.id));
                    if (!isTicketRobloxCandidate(user)) continue;
                    resolvedUsers.set(String(user.id), user);
                    resolvedUsernameCandidates.add(String(match.requestedUsername || match.name || '').toLowerCase());
                }
            } catch (err) {
                console.error(`Failed bulk Roblox username lookup for ticket thread ${thread.id}:`, err);
            }
        }

        for (const username of usernameCandidates) {
            if (resolvedUsernameCandidates.has(username.toLowerCase())) continue;
            try {
                const user = await resolveUser(username);
                if (!isTicketRobloxCandidate(user)) continue;
                resolvedUsers.set(String(user.id), user);
            } catch (err) {
                continue;
            }
        }

        let sentCount = 0;
        let duplicateCandidate = null;
        if (isAutomaticTicket && !ticketOpenerId) {
            console.error(`Could not identify the ticket opener from the Reports member-added message in thread ${thread.id}; automatic duplicate closure is disabled for this ticket.`);
        }
        const checkAutomaticBlacklist = (isAutomaticTicket || isWhitelistedScanThread) && !interaction;
        let ownerTrelloCredentials = null;
        if (checkAutomaticBlacklist) {
            try {
                const { getEffectiveCredentials } = require('./commands/trelloCredentials');
                ownerTrelloCredentials = getEffectiveCredentials(TICKET_TRELLO_USER_ID);
                if (!ownerTrelloCredentials) {
                    console.error(`Cannot check Trello blacklist for automatic ticket ${thread.id}: owner Trello credentials are unavailable.`);
                }
            } catch (error) {
                console.error(`Cannot load Trello credentials for automatic ticket ${thread.id}:`, error);
            }
        }
        for (const user of resolvedUsers.values()) {
            try {
                let infoData;
                let alreadyBlacklisted = false;
                let blacklistCard = null;
                if (checkAutomaticBlacklist && ownerTrelloCredentials) {
                    try {
                        infoData = await fetchInfoData(user.id, TICKET_TRELLO_USER_ID, { requireCredentials: true });
                        blacklistCard = duplicateReport.findBlacklistCard(infoData.trelloCards || []);
                        alreadyBlacklisted = Boolean(blacklistCard);
                    } catch (error) {
                        console.error(`Cannot verify Trello blacklist for Roblox user ${user.id} in ticket ${thread.id}; keeping the ticket open:`, error);
                    }
                }
                if (!infoData) {
                    infoData = await fetchInfoData(user.id, trelloUserId || thread.ownerId || '0');
                }
                const { avatarUrl, gameActivity, trelloCards } = infoData;
                if (!isAllowedTicketRobloxUser(user, gameActivity)) continue;
                const watchlistEntry = client.watchlist.get(user.id);
                try {
                    await markWatchlistedTicket(thread, watchlistEntry, !interaction);
                } catch (error) {
                    console.error(`Failed to append watchlist marker to ticket ${thread.id}:`, error);
                }
                const payload = {
                    embeds: [buildInfoEmbed(user, avatarUrl, gameActivity, trelloCards, {
                        showTrelloCards: Boolean(interaction),
                        status: alreadyBlacklisted ? '⚠️Already Banned' : null,
                        watchlistEntry, automatic: !interaction
                    })],
                    components: buildInfoComponents(user.id, {
                        alreadyBanned: alreadyBlacklisted, watchlistEntry, username: user.name,
                        ...getWatchlistPermissions(client, interaction)
                    })
                };

                let sent = false;
                for (let attempt = 1; attempt <= 3; attempt++) {
                    try {
                        if (interaction) {
                            await interaction.followUp({ ...payload, ephemeral: true });
                        } else {
                            await thread.send(payload);
                        }
                        sent = true;
                        break;
                    } catch (err) {
                        if (attempt === 3) throw err;
                        await new Promise(resolve => setTimeout(resolve, 1000));
                    }
                }

                if (!sent) continue;
                sentCount++;
                if (blacklistCard) duplicateCandidate = { user, blacklistCard };
                if (sentCount < resolvedUsers.size) {
                    await new Promise(resolve => setTimeout(resolve, 1200));
                }
            } catch (err) {
                console.error(`Failed to send scanned ticket info for Roblox user ${user.id}:`, err);
            }
        }

        const eligibleEmbedCount = sentCount;
        if (isAutomaticTicket && eligibleEmbedCount > 1) {
            console.log(`Ticket ${thread.id} has ${eligibleEmbedCount} eligible Roblox info embeds; keeping it open for review.`);
        }

        const shouldCloseDuplicate = duplicateReport.shouldAutoCloseDuplicate({
            isAutomaticTicket, interaction, openerId: ticketOpenerId, sentEmbedCount: eligibleEmbedCount,
            watchlisted: requiresWatchlistReview(duplicateCandidate && client.watchlist.get(duplicateCandidate.user.id))
        });
        if (duplicateCandidate && shouldCloseDuplicate) {
            const opener = {
                id: ticketOpenerId,
                send: async content => {
                    const user = await client.users.fetch(ticketOpenerId);
                    return user.send(content);
                }
            };
            const closeResult = await duplicateReport.notifyAndCloseDuplicate({
                thread, opener, shouldKeepOpen: () => requiresWatchlistReview(client.watchlist.get(duplicateCandidate.user.id))
            });
            console.log(closeResult.cancelled
                ? `Automatic closure cancelled for duplicate ticket ${thread.id}; Roblox user ${duplicateCandidate.user.id} is listed in ${duplicateCandidate.blacklistCard.listName}.`
                : `Automatically closed duplicate ticket ${thread.id}; Roblox user ${duplicateCandidate.user.id} is listed in ${duplicateCandidate.blacklistCard.listName}.`);
            return {
                sentCount,
                duplicateClosed: closeResult.closed,
                closeCancelled: closeResult.cancelled,
                openerId: ticketOpenerId,
                userId: String(duplicateCandidate.user.id)
            };
        }

        console.log(`Ticket scan ${thread.id}: resolved [${[...resolvedUsers.values()].map(user => `${user.name}:${user.id}`).join(', ')}], sent ${sentCount} info embed(s).`);
        return { sentCount };
    } catch (err) {
        console.error(`Failed to scan ticket thread ${thread?.id || 'unknown'}:`, err);
        return { sentCount: 0 };
    }
};

client.reconcileOpenReportTickets = async ({ force = false } = {}) => {
    if ((!client.ticketScanEnabled && !force) || client.ticketReconciliationRunning) {
        return { busy: client.ticketReconciliationRunning };
    }
    client.ticketReconciliationRunning = true;
    try {
        const reportChannel = await client.channels.fetch('964450684613328916');
        if (!reportChannel?.threads?.fetchActive) {
            throw new Error('The exploit-report channel does not support active-thread fetching.');
        }
        const { threads } = await reportChannel.threads.fetchActive();
        const openTickets = [...threads.values()].filter(thread =>
            thread.parentId === '964450684613328916' && !thread.archived && !thread.locked
        );
        const { getEffectiveCredentials } = require('./commands/trelloCredentials');
        const credentials = getEffectiveCredentials(TICKET_TRELLO_USER_ID);
        if (!credentials) throw new Error('Owner Trello credentials are unavailable for duplicate reconciliation.');
        const { fetchTrelloBlacklistSnapshot } = require('./commands/info');
        const blacklistCards = await fetchTrelloBlacklistSnapshot(credentials);
        const summary = {
            scannedTicketCount: 0,
            duplicateNoticeCount: 0,
            closedTicketCount: 0,
            cancelledTicketCount: 0,
            failedTicketCount: 0
        };
        for (const thread of openTickets) {
            if (!force && !client.ticketScanEnabled) break;
            try {
                const result = await duplicateReport.reconcileTicket({
                    thread, botId: client.user.id, reportsBotId: TICKET_REPORTS_BOT_ID,
                    blacklistCards, fetchUser: id => client.users.fetch(id),
                    isWatchlisted: id => requiresWatchlistReview(client.watchlist.get(id))
                });
                summary.scannedTicketCount++;
                if (result.duplicateClosed || result.closeCancelled) summary.duplicateNoticeCount++;
                if (result.duplicateClosed) summary.closedTicketCount++;
                if (result.closeCancelled) summary.cancelledTicketCount++;
            } catch (error) {
                summary.failedTicketCount++;
                console.error(`Duplicate reconciliation failed for ticket ${thread.id}: ${error.message}`);
            }
        }
        return summary;
    } catch (error) {
        console.error('Failed to reconcile open exploit-report tickets:', error);
        return { error: true };
    } finally {
        client.ticketReconciliationRunning = false;
    }
};

client.startTicketReconciliation = () => {
    if (client.ticketReconciliationTimer) return;
    const scanOpenTickets = async () => {
        await client.reconcileOpenReportTickets();
    };
    client.ticketReconciliationTimer = setInterval(scanOpenTickets, TICKET_RECONCILIATION_INTERVAL_MS);
    client.ticketReconciliationTimer.unref();
    scanOpenTickets();
};

client.scheduleTicketThreadScan = (thread) => {
    if (!thread?.id || client.ticketScanHandledThreads.has(thread.id)) return;

    const existingTimer = client.ticketScanTimers.get(thread.id);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(async () => {
        client.ticketScanTimers.delete(thread.id);
        await client.scanTicketThread(thread);
    }, 3000);

    client.ticketScanTimers.set(thread.id, timer);
};

function isAppealsQuestionnaireMessage(message) {
    if (message?.author?.id !== TICKET_REPORTS_BOT_ID) return false;
    const text = getTicketMessageSearchText(message);
    return /what is your roblox username/i.test(text)
        && /what is your roblox user id/i.test(text);
}

function getAppealsQuestionnaireValues(messages) {
    const usernames = [];
    const userIds = [];
    for (const message of messages) {
        const plainLines = String(message?.content || '')
            .replace(/\r/g, '')
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean);

        for (let index = 0; index < plainLines.length; index++) {
            const line = plainLines[index];
            const nextLine = plainLines[index + 1] || '';
            if (/what is your roblox username/i.test(line)) usernames.push(...extractTicketUsernames(nextLine));
            if (/what is your roblox user id/i.test(line)) {
                userIds.push(...extractTicketUserIds(nextLine));
            }
        }

        for (const embed of message?.embeds || []) {
            const embedText = getTicketEmbedSearchText(embed);
            if (!/what is your roblox username/i.test(embedText) || !/what is your roblox user id/i.test(embedText)) continue;

            for (const field of embed.fields || []) {
                const fieldName = String(field.name || '');
                const fieldValue = String(field.value || '').trim();
                if (/what is your roblox username/i.test(fieldName)) usernames.push(...extractTicketUsernames(fieldValue));
                if (/what is your roblox user id/i.test(fieldName)) {
                    userIds.push(...extractTicketUserIds(fieldValue));
                }
            }

            const lines = embedText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
            for (let index = 0; index < lines.length; index++) {
                const nextLine = lines[index + 1] || '';
                if (/what is your roblox username/i.test(lines[index])) usernames.push(...extractTicketUsernames(nextLine));
                if (/what is your roblox user id/i.test(lines[index])) {
                    userIds.push(...extractTicketUserIds(nextLine));
                }
            }
        }
    }

    return {
        usernames: [...new Set(usernames.map(normalizeTicketUsername).filter(value => /^[A-Za-z0-9_]{3,20}$/.test(value)))],
        userIds: [...new Set(userIds)]
    };
}

client.scheduleAppealsThreadScan = (thread) => {
    if (!thread?.id || client.appealsScanHandledThreads.has(thread.id)) return;
    const existingTimer = client.appealsScanTimers.get(thread.id);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(async () => {
        client.appealsScanTimers.delete(thread.id);
        await client.scanAppealsThread(thread);
    }, 5000);
    client.appealsScanTimers.set(thread.id, timer);
};

client.scanAppealsThread = async (thread, { interaction = null } = {}) => {
    const allowedParentIds = new Set([APPEALS_PARENT_CHANNEL_ID, '1406849874925719583']);
    if (!thread?.guildId || !allowedParentIds.has(thread.parentId)) return { sentCount: 0 };
    if (client.appealsScanHandledThreads.has(thread.id) && !interaction) return { sentCount: 0 };

    try {
        const messages = await thread.messages.fetch({ limit: 25 }).catch(() => null);
        const questionnaireMessages = messages
            ? [...messages.values()].filter(isAppealsQuestionnaireMessage)
            : [];
        if (!questionnaireMessages.length) return { sentCount: 0 };

        const values = getAppealsQuestionnaireValues(questionnaireMessages);
        const { resolveUser, fetchInfoData, buildInfoEmbed, buildInfoComponents, getWatchlistPermissions } = require('./commands/info');
        const resolvedUsers = new Map();

        for (const userId of values.userIds) {
            try {
                const user = await resolveUser(userId);
                resolvedUsers.set(String(user.id), user);
            } catch (err) {
                continue;
            }
        }

        if (!resolvedUsers.size && values.usernames.length) {
            for (const username of values.usernames) {
                try {
                    const user = await resolveUser(username);
                    resolvedUsers.set(String(user.id), user);
                } catch (err) {
                    continue;
                }
            }
        }

        if (!resolvedUsers.size) return { sentCount: 0 };

        let sentCount = 0;
        for (const user of resolvedUsers.values()) {
            try {
                const infoData = await fetchInfoData(user.id, interaction?.user?.id || APPEALS_TRELLO_USER_ID);
                const matchingCards = (infoData.trelloCards || []).filter(card =>
                    ['blacklist', 'tb duels blacklist'].includes(String(card.listName || '').trim().toLowerCase())
                );

                if (interaction) {
                    const payload = {
                        embeds: [buildInfoEmbed(user, infoData.avatarUrl, infoData.gameActivity, infoData.trelloCards || [], {
                            showTrelloCards: true, watchlistEntry: client.watchlist.get(user.id)
                        })],
                        components: buildInfoComponents(user.id, {
                            watchlistEntry: client.watchlist.get(user.id), username: user.name,
                            ...getWatchlistPermissions(client, interaction)
                        }),
                        ephemeral: true
                    };
                    await interaction.followUp(payload);
                    sentCount++;
                    continue;
                }

                if (!matchingCards.length) continue;

                const cardLines = matchingCards.map(card => {
                    const due = card.due ? new Date(card.due) : null;
                    const dueTimestamp = due && !Number.isNaN(due.getTime()) ? Math.floor(due.getTime() / 1000) : null;
                    return `• [${card.listName}](${card.url})${dueTimestamp ? ` — Ends <t:${dueTimestamp}:F> (<t:${dueTimestamp}:R>)` : ''}`;
                }).join('\n');
                const matchingListNames = new Set(matchingCards.map(card => String(card.listName || '').trim().toLowerCase()));
                const moderatorLog = (client.getModLogs(thread.guildId) || []).find(entry =>
                    entry?.source === 'trello_blacklist'
                    && String(entry.userId || '') === String(user.id)
                    && matchingListNames.has(String(entry.blacklistType || '').trim().toLowerCase())
                );
                const moderatorText = moderatorLog?.moderatorId
                    ? `<@${moderatorLog.moderatorId}> (${moderatorLog.moderatorTag || moderatorLog.moderatorId})`
                    : 'Unknown moderator';

                const logEmbed = new EmbedBuilder()
                    .setColor(0xED4245)
                    .setTitle(`${user.displayName || user.name} (@${user.name})`)
                    .setThumbnail(infoData.avatarUrl || null)
                    .setFooter({ text: `appeal-thread:${thread.id}` })
                    .addFields(
                        { name: 'Roblox Username', value: user.name, inline: true },
                        { name: 'Roblox User ID', value: String(user.id), inline: true },
                        { name: 'Account Created', value: `<t:${Math.floor(new Date(user.created).getTime() / 1000)}:F>`, inline: false },
                        { name: 'Banned By', value: moderatorText, inline: false },
                        { name: 'Matching Trello Cards', value: cardLines, inline: false },
                        { name: 'Status', value: '❌ **Pending**', inline: false },
                    );

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setLabel('View Appeal')
                        .setStyle(ButtonStyle.Link)
                        .setURL(`https://discord.com/channels/${thread.guildId}/${thread.id}`)
                );

                const logChannel = await client.channels.fetch(APPEALS_LOG_CHANNEL_ID).catch(() => null);
                if (logChannel?.isTextBased?.()) {
                    await logChannel.send({
                        content: `<@&${APPEALS_LOG_ROLE_ID}>`,
                        allowedMentions: { roles: [APPEALS_LOG_ROLE_ID] },
                        embeds: [logEmbed],
                        components: [row]
                    });
                }
                sentCount++;
            } catch (err) {
                console.error(`Failed to resolve Appeals user ${user?.id || 'unknown'}:`, err);
            }
        }

        if (!interaction) {
            client.appealsScanHandledThreads.add(thread.id);
            client.saveAppealsScanState();
        }
        return { sentCount };
    } catch (err) {
        console.error(`Failed to scan Appeals thread ${thread?.id || 'unknown'}:`, err);
        return { sentCount: 0 };
    }
};

client.on('threadUpdate', async (oldThread, newThread) => {
    if (newThread?.parentId !== APPEALS_PARENT_CHANNEL_ID) return;
    const wasClosed = Boolean(oldThread?.archived || oldThread?.locked);
    const isClosed = Boolean(newThread.archived || newThread.locked);
    if (wasClosed || !isClosed) return;

    try {
        const logChannel = await client.channels.fetch(APPEALS_LOG_CHANNEL_ID).catch(() => null);
        if (!logChannel?.isTextBased?.()) return;
        const messages = await logChannel.messages.fetch({ limit: 100 });
        const logMessage = messages.find(message =>
            message.embeds?.some(embed => embed.footer?.text === `appeal-thread:${newThread.id}`)
        );
        if (!logMessage?.embeds?.[0]) return;

        const updatedEmbed = EmbedBuilder.from(logMessage.embeds[0])
            .setColor(0x57F287)
            .setFields(logMessage.embeds[0].fields.map(field =>
                field.name === 'Status' ? { ...field, value: '✅ **Resolved**' } : field
            ));
        await logMessage.edit({ embeds: [updatedEmbed] });
    } catch (err) {
        console.error(`Failed to update closed Appeals log for thread ${newThread.id}:`, err);
    }
});

client.on('threadCreate', async (thread) => {
    if (thread?.parentId === APPEALS_PARENT_CHANNEL_ID) {
        await thread.join().catch(() => null);
        client.scheduleAppealsThreadScan(thread);
    }
});

client.on('threadCreate', async (thread, newlyCreated) => {
    await handleForumPost(client, thread, newlyCreated);
});

client.on('messageCreate', async (message) => {
    try {
        await warnAboutOldVideos(message, client.user?.id);
    } catch (error) {
        console.error(`Failed to process video age warning for message ${message.id}:`, error);
    }
});

client.on('messageCreate', async (message) => {
    if (!message?.author?.bot || message.author.id !== TICKET_REPORTS_BOT_ID) return;
    if (!message.channel?.isThread?.() || message.channel.parentId !== APPEALS_PARENT_CHANNEL_ID) return;
    if (!isAppealsQuestionnaireMessage(message)) return;
    client.scheduleAppealsThreadScan(message.channel);
});

client.on('threadCreate', async (thread) => {
    try {
        if (!thread || thread.joined) return;
        await thread.join().catch(() => null);
    } catch (err) {
        console.error(`Failed to auto-join thread ${thread?.id || 'unknown'}:`, err);
    }

    try {
        if (!thread?.guildId || !thread.parentId) return;
        if (thread.parentId !== '964450684613328916'
            && thread.parentId !== WHITELISTED_TICKET_CHANNEL_ID) return;
        if (!client.ticketScanEnabled) return;
        client.scheduleTicketThreadScan(thread);
        if (thread.parentId !== '964450684613328916') return;

        const roleId = client.getForumPingRoleId(thread.guildId, thread.parentId);
        if (!roleId) return;

        const pingPayload = {
            content: `<@&${roleId}>`,
            allowedMentions: { roles: [roleId] },
            components: [client.buildForumPingCloseRow(thread.id)]
        };

        // the starter message isn't registered instantly on creation (code 40058), so retry briefly before giving up
        const maxAttempts = 5;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                await thread.send(pingPayload);
                break;
            } catch (err) {
                const isNotReadyYet = Number(err?.code) === 40058;
                if (!isNotReadyYet || attempt === maxAttempts) {
                    console.error(`Failed to send forum ping in thread ${thread.id}:`, err);
                    break;
                }
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
        }
    } catch (err) {
        console.error(`Failed to process forum ping for thread ${thread?.id || 'unknown'}:`, err);
    }
});

client.on('messageCreate', async (message) => {
    if (!message?.author?.bot || message.author.id === client.user?.id) return;
    if (message.author.id !== TICKET_REPORTS_BOT_ID) return;
    if (!message.channel?.isThread?.()
        || !['964450684613328916', WHITELISTED_TICKET_CHANNEL_ID].includes(message.channel.parentId)) return;
    if (!isTicketQuestionnaireMessage(message)) return;

    client.scheduleTicketThreadScan(message.channel);
});

client.on('interactionCreate', async (interaction) => {
    try {
    if (interaction.isAutocomplete()) {
        const command = client.slashCommands.get(interaction.commandName);
        if (!command || typeof command.handleAutocomplete !== 'function') return;

        try {
            await command.handleAutocomplete({ client, interaction });
        } catch (err) {
            if (!client.isIgnorableInteractionError(err)) {
                console.error(`Autocomplete failed for /${interaction.commandName}:`, err);
            }
        }
        return;
    }

    if (interaction.isChatInputCommand() || interaction.isContextMenuCommand()) {
        const command = client.slashCommands.get(interaction.commandName);
        if (!command) {
            await interaction.reply({
                content: 'That command is currently unavailable. Try running /synccommands and restart the bot.',
                ephemeral: true
            }).catch(() => null);
            return;
        }

        const isDmCommand = !interaction.guildId;
        if (MANUAL_MODERATOR_COMMAND_NAMES.has(String(interaction.commandName || '').toLowerCase())
            && !client.isManuallyAddedModerator(interaction.user.id)) {
            await interaction.reply({
                content: 'You must be manually added as a moderator before using this command.',
                ephemeral: true
            }).catch(() => null);
            return;
        }

        const commandLevel = typeof client.getCommandAccessLevel === 'function'
            ? client.getCommandAccessLevel(interaction.commandName)
            : 'moderator';

        if (commandLevel === 'admin') {
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                await interaction.reply({
                    content: 'Only the bot admins can use this command.',
                    ephemeral: true
                }).catch(() => null);
                return;
            }
        } else if (!isDmCommand) {
            if (commandLevel === 'public') {
                if (!['time', 'timezone'].includes(interaction.commandName) && !client.isPublicMemberAllowed(interaction.member)) {
                    return;
                }
            } else if (command.name !== 'fetch' && !client.isMemberAllowed(interaction.member)) {
                return;
            }
        }

        try {
            await command.executeInteraction({ client, interaction });
        } catch (err) {
            if (client.isIgnorableInteractionError(err)) {
                console.warn(`[Interaction] Ignoring already-acknowledged/expired command interaction for /${interaction.commandName}.`);
                return;
            }
            console.error(err);
            try {
                if (interaction.replied || interaction.deferred) {
                    await interaction.followUp({ content: 'There was an error executing that command.', ephemeral: true });
                } else {
                    await interaction.reply({ content: 'There was an error executing that command.', ephemeral: true });
                }
            } catch (replyErr) {
                if (client.isIgnorableInteractionError(replyErr)) {
                    console.warn('[Interaction] Failed to send command error response because the interaction was already acknowledged or expired.');
                } else {
                    console.error('Failed to send error response to interaction:', replyErr);
                }
            }
        }
        return;
    }

    const blacklistActions = require('./lib/info-blacklist');
    if (await blacklistActions.handleWeekInteraction(client, interaction)) return;

    if (interaction.isModalSubmit()) {
        if (interaction.customId.startsWith('appealnotification_modal:')) {
            return await client.slashCommands.get('appealnotification').handleModalSubmit({ client, interaction });
        }
        if (interaction.customId.startsWith('time_new_modal:')) {
            return await client.slashCommands.get('time').handleModalSubmit({ client, interaction });
        }
        if (interaction.customId.startsWith('watchlist_note_modal:')) {
            return await client.slashCommands.get('watchlist').handleModalSubmit({ client, interaction });
        }
        if (interaction.customId.startsWith('forumping_close_reason_modal:')) {
            if (!interaction.guild || !interaction.channel?.isThread()) {
                return interaction.reply({ content: 'This action must be used inside a forum post.', ephemeral: true });
            }
            if (!client.isMemberAllowed(interaction.member)) {
                return interaction.reply({ content: 'You do not have permission to close this post.', ephemeral: true });
            }

            const reason = interaction.fields.getTextInputValue('forumping_close_reason_input').trim();

            try {
                // ack immediately, since unfollowing every thread member can take longer than the 3s interaction window
                await interaction.deferReply({ ephemeral: true });
                const result = await client.closeForumPost({ thread: interaction.channel, closedBy: interaction.user, reason: reason || null });
                return await interaction.editReply({ content: result.success ? 'Post closed.' : result.error });
            } catch (err) {
                console.error('Failed to close forum post via close-with-reason modal:', err);
                const content = 'Something went wrong while closing this post. Check the bot logs.';
                if (interaction.deferred || interaction.replied) {
                    return interaction.editReply({ content }).catch(() => null);
                }
                return interaction.reply({ content, ephemeral: true }).catch(() => null);
            }
        }

        if (interaction.customId.startsWith('remind_edit_modal:')) {
            const remindCommand = client.slashCommands.get('remind');
            if (remindCommand && typeof remindCommand.handleModalSubmit === 'function') {
                const handled = await remindCommand.handleModalSubmit({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('moddec_modal:')) {
            const muteCommand = client.slashCommands.get('mute');
            if (muteCommand && typeof muteCommand.handleModalSubmit === 'function') {
                const handled = await muteCommand.handleModalSubmit({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('manage_infraction_modal:')
            || interaction.customId.startsWith('manage_user_infractions_auto_reset_modal:')) {
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const manageCommand = client.slashCommands.get('manage');
            if (manageCommand && typeof manageCommand.handleModalSubmit === 'function') {
                const handled = await manageCommand.handleModalSubmit({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('manage_modstats_modal:')) {
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const manageCommand = client.slashCommands.get('manage');
            if (manageCommand && typeof manageCommand.handleModalSubmit === 'function') {
                const handled = await manageCommand.handleModalSubmit({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('manage_automod_modal:')
            || interaction.customId.startsWith('manage_automod_custom_modal:')
            || interaction.customId.startsWith('manage_blacklisted_emojis_modal:')
            || interaction.customId.startsWith('manage_security_modal:')
            || interaction.customId.startsWith('manage_embeds_modal:')
            || interaction.customId.startsWith('manage_embeds_image_modal:')) {
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const manageCommand = client.slashCommands.get('manage');
            if (manageCommand && typeof manageCommand.handleModalSubmit === 'function') {
                const handled = await manageCommand.handleModalSubmit({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId === 'gv_create_modal') {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }

            const durationRaw = interaction.fields.getTextInputValue('gv_duration').trim();
            const winnersRaw = interaction.fields.getTextInputValue('gv_winners').trim();
            const prize = interaction.fields.getTextInputValue('gv_prize').trim();
            const description = (interaction.fields.getTextInputValue('gv_description') || '').trim();

            const durationMs = client.parseGiveawayDurationMs(durationRaw);
            const winnerCount = Number(winnersRaw);

            if (!durationMs) {
                return interaction.reply({
                    content: 'Invalid duration. Examples: `10 minutes`, `1h`, `2d 3h`.',
                    ephemeral: true
                });
            }
            if (!Number.isInteger(winnerCount) || winnerCount < 1 || winnerCount > 25) {
                return interaction.reply({
                    content: 'Number of winners must be a whole number between 1 and 25.',
                    ephemeral: true
                });
            }
            if (!prize) {
                return interaction.reply({ content: 'Prize is required.', ephemeral: true });
            }

            const now = Date.now();
            const draftKey = client.getGiveawayDraftKey(interaction.guildId, interaction.user.id);
            const draft = {
                guildId: interaction.guildId,
                channelId: interaction.channelId,
                hostId: interaction.user.id,
                prize,
                description,
                durationMs,
                winnerCount,
                createdAt: now,
                endAt: now + durationMs,
                roleBonuses: [],
                selectedBonusRoleIds: []
            };

            client.giveawayDrafts.set(draftKey, draft);

            return interaction.reply({
                ...client.buildGiveawayDraftPayload(draft),
                ephemeral: true
            });
        }

        if (interaction.customId.startsWith('gv_edit_modal:')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This must be used in a server.', ephemeral: true });
            }
            if (!client.isMemberAllowed(interaction.member)) {
                return interaction.reply({ content: 'You do not have permission to edit giveaways.', ephemeral: true });
            }

            const giveawayId = interaction.customId.slice('gv_edit_modal:'.length);
            const giveaway = client.getGiveaway(interaction.guildId, giveawayId);
            if (!giveaway) {
                return interaction.reply({ content: 'This giveaway could not be found.', ephemeral: true });
            }
            if (giveaway.ended || Date.now() >= Number(giveaway.endAt)) {
                return interaction.reply({ content: 'Ended giveaways cannot be edited.', ephemeral: true });
            }

            const durationRaw = interaction.fields.getTextInputValue('gv_edit_duration').trim();
            const winnersRaw = interaction.fields.getTextInputValue('gv_edit_winners').trim();
            const prize = interaction.fields.getTextInputValue('gv_edit_prize').trim();
            const description = (interaction.fields.getTextInputValue('gv_edit_description') || '').trim();
            const durationMs = client.parseGiveawayDurationMs(durationRaw);
            const winnerCount = Number(winnersRaw);

            if (!durationMs) {
                return interaction.reply({ content: 'Invalid duration. Examples: `10 minutes`, `1h`, `2d 3h`.', ephemeral: true });
            }
            if (!Number.isInteger(winnerCount) || winnerCount < 1 || winnerCount > 25) {
                return interaction.reply({ content: 'Number of winners must be a whole number between 1 and 25.', ephemeral: true });
            }
            if (!prize) {
                return interaction.reply({ content: 'Prize is required.', ephemeral: true });
            }

            giveaway.prize = prize;
            giveaway.description = description;
            giveaway.winnerCount = winnerCount;
            giveaway.endAt = Date.now() + durationMs;
            client.upsertGiveaway(interaction.guildId, giveaway);
            client.scheduleGiveaway(giveaway);

            const resolved = await client.resolveGiveawayMessage(giveaway);
            if (resolved?.message) {
                await resolved.message.edit({
                    embeds: [client.buildGiveawayEmbed(giveaway)],
                    components: client.buildGiveawayComponents(giveaway)
                });
            }

            return interaction.reply({ content: 'Giveaway updated successfully.', ephemeral: true });
        }

        if (interaction.customId !== 'ar_create_modal' && interaction.customId !== 'ar_edit_response_modal') return;

        if (!interaction.guild) {
            return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
        }
        if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
            return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
        }

        const draftKey = client.getAutoresponderDraftKey(interaction.guildId, interaction.user.id);
        const draft = client.autoresponderDrafts.get(draftKey);

        if (interaction.customId === 'ar_create_modal') {
            const trigger = interaction.fields.getTextInputValue('ar_trigger').trim();
            const response = interaction.fields.getTextInputValue('ar_response').trim();

            if (!trigger || !response) {
                return interaction.reply({ content: 'Trigger and response are required.', ephemeral: true });
            }

            const nextDraft = {
                trigger,
                response,
                enabled: true,
                matchType: 'contains',
                allowedChannelIds: [],
                ignoredChannelIds: [],
                allowedRoleIds: [],
                ignoredRoleIds: [],
                allowedUserIds: [],
                ignoredUserIds: [],
                createdBy: interaction.user.id,
                createdAt: new Date().toISOString()
            };

            client.autoresponderDrafts.set(draftKey, nextDraft);

            return interaction.reply({
                content: 'Initial values saved. Configure filters below:',
                ...client.buildAutoresponderConfigPayload(nextDraft),
                ephemeral: true
            });
        }

        if (!draft) {
            return interaction.reply({ content: 'No active autoresponder draft was found. Run /autoresponder again.', ephemeral: true });
        }

        const response = interaction.fields.getTextInputValue('ar_edit_response_text').trim();
        if (!response) {
            return interaction.reply({ content: 'Response text is required.', ephemeral: true });
        }

        draft.response = response;
        client.autoresponderDrafts.set(draftKey, draft);

        return interaction.reply({
            content: 'Updated autoresponder response field.',
            ...client.buildAutoresponderConfigPayload(draft),
            ephemeral: true
        });
    }

    if (interaction.isButton()) {
        if (interaction.customId.startsWith('time_new:')) {
            return await client.slashCommands.get('time').handleButton({ interaction });
        }
        if (interaction.customId.startsWith('info_watchlist:')) {
            return await client.slashCommands.get('info').handleWatchlistButton({ client, interaction });
        }
        if (interaction.customId.startsWith('watchlist_page:')) {
            return await client.slashCommands.get('watchlist').handleInteraction({ client, interaction });
        }
        if (interaction.customId.startsWith(REVOKE_PREFIX)) {
            return handleForumRevoke(client, interaction);
        }
        if (interaction.customId === 'quota_quests' || interaction.customId === 'quota_recent_bans'
            || interaction.customId.startsWith('quota_bans_page:')
            || interaction.customId.startsWith('quota_admin_bans:')
            || interaction.customId.startsWith('quota_admin_page:')) {
            const quotaCommand = client.slashCommands.get('performance');
            if (quotaCommand && typeof quotaCommand.handleButton === 'function') {
                const handled = await quotaCommand.handleButton({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('sections_demo:')) {
            const sectionsCommand = client.slashCommands.get('sections');
            if (sectionsCommand && typeof sectionsCommand.handleButton === 'function') {
                const handled = await sectionsCommand.handleButton({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('appealnotification_confirm:')
            || interaction.customId.startsWith('appealnotification_cancel:')) {
            return await client.slashCommands.get('appealnotification').handleButton({ client, interaction });
        }

        if (interaction.customId.startsWith('appeal_resolved:')) {
            if (!client.isManuallyAddedModerator(interaction.user.id)) {
                return interaction.reply({
                    content: 'You must be manually added as a moderator before resolving Appeals logs.',
                    ephemeral: true
                });
            }

            const resolvedEmbed = interaction.message.embeds?.[0]
                ? EmbedBuilder.from(interaction.message.embeds[0]).setColor(0x57F287)
                : null;
            return interaction.update({
                embeds: resolvedEmbed ? [resolvedEmbed] : [],
                components: []
            });
        }

        if (interaction.customId.startsWith('info_blacklist_menu:')) {
            if (!client.isManuallyAddedModerator(interaction.user.id)) {
                return interaction.reply({ content: 'You must be manually added as a moderator before using this action.', ephemeral: true });
            }
            const userId = interaction.customId.slice('info_blacklist_menu:'.length);
            const row = blacklistActions.buildBlacklistMenu(userId);

            return interaction.reply({
                content: `Choose blacklist type for: **${userId}**`,
                components: [row],
                ephemeral: true
            });
        }

        if (interaction.customId.startsWith('info_unban_menu:')) {
            if (!client.isManuallyAddedModerator(interaction.user.id)) {
                return interaction.reply({ content: 'You must be manually added as a moderator before using this action.', ephemeral: true });
            }
            const userId = interaction.customId.slice('info_unban_menu:'.length);
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`info_unban_archive:${userId}:Blacklist`)
                    .setLabel('Blacklist')
                    .setStyle(ButtonStyle.Danger),
                new ButtonBuilder()
                    .setCustomId(`info_unban_archive:${userId}:TB Duels Blacklist`)
                    .setLabel('TB Duels Blacklist')
                    .setStyle(ButtonStyle.Danger)
            );

            return interaction.reply({
                content: `Choose blacklist type to unban: **${userId}**`,
                components: [row],
                ephemeral: true
            });
        }

        if (interaction.customId.startsWith('info_unban_archive:')) {
            if (!client.isManuallyAddedModerator(interaction.user.id)) {
                return interaction.reply({ content: 'You must be manually added as a moderator before using this action.', ephemeral: true });
            }
            const [, userId, listName] = interaction.customId.split(':');
            const { getEffectiveCredentials } = require('./commands/trelloCredentials');
            const credentials = getEffectiveCredentials(interaction.user.id);

            if (!credentials) {
                return interaction.reply({
                    content: 'Register your Trello account with /register before archiving blacklist cards.',
                    ephemeral: true
                });
            }

            await interaction.deferReply({ ephemeral: true });

            let cardArchived = false;
            try {
                const infoCommand = client.slashCommands.get('info') || require('./commands/info');
                const infoData = await infoCommand.fetchInfoData(userId, interaction.user.id);
                const existingCards = infoData.trelloCards || [];
                const targetCard = existingCards.find(card => card.listName.toLowerCase() === listName.toLowerCase());
                if (!targetCard?.id) {
                    return interaction.editReply(`No active card for **${userId}** was found in **${listName}**.`);
                }

                const auth = new URLSearchParams({ key: credentials.key, token: credentials.token, value: 'true' });
                const archiveResponse = await fetch(`https://api.trello.com/1/cards/${targetCard.id}/closed?${auth}`, { method: 'PUT' });
                if (!archiveResponse.ok) throw new Error(`Trello card archive failed with status ${archiveResponse.status}`);
                cardArchived = true;

                const duplicateEmbed = infoCommand.buildInfoEmbed(
                    infoData.user,
                    infoData.avatarUrl,
                    infoData.gameActivity,
                    existingCards.filter(card => card.id !== targetCard.id),
                    { watchlistEntry: client.watchlist.get(userId) }
                );
                await interaction.editReply({
                    embeds: [duplicateEmbed],
                    components: infoCommand.buildInfoComponents(userId, {
                        watchlistEntry: client.watchlist.get(userId), username: infoData.user.name,
                        ...infoCommand.getWatchlistPermissions(client, interaction)
                    })
                });

                return;
            } catch (err) {
                console.error('Failed to archive Trello blacklist card:', err);
                if (cardArchived) {
                    return interaction.editReply('The Trello card was archived, but the refreshed info embed could not be displayed.');
                }
                return interaction.editReply('I could not archive the Trello card. Check your registered credentials and board access.');
            }
        }

        if (interaction.customId.startsWith('info_blacklist_add:') ||
            interaction.customId.startsWith('info_blacklist_week_add:') ||
            interaction.customId.startsWith('info_blacklist_farmers_add:')) {
            if (!client.isManuallyAddedModerator(interaction.user.id)) {
                return interaction.reply({ content: 'You must be manually added as a moderator before using this action.', ephemeral: true });
            }
            const { getEffectiveCredentials } = require('./commands/trelloCredentials');
            const credentials = getEffectiveCredentials(interaction.user.id);

            if (!credentials) {
                return interaction.reply({
                    content: 'Register your Trello account with /register before adding blacklist cards.',
                    ephemeral: true
                });
            }

            let request;
            try {
                request = blacklistActions.getBlacklistRequest(interaction);
            } catch (error) {
                return interaction.reply({ content: error.message, ephemeral: true });
            }
            const { userId, listName, days, comment } = request;
            await interaction.deferReply({ ephemeral: true });

            let cardCreated = false;
            let commentAdded = false;
            let dueDateSet = false;
            let dueDateUpdated = false;
            let cardUrl = '';
            try {
                const auth = new URLSearchParams({ key: credentials.key, token: credentials.token });
                const listsResponse = await fetch(`https://api.trello.com/1/boards/QpzzqyE8/lists?fields=id,name&${auth}`);
                if (!listsResponse.ok) throw new Error(`Trello list lookup failed with status ${listsResponse.status}`);

                const lists = await listsResponse.json();
                const targetList = lists.find(list => String(list.name || '').trim().toLowerCase() === listName.toLowerCase());
                if (!targetList) {
                    return interaction.editReply(`The Trello list "${listName}" was not found on the configured board.`);
                }

                const infoCommand = client.slashCommands.get('info') || require('./commands/info');
                const infoData = await infoCommand.fetchInfoData(userId, interaction.user.id);
                const existingCards = infoData.trelloCards || [];
                const existingCard = blacklistActions.findSelectedCard(existingCards, listName);
                if (request.farmers) {
                    await interaction.editReply({
                        content: 'Applying Farmers blacklist and checking due date... <a:Loading:1564411829290008737>',
                        components: []
                    });
                    const result = await blacklistActions.applyFarmers({
                        credentials, listId: targetList.id, userId, username: infoData.user.name,
                        existingCard, watchlist: client.watchlist
                    });
                    cardCreated = result.created;
                    cardUrl = String(result.card?.shortUrl || result.card?.url || '').trim();
                    if (result.created && typeof client.addModLog === 'function' && interaction.guild) {
                        client.addModLog(interaction.guild.id, {
                            action: 'Ban', source: 'trello_blacklist', blacklistType: listName,
                            userId: String(userId), userTag: String(infoData.user.name || userId),
                            moderatorId: client.whitelistedModeratorIds.has(interaction.user.id) ? client.statsOwnerId : interaction.user.id,
                            moderatorTag: interaction.user.tag, timestamp: new Date().toISOString()
                        });
                    }
                    if (result.failures.length) {
                        return interaction.editReply({
                            content: `Farmers card ${result.created ? 'created' : 'updated'} in **${listName}**${cardUrl ? `: ${cardUrl}` : '.'}\n${result.failures.join('\n')}`,
                            components: []
                        });
                    }
                    const cards = [
                        ...existingCards.filter(card => card !== existingCard),
                        { listName, url: cardUrl, due: result.dueDate }
                    ];
                    const embed = infoCommand.buildInfoEmbed(infoData.user, infoData.avatarUrl, infoData.gameActivity, cards, {
                        watchlistEntry: client.watchlist.get(userId)
                    });
                    return interaction.editReply({
                        content: `Farmers blacklist ${result.created ? 'created' : 'updated'} for **${listName}**. The API ban is awaiting action.`,
                        embeds: [embed],
                        components: infoCommand.buildInfoComponents(userId, {
                            watchlistEntry: client.watchlist.get(userId), username: infoData.user.name,
                            ...infoCommand.getWatchlistPermissions(client, interaction)
                        })
                    });
                }
                if (existingCard) {
                    const dueTimestamp = existingCard.due
                        ? Math.floor(new Date(existingCard.due).getTime() / 1000)
                        : null;
                    const endMessage = dueTimestamp
                        ? ` Ban ends <t:${dueTimestamp}:F> (<t:${dueTimestamp}:R>).`
                        : ' The ban end date is unavailable.';
                    return interaction.editReply(`**${userId}** has already been blacklisted in **${listName}**.${endMessage}`);
                }

                const { card, dueDate } = await blacklistActions.createBlacklistCard(credentials, targetList.id, userId, days);
                cardCreated = true;
                cardUrl = String(card?.shortUrl || card?.url || '').trim();

                if (typeof client.addModLog === 'function' && interaction.guild) {
                    client.addModLog(interaction.guild.id, {
                        action: 'Ban',
                        source: 'trello_blacklist',
                        blacklistType: listName,
                        userId: String(userId),
                        userTag: String(infoData?.user?.name || userId),
                        moderatorId: client.whitelistedModeratorIds.has(interaction.user.id)
                            ? client.statsOwnerId
                            : interaction.user.id,
                        moderatorTag: interaction.user.tag,
                        timestamp: new Date().toISOString()
                    });
                }

                if (days === 7) {
                    await blacklistActions.setBlacklistDueDate(credentials, card.id, dueDate);
                    dueDateSet = true;
                }
                if (comment) {
                    await blacklistActions.addBlacklistComment(credentials, card.id, comment);
                    commentAdded = true;
                }
                if (days === 7) {
                    await interaction.editReply({
                        content: 'Changing due date... <a:Loading:1564411829290008737>',
                        components: []
                    });
                    await blacklistActions.verifyBlacklistDueDate(credentials, card.id, dueDate);
                    dueDateUpdated = true;
                }
                if (!cardUrl) throw new Error('Trello did not return a card URL');

                const allTrelloCards = [...(infoData.trelloCards || []), { listName, url: cardUrl, due: dueDate }]
                    .filter((card, index, cards) => cards.findIndex(existing =>
                        existing.listName === card.listName && existing.url === card.url
                    ) === index);
                const duplicateEmbed = infoCommand.buildInfoEmbed(
                    infoData.user,
                    infoData.avatarUrl,
                    infoData.gameActivity,
                    allTrelloCards,
                    { watchlistEntry: client.watchlist.get(userId) }
                );
                await interaction.editReply({
                    content: '',
                    embeds: [duplicateEmbed],
                    components: infoCommand.buildInfoComponents(userId, {
                        watchlistEntry: client.watchlist.get(userId), username: infoData.user.name,
                        ...infoCommand.getWatchlistPermissions(client, interaction)
                    })
                });

                const gameNameMap = {
                    blacklist: 'Custom Minigames',
                    'tb duels blacklist': 'Timebomb Duels'
                };
                const gameName = gameNameMap[String(listName || '').trim().toLowerCase()] || String(listName || 'the selected game');
                const reportedUsername = String(infoData?.user?.name || userId);
                const moderatorReport = `\`\`\`\nThank you for reporting ${reportedUsername} - ${userId}. They have been banned from ${gameName}.\n\`\`\``;

                return interaction.followUp({
                    content: moderatorReport,
                    ephemeral: true
                });
            } catch (err) {
                console.error('Failed to create Trello blacklist card:', err);
                if (request.farmers) {
                    return interaction.editReply({
                        content: cardCreated
                            ? `The Farmers card was created${cardUrl ? `: ${cardUrl}` : ''}, but the result could not be displayed. Check the card and watchlist before retrying.`
                            : 'Farmers could not be completed. Check the selected Trello card and watchlist before retrying.',
                        components: []
                    });
                }
                if (cardCreated) {
                    if (days === 7 && !dueDateUpdated && (!dueDateSet || commentAdded)) {
                        return interaction.editReply({
                            content: `The card was added to **${listName}**, but its one-week due date could not be confirmed. ${commentAdded ? 'Your comment was saved.' : 'The comment has not been added.'} Please check the Trello automation rule and correct the due date manually${cardUrl ? `: ${cardUrl}` : ' in Trello'}.`,
                            components: []
                        });
                    }
                    if (comment && !commentAdded) {
                        return interaction.editReply({
                            content: `The one-week card was added to **${listName}**, but its comment could not be saved and its due date has not been checked for later automation changes. Please check the due date and add the comment manually${cardUrl ? `: ${cardUrl}` : ' in Trello'}.`,
                            components: []
                        });
                    }
                    return interaction.editReply('The Trello card was added, but the refreshed info embed could not be displayed.');
                }
                if (/Roblox.*status 429/i.test(String(err.message))) {
                    return interaction.editReply('Roblox is rate-limiting the bot. The Trello card was not created. Please try again later.');
                }
                return interaction.editReply('I could not create the Trello card. Check your registered credentials and board access.');
            }
        }

        if (interaction.customId.startsWith('forumping_close:') || interaction.customId.startsWith('forumping_close_reason:')) {
            if (!interaction.guild || !interaction.channel?.isThread()) {
                return interaction.reply({ content: 'This action must be used inside a forum post.', ephemeral: true });
            }
            if (!client.isMemberAllowed(interaction.member)) {
                return interaction.reply({ content: 'You do not have permission to close this post.', ephemeral: true });
            }

            const thread = interaction.channel;
            if (thread.locked) {
                return interaction.reply({ content: 'This post is already closed.', ephemeral: true });
            }

            if (interaction.customId.startsWith('forumping_close_reason:')) {
                const modal = new ModalBuilder()
                    .setCustomId(`forumping_close_reason_modal:${thread.id}`)
                    .setTitle('Close With Reason');
                const reasonInput = new TextInputBuilder()
                    .setCustomId('forumping_close_reason_input')
                    .setLabel('Reason')
                    .setPlaceholder('Reason for closing the post, e.g. "Resolved"')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true)
                    .setMaxLength(1000);
                modal.addComponents(new ActionRowBuilder().addComponents(reasonInput));
                return interaction.showModal(modal);
            }

            const confirmRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`forumping_close_confirm:${thread.id}`)
                    .setLabel('Confirm Close')
                    .setStyle(ButtonStyle.Danger),
                new ButtonBuilder()
                    .setCustomId(`forumping_close_cancel:${thread.id}`)
                    .setLabel('Cancel')
                    .setStyle(ButtonStyle.Secondary)
            );
            return interaction.reply({
                content: '⚠️ Are you sure you want to close this post?',
                components: [confirmRow],
                ephemeral: true
            });
        }

        if (interaction.customId.startsWith('forumping_close_confirm:') || interaction.customId.startsWith('forumping_close_cancel:')) {
            if (!interaction.guild || !interaction.channel?.isThread()) {
                return interaction.reply({ content: 'This action must be used inside a forum post.', ephemeral: true });
            }
            if (!client.isMemberAllowed(interaction.member)) {
                return interaction.reply({ content: 'You do not have permission to close this post.', ephemeral: true });
            }

            if (interaction.customId.startsWith('forumping_close_cancel:')) {
                return interaction.update({ content: 'Close cancelled.', components: [] });
            }

            const thread = interaction.channel;
            if (thread.locked) {
                return interaction.update({ content: 'This post is already closed.', components: [] });
            }

            // ack immediately, since unfollowing every thread member can take longer than the 3s interaction window
            try {
                await interaction.deferUpdate();
                const result = await client.closeForumPost({ thread, closedBy: interaction.user, reason: null, tagId: FORUM_CLOSE_NO_REASON_TAG_ID });
                return await interaction.editReply({ content: result.success ? 'Post closed.' : result.error, components: [] });
            } catch (err) {
                console.error('Failed to close forum post via confirm button:', err);
                const content = 'Something went wrong while closing this post. Check the bot logs.';
                if (interaction.deferred || interaction.replied) {
                    return interaction.editReply({ content, components: [] }).catch(() => null);
                }
                return interaction.reply({ content, ephemeral: true }).catch(() => null);
            }
        }

        if (interaction.customId.startsWith('afk_notify_me:')) {
            const afkCommand = client.slashCommands.get('afk');
            if (afkCommand && typeof afkCommand.handleButton === 'function') {
                const handled = await afkCommand.handleButton({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('invite_revoke:')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }

            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const inviteCode = interaction.customId.split(':')[1];
            if (!inviteCode) {
                return interaction.reply({ content: 'Invite code is missing on this button.', ephemeral: true });
            }

            if (!interaction.guild.members.me.permissions.has(PermissionsBitField.Flags.ManageGuild)) {
                return interaction.reply({ content: 'I need Manage Server permission to revoke invites.', ephemeral: true });
            }

            try {
                const invite = await interaction.guild.invites.fetch(inviteCode).catch(() => null);
                if (!invite) {
                    return interaction.reply({ content: `Invite \`${inviteCode}\` is already gone or inaccessible.`, ephemeral: true });
                }

                await invite.delete(`Revoked by ${interaction.user.tag} (${interaction.user.id}) from invite tracker log button`);

                if (typeof client.addRevokedInvite === 'function') {
                    client.addRevokedInvite(interaction.guild.id, {
                        code: invite.code,
                        revokedById: interaction.user.id,
                        revokedByTag: interaction.user.tag,
                        inviterId: invite.inviterId || null,
                        inviterTag: invite.inviter?.tag || null,
                        usesAtRevoke: Number(invite.uses || 0),
                        revokedAt: new Date().toISOString()
                    });
                }

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`invite_revoke_done:${inviteCode}`)
                        .setLabel('Invite Revoked')
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(true)
                );

                await interaction.update({ components: [row] });
                return interaction.followUp({ content: `Revoked invite \`${inviteCode}\`.`, ephemeral: true });
            } catch (err) {
                console.error(`Failed to revoke invite ${inviteCode}:`, err);
                return interaction.reply({ content: `Failed to revoke invite \`${inviteCode}\`.`, ephemeral: true });
            }
        }

        if (interaction.customId.startsWith('remind_cancel:') || interaction.customId.startsWith('remind_edit:')) {
            const remindCommand = client.slashCommands.get('remind');
            if (remindCommand && typeof remindCommand.handleButton === 'function') {
                const handled = await remindCommand.handleButton({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId === 'publicperms_save' || interaction.customId === 'publicperms_cancel') {
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }

            const draftKey = `${interaction.guild.id}:${interaction.user.id}`;
            client.publicPermDrafts = client.publicPermDrafts || new Map();
            const draft = client.publicPermDrafts.get(draftKey);

            if (interaction.customId === 'publicperms_cancel') {
                client.publicPermDrafts.delete(draftKey);
                return interaction.update({ content: 'Public perms setup canceled.', components: [] });
            }

            if (!draft) {
                return interaction.reply({ content: 'No active public perms draft found. Run /publicperms set again.', ephemeral: true });
            }

            const selectedRoleIds = Array.isArray(draft.selectedRoleIds) ? draft.selectedRoleIds : [];
            client.publicAllowedRoles.set(interaction.guild.id, new Set(selectedRoleIds));
            client.savePublicPermissions();
            client.publicPermDrafts.delete(draftKey);

            const roleList = selectedRoleIds.length
                ? selectedRoleIds.map(roleId => `<@&${roleId}>`).join(', ')
                : 'none (only admins/managers will be able to use public commands)';

            return interaction.update({
                content: `Public command roles updated: ${roleList}`,
                components: []
            });
        }

        if (interaction.customId.startsWith('moddec_')) {
            const muteCommand = client.slashCommands.get('mute');
            if (muteCommand && typeof muteCommand.handleButton === 'function') {
                const handled = await muteCommand.handleButton({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('manage_')) {
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const manageCommand = client.slashCommands.get('manage');
            if (manageCommand && typeof manageCommand.handleButton === 'function') {
                const handled = await manageCommand.handleButton({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('modlogs_page:')) {
            const modlogsCommand = client.slashCommands.get('modlogs');
            if (modlogsCommand && typeof modlogsCommand.handleButton === 'function') {
                const handled = await modlogsCommand.handleButton({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId.startsWith('profile-ban-user-')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }

            if (!client.isMemberAllowed(interaction.member)) {
                return interaction.reply({ content: 'You do not have permission to ban users.', ephemeral: true });
            }

            const userId = interaction.customId.split('-').slice(3).join('-');
            const targetUser = await client.users.fetch(userId).catch(() => null);

            if (!targetUser) {
                return interaction.reply({ content: 'User could not be found.', ephemeral: true });
            }

            if (!interaction.guild.members.me.permissions.has(PermissionsBitField.Flags.BanMembers)) {
                return interaction.reply({ content: 'I do not have permission to ban members.', ephemeral: true });
            }

            const confirmButton = new ButtonBuilder()
                .setCustomId(`profile-ban-confirm-${userId}`)
                .setLabel('Confirm Ban')
                .setStyle(ButtonStyle.Danger);
            const cancelButton = new ButtonBuilder()
                .setCustomId(`profile-ban-cancel-${userId}`)
                .setLabel('Cancel')
                .setStyle(ButtonStyle.Secondary);
            
            const row = new ActionRowBuilder().addComponents(confirmButton, cancelButton);

            return interaction.reply({
                content: `⚠️ Are you sure you want to ban **${targetUser.tag}**?`,
                components: [row],
                ephemeral: true
            });
        }

        if (interaction.customId.startsWith('profile-ban-confirm-')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }

            if (!client.isMemberAllowed(interaction.member)) {
                return interaction.reply({ content: 'You do not have permission to ban users.', ephemeral: true });
            }

            const userId = interaction.customId.split('-').slice(3).join('-');
            const targetUser = await client.users.fetch(userId).catch(() => null);

            if (!targetUser) {
                return interaction.reply({ content: 'User could not be found.', ephemeral: true });
            }

            const targetMember = await interaction.guild.members.fetch(userId).catch(() => null);

            if (!interaction.guild.members.me.permissions.has(PermissionsBitField.Flags.BanMembers)) {
                return interaction.reply({ content: 'I do not have permission to ban members.', ephemeral: true });
            }

            try {
                await client.sendModerationDm({
                    userId: userId,
                    guildName: interaction.guild.name,
                    action: 'ban',
                    reason: 'Banned via profile command'
                });

                await interaction.guild.members.ban(userId, { reason: 'Banned via profile command' });

                if (client.addModLog) {
                    await client.addModLog({
                        client,
                        guildId: interaction.guild.id,
                        moderatorId: interaction.user.id,
                        targetId: userId,
                        action: 'ban',
                        reason: 'Banned via profile command',
                        robloxId: null
                    });
                }

                return interaction.update({
                    content: `✅ ${targetUser.tag} has been banned.`,
                    components: []
                });
            } catch (err) {
                console.error('Error banning user from profile button:', err);
                return interaction.reply({
                    content: 'An error occurred while attempting to ban the user.',
                    ephemeral: true
                });
            }
        }

        if (interaction.customId.startsWith('profile-ban-cancel-')) {
            return interaction.update({
                content: '❌ Ban cancelled.',
                components: []
            });
        }

        if (interaction.customId === 'gv_bonus_create' || interaction.customId === 'gv_bonus_cancel') {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }

            const draftKey = client.getGiveawayDraftKey(interaction.guildId, interaction.user.id);
            const draft = client.giveawayDrafts.get(draftKey);
            if (!draft) {
                return interaction.reply({ content: 'No giveaway setup draft found. Run /gcreate again.', ephemeral: true });
            }

            if (interaction.customId === 'gv_bonus_cancel') {
                client.giveawayDrafts.delete(draftKey);
                return interaction.update({ content: 'Giveaway setup canceled.', embeds: [], components: [] });
            }

            if (interaction.customId === 'gv_bonus_create') {
                const now = Date.now();
                const selectedRoleIds = Array.isArray(draft.selectedBonusRoleIds)
                    ? draft.selectedBonusRoleIds.map(String)
                    : [];
                const giveaway = {
                    id: String(BigInt(now) * 1000000n + BigInt(Math.floor(Math.random() * 1_000_000))),
                    guildId: draft.guildId,
                    channelId: draft.channelId,
                    messageId: '',
                    hostId: draft.hostId,
                    prize: draft.prize,
                    description: draft.description,
                    durationMs: draft.durationMs,
                    winnerCount: draft.winnerCount,
                    createdAt: now,
                    endAt: now + draft.durationMs,
                    entries: [],
                    entryWeights: {},
                    ended: false,
                    winnerIds: [],
                    roleBonuses: client.getGiveawayRoleBonusesFromPresetSelection(draft.guildId, selectedRoleIds)
                };

                const channel = interaction.guild.channels.cache.get(draft.channelId)
                    || await interaction.guild.channels.fetch(draft.channelId).catch(() => null);
                if (!channel || !channel.isTextBased()) {
                    return interaction.reply({ content: 'Original channel is unavailable. Run /gcreate again.', ephemeral: true });
                }

                const msg = await channel.send({
                    embeds: [client.buildGiveawayEmbed(giveaway)],
                    components: client.buildGiveawayComponents(giveaway)
                });

                giveaway.messageId = msg.id;
                client.upsertGiveaway(interaction.guildId, giveaway);
                client.scheduleGiveaway(giveaway);
                client.giveawayDrafts.delete(draftKey);

                return interaction.update({
                    content: `The giveaway was successfully created! ID: ${giveaway.id}`,
                    embeds: [],
                    components: []
                });
            }
        }

        if (interaction.customId.startsWith('gv_edit:')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This must be used in a server.', ephemeral: true });
            }
            if (!client.isMemberAllowed(interaction.member)) {
                return interaction.reply({ content: 'You do not have permission to edit giveaways.', ephemeral: true });
            }

            const giveawayId = interaction.customId.slice('gv_edit:'.length);
            const giveaway = client.getGiveaway(interaction.guildId, giveawayId);
            if (!giveaway) {
                return interaction.reply({ content: 'This giveaway could not be found.', ephemeral: true });
            }
            if (giveaway.ended || Date.now() >= Number(giveaway.endAt)) {
                return interaction.reply({ content: 'Ended giveaways cannot be edited.', ephemeral: true });
            }

            const modal = new ModalBuilder()
                .setCustomId(`gv_edit_modal:${giveaway.id}`)
                .setTitle('Edit Giveaway');
            const duration = new TextInputBuilder()
                .setCustomId('gv_edit_duration')
                .setLabel('Duration (10m, 2h, 1s)')
                .setPlaceholder('Examples: 10m, 2h, 1s')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(80)
                .setValue('10m');
            const winners = new TextInputBuilder()
                .setCustomId('gv_edit_winners')
                .setLabel('Number of Winners')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(2)
                .setValue(String(giveaway.winnerCount || 1));
            const prize = new TextInputBuilder()
                .setCustomId('gv_edit_prize')
                .setLabel('Prize')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(200)
                .setValue(String(giveaway.prize || '').slice(0, 200));
            const description = new TextInputBuilder()
                .setCustomId('gv_edit_description')
                .setLabel('Description')
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(false)
                .setMaxLength(500)
                .setValue(String(giveaway.description || '').slice(0, 500));

            modal.addComponents(
                new ActionRowBuilder().addComponents(duration),
                new ActionRowBuilder().addComponents(winners),
                new ActionRowBuilder().addComponents(prize),
                new ActionRowBuilder().addComponents(description)
            );
            return interaction.showModal(modal);
        }

        if (interaction.customId.startsWith('gv_join:') || interaction.customId.startsWith('gv_leave:')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This button must be used in a server channel.', ephemeral: true });
            }

            const giveawayId = interaction.customId.split(':')[1];
            const giveaway = client.getGiveaway(interaction.guildId, giveawayId);
            if (!giveaway) {
                return interaction.reply({ content: 'This giveaway could not be found.', ephemeral: true });
            }
            if (giveaway.ended) {
                return interaction.reply({ content: 'This giveaway has already ended.', ephemeral: true });
            }

            const isJoined = giveaway.entries.includes(interaction.user.id);

            if (interaction.customId.startsWith('gv_join:')) {
                if (isJoined) {
                    const row = new ActionRowBuilder().addComponents(
                        new ButtonBuilder()
                            .setCustomId(`gv_leave:${giveaway.id}`)
                            .setLabel('Leave Giveaway')
                            .setStyle(ButtonStyle.Danger)
                    );

                    return interaction.reply({
                        content: 'You have already entered this giveaway!',
                        components: [row],
                        ephemeral: true
                    });
                }

                giveaway.entries.push(interaction.user.id);
                giveaway.entries = [...new Set(giveaway.entries)];
                giveaway.entryWeights = giveaway.entryWeights && typeof giveaway.entryWeights === 'object'
                    ? giveaway.entryWeights
                    : {};
                giveaway.entryWeights[interaction.user.id] = client.calculateGiveawayTicketsForMember(interaction.member, giveaway.roleBonuses || []);
                client.upsertGiveaway(interaction.guildId, giveaway);

                const resolved = await client.resolveGiveawayMessage(giveaway);
                if (resolved) {
                    await resolved.message.edit({
                        embeds: [client.buildGiveawayEmbed(giveaway)],
                        components: client.buildGiveawayComponents(giveaway)
                    }).catch(() => null);
                }

                return interaction.reply({ content: 'You are now entered in this giveaway.', ephemeral: true });
            }

            if (!isJoined) {
                return interaction.reply({ content: 'You are not currently entered in this giveaway.', ephemeral: true });
            }

            giveaway.entries = giveaway.entries.filter(id => id !== interaction.user.id);
            if (giveaway.entryWeights && typeof giveaway.entryWeights === 'object') {
                delete giveaway.entryWeights[interaction.user.id];
            }
            client.upsertGiveaway(interaction.guildId, giveaway);

            const resolved = await client.resolveGiveawayMessage(giveaway);
            if (resolved) {
                await resolved.message.edit({
                    embeds: [client.buildGiveawayEmbed(giveaway)],
                    components: client.buildGiveawayComponents(giveaway)
                }).catch(() => null);
            }

            return interaction.reply({ content: 'You have left this giveaway.', ephemeral: true });
        }

        if (interaction.customId.startsWith('ar_page:') || interaction.customId === 'ar_create_start' || interaction.customId === 'ar_toggle_exact' || interaction.customId === 'ar_toggle_enabled' || interaction.customId === 'ar_edit_response' || interaction.customId === 'ar_save' || interaction.customId === 'ar_cancel' || interaction.customId === 'ar_config_users' || interaction.customId === 'ar_delete') {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            if (interaction.customId === 'ar_create_start') {
                const modal = new ModalBuilder()
                    .setCustomId('ar_create_modal')
                    .setTitle('Create Autoresponder');

                const triggerInput = new TextInputBuilder()
                    .setCustomId('ar_trigger')
                    .setLabel('Trigger Word/Phrase')
                    .setPlaceholder('Example: hello')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setMaxLength(120);

                const responseInput = new TextInputBuilder()
                    .setCustomId('ar_response')
                    .setLabel('Response Text')
                    .setPlaceholder('Enter the exact text the bot should send')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true)
                    .setMaxLength(1800);

                modal.addComponents(
                    new ActionRowBuilder().addComponents(triggerInput),
                    new ActionRowBuilder().addComponents(responseInput)
                );

                return interaction.showModal(modal);
            }

            if (interaction.customId.startsWith('ar_page:')) {
                const page = Number(interaction.customId.split(':')[1]);
                const autoresponderCommand = client.slashCommands.get('autoresponder');
                if (!autoresponderCommand?.buildListPayload) {
                    return interaction.reply({ content: 'Autoresponder list is unavailable in this build.', ephemeral: true });
                }
                return interaction.update(autoresponderCommand.buildListPayload({
                    client,
                    guildId: interaction.guildId,
                    page
                }));
            }

            const draftKey = client.getAutoresponderDraftKey(interaction.guildId, interaction.user.id);
            const draft = client.autoresponderDrafts.get(draftKey);
            if (!draft) {
                return interaction.reply({ content: 'No active autoresponder draft was found. Run /autoresponder again.', ephemeral: true });
            }

            if (interaction.customId === 'ar_toggle_exact') {
                draft.matchType = draft.matchType === 'exact' ? 'contains' : 'exact';
                client.autoresponderDrafts.set(draftKey, draft);
                return interaction.update({
                    content: 'Updated match mode.',
                    ...client.buildAutoresponderConfigPayload(draft)
                });
            }

            if (interaction.customId === 'ar_toggle_enabled') {
                draft.enabled = !draft.enabled;
                client.autoresponderDrafts.set(draftKey, draft);
                return interaction.update({
                    content: draft.enabled ? 'Autoresponder enabled.' : 'Autoresponder disabled.',
                    ...client.buildAutoresponderConfigPayload(draft)
                });
            }

            if (interaction.customId === 'ar_edit_response') {
                const modal = new ModalBuilder()
                    .setCustomId('ar_edit_response_modal')
                    .setTitle('Edit Autoresponder Response');

                const responseInput = new TextInputBuilder()
                    .setCustomId('ar_edit_response_text')
                    .setLabel('Response Text')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true)
                    .setMaxLength(1800)
                    .setValue(draft.response || '');

                modal.addComponents(new ActionRowBuilder().addComponents(responseInput));
                return interaction.showModal(modal);
            }

            if (interaction.customId === 'ar_config_users') {
                return interaction.reply({
                    content: 'Configure user filters for this autoresponder below:',
                    ...client.buildAutoresponderUserConfigPayload(draft),
                    ephemeral: true
                });
            }

            if (interaction.customId === 'ar_cancel') {
                client.autoresponderDrafts.delete(draftKey);
                return interaction.update({ content: 'Autoresponder setup canceled.', embeds: [], components: [] });
            }

            if (interaction.customId === 'ar_delete') {
                if (!draft.editingId) {
                    return interaction.reply({ content: 'You can only delete an existing autoresponder while editing it.', ephemeral: true });
                }

                const removed = client.deleteAutoresponder(interaction.guildId, draft.editingId);
                client.autoresponderDrafts.delete(draftKey);
                if (!removed) {
                    return interaction.update({ content: 'That autoresponder was already removed.', embeds: [], components: [] });
                }

                return interaction.update({
                    content: `Deleted autoresponder for trigger \`${draft.trigger}\`.`,
                    embeds: [],
                    components: []
                });
            }

            if (interaction.customId === 'ar_save') {
                const entryId = draft.editingId || `ar_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
                const entry = { ...draft, id: entryId };
                delete entry.editingId;
                client.upsertAutoresponder(interaction.guildId, entry);
                client.autoresponderDrafts.delete(draftKey);

                return interaction.update({
                    content: `Saved autoresponder for trigger \`${entry.trigger}\`.`,
                    embeds: [],
                    components: []
                });
            }
        }

        if (interaction.customId.startsWith('globalmod_undo:')) {
            const undoKey = interaction.customId.split(':')[1];

            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this button.', ephemeral: true });
            }

            const actionData = client.getPendingGlobalModUndoAction(undoKey);
            if (!actionData) {
                return interaction.reply({ content: 'This undo action is no longer available.', ephemeral: true });
            }

            const sourceGuild = client.guilds.cache.get(actionData.sourceGuildId)
                || await client.guilds.fetch(actionData.sourceGuildId).catch(() => null);
            if (!sourceGuild) {
                return interaction.reply({ content: 'Source server is unavailable for undo.', ephemeral: true });
            }

            const actionLower = String(actionData.action || '').toLowerCase();
            let revertedAction = null;

            try {
                if (actionLower === 'mute') {
                    const member = await sourceGuild.members.fetch(actionData.userId).catch(() => null);
                    if (!member) {
                        return interaction.reply({ content: 'Member is no longer in the source server, so mute cannot be undone.', ephemeral: true });
                    }
                    await member.timeout(null, 'Undone from HQ global logs');
                    revertedAction = 'Unmute';
                } else if (actionLower === 'ban') {
                    await sourceGuild.members.unban(actionData.userId);
                    revertedAction = 'Unban';
                } else {
                    return interaction.reply({ content: 'This action type cannot be undone from global logs.', ephemeral: true });
                }

                if (client.addModLog) {
                    let robloxId = null;
                    try {
                        if (client.getLinkedRobloxId) robloxId = await client.getLinkedRobloxId(sourceGuild.id, actionData.userId);
                    } catch (err) {
                        console.error('Failed to lookup robloxId for global undo modlog:', err);
                    }
                    client.addModLog(sourceGuild.id, {
                        action: revertedAction,
                        userId: actionData.userId,
                        userTag: actionData.userTag || `<@${actionData.userId}>`,
                        robloxId,
                        moderatorId: interaction.user.id,
                        moderatorTag: interaction.user.tag,
                        reason: 'Undone from HQ global logs',
                        timestamp: new Date().toISOString()
                    });
                }

                client.deletePendingGlobalModUndoAction(undoKey);

                const disabledRow = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`globalmod_undo_used:${undoKey}`)
                        .setLabel('Undo Used')
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(true)
                );

                await interaction.update({ components: [disabledRow] });
                return interaction.followUp({
                    content: `${revertedAction} completed in ${sourceGuild.name} for <@${actionData.userId}>.`,
                    ephemeral: true
                });
            } catch (err) {
                console.error('[GlobalAudit] Undo failed:', err);
                return interaction.reply({ content: 'Failed to undo this action. Check permissions and current target state.', ephemeral: true });
            }
        }

        if (interaction.customId.startsWith('perms_undo:')) {
            const undoKey = interaction.customId.split(':')[1];

            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this button.', ephemeral: true });
            }

            const actionData = client.getPendingPermsUndoAction(undoKey);
            if (!actionData) {
                return interaction.reply({ content: 'This undo action is no longer available.', ephemeral: true });
            }

            if (actionData.hadExistingPermConfig) {
                client.allowedRoles.set(actionData.sourceGuildId, new Set(actionData.previousRoleIds));
            } else {
                client.allowedRoles.delete(actionData.sourceGuildId);
            }
            client.savePermissions();
            client.deletePendingPermsUndoAction(undoKey);

            const sourceGuild = client.guilds.cache.get(actionData.sourceGuildId)
                || await client.guilds.fetch(actionData.sourceGuildId).catch(() => null);

            const restoredRoleNames = actionData.previousRoleIds
                .map(id => sourceGuild?.roles?.cache?.get(id)?.name || `Unknown Role (${id})`);

            const restoredText = actionData.hadExistingPermConfig
                ? (restoredRoleNames.length ? restoredRoleNames.join(', ') : 'none (command access restricted to server admins only)')
                : 'unrestricted (all members can use bot commands)';

            const disabledRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`perms_undo_used:${undoKey}`)
                    .setLabel('Undo Used')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(true)
            );

            await interaction.update({ components: [disabledRow] });
            return interaction.followUp({
                content: `Perms were reverted for guild ${actionData.sourceGuildId}. Restored roles: ${restoredText}`,
                ephemeral: true
            });
        }

        if (interaction.customId.startsWith('mute_unmute_specific:') || interaction.customId.startsWith('mute_unmute_all:') || interaction.customId.startsWith('ban_unban_specific:') || interaction.customId.startsWith('ban_unban_all:')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }

            const actionKey = interaction.customId.split(':')[1];
            const actionData = client.getPendingModerationAction(actionKey);
            if (!actionData) {
                return interaction.reply({ content: 'This action is no longer available.', ephemeral: true });
            }
            if (interaction.user.id !== actionData.moderatorId) {
                return interaction.reply({ content: 'Only the moderator who ran the command can use this button.', ephemeral: true });
            }

            const isUnmuteSpecific = interaction.customId.startsWith('mute_unmute_specific:');
            const isUnmuteAll = interaction.customId.startsWith('mute_unmute_all:');
            const isUnbanSpecific = interaction.customId.startsWith('ban_unban_specific:');
            const isUnbanAll = interaction.customId.startsWith('ban_unban_all:');

            if (isUnmuteSpecific || isUnbanSpecific) {
                const verb = isUnmuteSpecific ? 'unmute' : 'unban';
                const options = actionData.users.slice(0, 25).map(user => ({
                    label: user.tag,
                    value: user.id,
                    description: `${verb.charAt(0).toUpperCase() + verb.slice(1)} ${user.tag}`.slice(0, 50)
                }));

                const menu = new StringSelectMenuBuilder()
                    .setCustomId(`${isUnmuteSpecific ? 'mute_unmute_specific_select' : 'ban_unban_specific_select'}:${actionKey}`)
                    .setPlaceholder(`Select users to ${verb}`)
                    .setMinValues(1)
                    .setMaxValues(Math.min(actionData.users.length, 25))
                    .addOptions(options);

                const row = new ActionRowBuilder().addComponents(menu);
                return interaction.reply({ content: `Select the user(s) to ${verb} for this action:`, components: [row], ephemeral: true });
            }

            if (isUnmuteAll || isUnbanAll) {
                const results = await Promise.all(actionData.users.map(async (user) => {
                    try {
                        if (actionData.type === 'mute') {
                            const member = await interaction.guild.members.fetch(user.id);
                            if (!member) {
                                return { user, success: false, reason: 'Member not found' };
                            }
                            await member.timeout(null, 'Unmuted via button');
                            if (typeof client.markLatestInfractionMuteAsAppealed === 'function') {
                                client.markLatestInfractionMuteAsAppealed(interaction.guild.id, user.id, Date.now());
                            }
                        } else {
                            await interaction.guild.members.unban(user.id);
                        }

                        if (client.addModLog) {
                            let robloxId = null;
                            try {
                                if (client.getLinkedRobloxId) robloxId = await client.getLinkedRobloxId(interaction.guild.id, user.id);
                            } catch (err) {
                                console.error('Failed to lookup robloxId for modlog:', err);
                            }
                            client.addModLog(interaction.guild.id, {
                                action: actionData.type === 'mute' ? 'Unmute' : 'Unban',
                                userId: user.id,
                                userTag: user.tag,
                                robloxId,
                                moderatorId: interaction.user.id,
                                moderatorTag: interaction.user.tag,
                                timestamp: new Date().toISOString()
                            });
                        }
                        return { user, success: true };
                    } catch (error) {
                        console.error(error);
                        return { user, success: false, reason: error.message };
                    }
                }));

                client.deletePendingModerationAction(actionKey);
                const successCount = results.filter(r => r.success).length;
                const failCount = results.length - successCount;
                if (successCount > 0 && client.sendActionStatusCard) {
                    const statusText = isUnmuteAll
                        ? (successCount === 1 ? 'A user was unmuted.' : `${successCount} users were unmuted.`)
                        : (successCount === 1 ? 'A user was unbanned.' : `${successCount} users were unbanned.`);
                    await client.sendActionStatusCard(interaction.channel || interaction.channelId, statusText);
                }
                const names = results.map(r => `${r.success ? `<@${r.user.id}>` : `${r.user.tag}`}`).join(', ');
                return interaction.reply({ content: `${actionData.type === 'mute' ? 'Unmute' : 'Unban'} all complete: ${successCount} succeeded, ${failCount} failed. ${names}`, ephemeral: true });
            }
        }

        if (interaction.customId === 'modlogs_remove_button') {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }

            if (!client.hardcodedAdmins?.has(interaction.user.id)) {
                return interaction.reply({ content: 'Only hardcoded admins can remove modlog cases.', ephemeral: true });
            }

            const logs = client.getModLogs(interaction.guild.id);
            if (!logs.length) {
                return interaction.reply({ content: 'No moderation logs are available to remove.', ephemeral: true });
            }

            const options = logs.slice(0, 25).map(log => ({
                label: `Case ${log.caseNumber ?? log.caseId ?? 'N/A'} - ${log.action}`,
                value: String(log.caseNumber ?? log.caseId),
                description: log.reason ? log.reason.slice(0, 50) : 'No reason provided'
            }));

            const menu = new StringSelectMenuBuilder()
                .setCustomId('modlogs_remove_select')
                .setPlaceholder('Select a case to remove')
                .addOptions(options);

            const row = new ActionRowBuilder().addComponents(menu);
            return interaction.reply({ content: 'Choose a case to remove from the modlogs:', components: [row], ephemeral: true });
        }
    }

    if (interaction.isChannelSelectMenu()) {
        if (interaction.customId.startsWith('manage_')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const manageCommand = client.slashCommands.get('manage');
            if (manageCommand && typeof manageCommand.handleChannelSelect === 'function') {
                const handled = await manageCommand.handleChannelSelect({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId !== 'ar_allowed_channels' && interaction.customId !== 'ar_ignored_channels') return;

        if (!interaction.guild) {
            return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
        }
        if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
            return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
        }

        const draftKey = client.getAutoresponderDraftKey(interaction.guildId, interaction.user.id);
        const draft = client.autoresponderDrafts.get(draftKey);
        if (!draft) {
            return interaction.reply({ content: 'No active autoresponder draft was found. Run /autoresponder again.', ephemeral: true });
        }

        if (interaction.customId === 'ar_allowed_channels') {
            draft.allowedChannelIds = [...new Set(interaction.values.map(String))];
            draft.ignoredChannelIds = draft.ignoredChannelIds.filter(id => !draft.allowedChannelIds.includes(id));
        } else {
            draft.ignoredChannelIds = [...new Set(interaction.values.map(String))];
            draft.allowedChannelIds = draft.allowedChannelIds.filter(id => !draft.ignoredChannelIds.includes(id));
        }
        client.autoresponderDrafts.set(draftKey, draft);

        return interaction.update({
            content: 'Updated channel filters.',
            ...client.buildAutoresponderConfigPayload(draft)
        });
    }

    if (interaction.isStringSelectMenu()) {
        if (interaction.customId.startsWith('watchlist_remove:') || interaction.customId.startsWith('watchlist_note:')) {
            return await client.slashCommands.get('watchlist').handleInteraction({ client, interaction });
        }
        if (interaction.customId.startsWith('manage_')) {
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const manageCommand = client.slashCommands.get('manage');
            if (manageCommand && typeof manageCommand.handleStringSelect === 'function') {
                const handled = await manageCommand.handleStringSelect({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId === 'gv_bonus_roles') {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }

            const draftKey = client.getGiveawayDraftKey(interaction.guildId, interaction.user.id);
            const draft = client.giveawayDrafts.get(draftKey);
            if (!draft) {
                return interaction.reply({ content: 'No giveaway setup draft found. Run /gcreate again.', ephemeral: true });
            }

            draft.selectedBonusRoleIds = [...new Set(interaction.values.map(String))];
            draft.roleBonuses = client.getGiveawayRoleBonusesFromPresetSelection(interaction.guildId, draft.selectedBonusRoleIds);
            client.giveawayDrafts.set(draftKey, draft);

            return interaction.update(client.buildGiveawayDraftPayload(draft));
        }

        if (interaction.customId === 'ar_existing_select') {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const selectedId = interaction.values[0];
            const all = client.getAutoresponders(interaction.guildId);
            const existing = all.find(item => item.id === selectedId);
            if (!existing) {
                return interaction.reply({ content: 'That autoresponder no longer exists.', ephemeral: true });
            }

            const draftKey = client.getAutoresponderDraftKey(interaction.guildId, interaction.user.id);
            const draft = {
                trigger: existing.trigger,
                response: existing.response,
                enabled: existing.enabled !== false,
                matchType: existing.matchType === 'exact' ? 'exact' : 'contains',
                allowedChannelIds: Array.isArray(existing.allowedChannelIds) ? [...existing.allowedChannelIds] : [],
                ignoredChannelIds: Array.isArray(existing.ignoredChannelIds) ? [...existing.ignoredChannelIds] : [],
                allowedRoleIds: Array.isArray(existing.allowedRoleIds) ? [...existing.allowedRoleIds] : [],
                ignoredRoleIds: Array.isArray(existing.ignoredRoleIds) ? [...existing.ignoredRoleIds] : [],
                allowedUserIds: Array.isArray(existing.allowedUserIds) ? [...existing.allowedUserIds] : [],
                ignoredUserIds: Array.isArray(existing.ignoredUserIds) ? [...existing.ignoredUserIds] : [],
                createdBy: existing.createdBy || interaction.user.id,
                createdAt: existing.createdAt || new Date().toISOString(),
                editingId: existing.id
            };
            client.autoresponderDrafts.set(draftKey, draft);

            return interaction.update({
                content: 'Editing selected autoresponder:',
                ...client.buildAutoresponderConfigPayload(draft)
            });
        }

        if (interaction.customId.startsWith('mute_unmute_specific_select:') || interaction.customId.startsWith('ban_unban_specific_select:')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }

            const actionKey = interaction.customId.split(':')[1];
            const actionData = client.getPendingModerationAction(actionKey);
            if (!actionData) {
                return interaction.reply({ content: 'This action is no longer available.', ephemeral: true });
            }
            if (interaction.user.id !== actionData.moderatorId) {
                return interaction.reply({ content: 'Only the moderator who ran the command can use this selection.', ephemeral: true });
            }

            const isUnmute = interaction.customId.startsWith('mute_unmute_specific_select:');
            const selectedUsers = interaction.values;
            const results = await Promise.all(selectedUsers.map(async (userId) => {
                const user = actionData.users.find(u => u.id === userId);
                try {
                    if (isUnmute) {
                        const member = await interaction.guild.members.fetch(userId);
                        if (!member) {
                            return { user, success: false, reason: 'Member not found' };
                        }
                        await member.timeout(null, 'Unmuted via button');
                        if (typeof client.markLatestInfractionMuteAsAppealed === 'function') {
                            client.markLatestInfractionMuteAsAppealed(interaction.guild.id, userId, Date.now());
                        }
                    } else {
                        await interaction.guild.members.unban(userId);
                    }

                    if (client.addModLog) {
                        let robloxId = null;
                        try {
                            if (client.getLinkedRobloxId) robloxId = await client.getLinkedRobloxId(interaction.guild.id, userId);
                        } catch (err) {
                            console.error('Failed to lookup robloxId for modlog:', err);
                        }
                        client.addModLog(interaction.guild.id, {
                            action: isUnmute ? 'Unmute' : 'Unban',
                            userId: userId,
                            userTag: user?.tag || 'Unknown',
                            robloxId,
                            moderatorId: interaction.user.id,
                            moderatorTag: interaction.user.tag,
                            timestamp: new Date().toISOString()
                        });
                    }
                    return { user, success: true };
                } catch (error) {
                    console.error(error);
                    return { user, success: false, reason: error.message };
                }
            }));

            client.deletePendingModerationAction(actionKey);
            const successCount = results.filter(r => r.success).length;
            const failCount = results.length - successCount;
            if (successCount > 0 && client.sendActionStatusCard) {
                const statusText = isUnmute
                    ? (successCount === 1 ? 'A user was unmuted.' : `${successCount} users were unmuted.`)
                    : (successCount === 1 ? 'A user was unbanned.' : `${successCount} users were unbanned.`);
                await client.sendActionStatusCard(interaction.channel || interaction.channelId, statusText);
            }
            const names = results.map(r => `${r.success ? `<@${r.user.id}>` : `${r.user?.tag ?? r.userId}`}`).join(', ');
            return interaction.reply({ content: `Selected ${isUnmute ? 'unmute' : 'unban'} complete: ${successCount} succeeded, ${failCount} failed. ${names}`, ephemeral: true });
        }

        if (interaction.customId.startsWith('banevaders_action:')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }

            const actionKey = interaction.customId.split(':')[1];
            const actionData = client.getPendingModerationAction(actionKey);
            if (!actionData) {
                return interaction.reply({ content: 'This action is no longer available.', ephemeral: true });
            }
            if (interaction.user.id !== actionData.moderatorId) {
                return interaction.reply({ content: 'Only the moderator who ran the command can use this selection.', ephemeral: true });
            }

            const selectedAction = interaction.values[0];
            if (!['ban', 'kick'].includes(selectedAction)) {
                return interaction.reply({ content: 'Invalid action selected.', ephemeral: true });
            }

            const results = await Promise.all(actionData.users.map(async (user) => {
                try {
                    if (selectedAction === 'ban') {
                        await interaction.guild.members.ban(user.id, { reason: 'Ban evader detected by /banevaders' });
                    } else {
                        const member = await interaction.guild.members.fetch(user.id);
                        if (!member) {
                            return { user, success: false, reason: 'Member not found' };
                        }
                        await member.kick('Kick evader detected by /banevaders');
                    }

                    if (client.addModLog) {
                        let robloxId = null;
                        try {
                            if (client.getLinkedRobloxId) robloxId = await client.getLinkedRobloxId(interaction.guild.id, user.id);
                        } catch (err) {
                            console.error('Failed to lookup robloxId for modlog:', err);
                        }
                        client.addModLog(interaction.guild.id, {
                            action: selectedAction === 'ban' ? 'Ban' : 'Kick',
                            userId: user.id,
                            userTag: user.tag,
                            robloxId,
                            moderatorId: interaction.user.id,
                            moderatorTag: interaction.user.tag,
                            timestamp: new Date().toISOString()
                        });
                    }

                    return { user, success: true };
                } catch (error) {
                    console.error(error);
                    return { user, success: false, reason: error.message };
                }
            }));

            client.deletePendingModerationAction(actionKey);
            const successCount = results.filter(r => r.success).length;
            const failCount = results.length - successCount;
            const names = results.map(r => `${r.success ? `<@${r.user.id}>` : `${r.user.tag}`}`).join(', ');

            return interaction.reply({ content: `${selectedAction === 'ban' ? 'Ban' : 'Kick'} complete: ${successCount} succeeded, ${failCount} failed. ${names}`, ephemeral: true });
        }

        if (interaction.customId === 'modlogs_remove_select') {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }

            const selectedCase = interaction.values[0];
            const removedLog = client.removeModLogCase(interaction.guild.id, selectedCase);
            if (!removedLog) {
                return interaction.reply({ content: 'Selected case not found.', ephemeral: true });
            }

            return interaction.reply({ content: `Removed Case ${removedLog.caseNumber ?? removedLog.caseId}.`, ephemeral: true });
        }
    }

    if (interaction.isRoleSelectMenu()) {
        if (interaction.customId.startsWith('manage_')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const manageCommand = client.slashCommands.get('manage');
            if (manageCommand && typeof manageCommand.handleRoleSelect === 'function') {
                const handled = await manageCommand.handleRoleSelect({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId === 'publicperms_role_select') {
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            if (!interaction.guild) {
                return interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            }

            const draftKey = `${interaction.guild.id}:${interaction.user.id}`;
            client.publicPermDrafts = client.publicPermDrafts || new Map();
            const draft = client.publicPermDrafts.get(draftKey) || {};
            draft.selectedRoleIds = [...new Set(interaction.values.map(String))];
            client.publicPermDrafts.set(draftKey, draft);

            return interaction.update({
                content: `Selected ${draft.selectedRoleIds.length} public role(s). Click Save to apply.`,
                components: interaction.message.components
            });
        }
    }

    if (interaction.isUserSelectMenu()) {
        if (interaction.customId.startsWith('manage_')) {
            if (!interaction.guild) {
                return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
            }
            if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
                return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
            }

            const manageCommand = client.slashCommands.get('manage');
            if (manageCommand && typeof manageCommand.handleUserSelect === 'function') {
                const handled = await manageCommand.handleUserSelect({ client, interaction });
                if (handled) return;
            }
        }

        if (interaction.customId !== 'ar_allowed_users' && interaction.customId !== 'ar_ignored_users') return;

        if (!interaction.guild) {
            return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
        }
        if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
            return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
        }

        const draftKey = client.getAutoresponderDraftKey(interaction.guildId, interaction.user.id);
        const draft = client.autoresponderDrafts.get(draftKey);
        if (!draft) {
            return interaction.reply({ content: 'No active autoresponder draft was found. Run /autoresponder again.', ephemeral: true });
        }

        if (interaction.customId === 'ar_allowed_users') {
            draft.allowedUserIds = [...new Set(interaction.values.map(String))];
            draft.ignoredUserIds = draft.ignoredUserIds.filter(id => !draft.allowedUserIds.includes(id));
        } else {
            draft.ignoredUserIds = [...new Set(interaction.values.map(String))];
            draft.allowedUserIds = draft.allowedUserIds.filter(id => !draft.ignoredUserIds.includes(id));
        }
        client.autoresponderDrafts.set(draftKey, draft);

        return interaction.update({
            content: 'Updated user filters. Return to the main autoresponder setup message and press Save when finished.',
            ...client.buildAutoresponderUserConfigPayload(draft)
        });
    }

    if (!interaction.isRoleSelectMenu()) return;

    if (interaction.customId === 'ar_allowed_roles' || interaction.customId === 'ar_ignored_roles') {
        if (!interaction.guild) {
            return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
        }
        if (!HARD_CODED_ADMINS.includes(interaction.user.id)) {
            return interaction.reply({ content: 'Only the bot admins can use this action.', ephemeral: true });
        }

        const draftKey = client.getAutoresponderDraftKey(interaction.guildId, interaction.user.id);
        const draft = client.autoresponderDrafts.get(draftKey);
        if (!draft) {
            return interaction.reply({ content: 'No active autoresponder draft was found. Run /autoresponder again.', ephemeral: true });
        }

        if (interaction.customId === 'ar_allowed_roles') {
            draft.allowedRoleIds = [...new Set(interaction.values.map(String))];
            draft.ignoredRoleIds = draft.ignoredRoleIds.filter(id => !draft.allowedRoleIds.includes(id));
        } else {
            draft.ignoredRoleIds = [...new Set(interaction.values.map(String))];
            draft.allowedRoleIds = draft.allowedRoleIds.filter(id => !draft.ignoredRoleIds.includes(id));
        }
        client.autoresponderDrafts.set(draftKey, draft);

        return interaction.update({
            content: 'Updated role filters.',
            ...client.buildAutoresponderConfigPayload(draft)
        });
    }

    if (interaction.customId !== 'perms-role-select') return;

    if (!interaction.memberPermissions || !interaction.memberPermissions.has(PermissionsBitField.Flags.ManageGuild)) {
        return interaction.reply({ content: 'Only users with Manage Server can configure permitted roles.', ephemeral: true });
    }

    const hadExistingPermConfig = client.allowedRoles.has(interaction.guildId);
    const previousRoleSet = hadExistingPermConfig ? client.allowedRoles.get(interaction.guildId) : null;
    const previousRoleIds = previousRoleSet ? Array.from(previousRoleSet) : [];

    const selectedRoleIds = interaction.values;
    client.allowedRoles.set(interaction.guildId, new Set(selectedRoleIds));
    client.savePermissions();

    const selectedRoleNames = selectedRoleIds
        .map(id => interaction.guild.roles.cache.get(id)?.name || `Unknown Role (${id})`);

    const roleList = selectedRoleIds.length
        ? selectedRoleIds.map(id => `<@&${id}>`).join(', ')
        : 'none (command access will be restricted to server admins only)';

    await interaction.reply({ content: `Allowed roles updated: ${roleList}`, ephemeral: true });
    await client.logPermsAudit(interaction, selectedRoleNames, { hadExistingPermConfig, previousRoleIds });
    } catch (err) {
        if (client.isIgnorableInteractionError(err)) {
            const label = interaction.commandName || interaction.customId || interaction.type;
            console.warn(`[Interaction] Ignoring already-acknowledged/expired interaction: ${label}`);
            return;
        }
        console.error('[Interaction] Unhandled interaction error:', err);
    }
});

// Boost message types (plain boost + tier 1/2/3 upgrades)
const BOOST_MESSAGE_TYPES = new Set([8, 9, 10, 11]);

// Primary: detect boost via role change, then find and react to the system message
client.on('guildMemberUpdate', async (oldMember, newMember) => {
    if (oldMember.premiumSince || !newMember.premiumSince) return;

    const boostChannelId = client.boostChannels.get(newMember.guild.id);
    if (!boostChannelId) return;

    // Wait for Discord to post the system message
    await new Promise(resolve => setTimeout(resolve, 3000));

    try {
        const channel = newMember.guild.channels.cache.get(boostChannelId)
            || await newMember.guild.channels.fetch(boostChannelId);
        if (!channel || !channel.isTextBased()) return;

        const messages = await channel.messages.fetch({ limit: 5 });
        const cutoff = Date.now() - 20000;
        const boostMsg = messages.find(m =>
            BOOST_MESSAGE_TYPES.has(m.type) && m.createdTimestamp > cutoff
        );

        if (boostMsg && !boostMsg.reactions.cache.has('❤️')) {
            await boostMsg.react('❤️');
        }
    } catch (err) {
        console.error('Failed to react to boost message:', err);
    }
});

// Fallback: also catch boost system messages directly via messageCreate
client.on('messageCreate', async (message) => {
    if (!message?.id || client.processedMessageIds.has(message.id)) return;
    client.processedMessageIds.add(message.id);
    if (client.processedMessageIds.size > 10000) {
        const oldestMessageId = client.processedMessageIds.values().next().value;
        client.processedMessageIds.delete(oldestMessageId);
    }

    if (BOOST_MESSAGE_TYPES.has(message.type) && message.guild) {
        const boostChannelId = client.boostChannels.get(message.guild.id);
        if (boostChannelId && message.channel.id === boostChannelId) {
            try {
                if (!message.reactions.cache.has('❤️')) await message.react('❤️');
            } catch (err) {
                console.error('Failed to react to boost message (messageCreate):', err);
            }
        }
    }

    if (message.guild && !message.author?.bot) {
        await require('./commands/setfanartchannel').handleMessage({ client, message });
        const contentReactChannelId = client.contentReactChannels.get(message.guild.id);
        if (contentReactChannelId && message.channel.id === contentReactChannelId) {
            const linkMatch = /https?:\/\/[^\s<>]*(?:youtube|tiktok|youtu\.be)[^\s<>]*/i.test(message.content || '');
            if (linkMatch && !message.reactions.cache.has('🔥')) {
                try {
                    await message.react('🔥');
                } catch (err) {
                    console.error('Failed to react with fire emoji to content link:', err);
                }
            }
            if (linkMatch) {
                try {
                    await message.reply({
                        content: '<@&1561089094707318845>',
                        allowedMentions: {
                            parse: [],
                            roles: ['1561089094707318845'],
                            repliedUser: false
                        }
                    });
                } catch (err) {
                    console.error('Failed to send content creator role ping:', err);
                }
            }
        }
    }

    if (message.author?.bot) return;

    if (message.guild) {
        const afkState = client.getAfkState(message.guild.id, message.author.id);
        if (afkState) {
            const now = Date.now();
            if (now >= Number(afkState.returnEnabledAt || 0)) {
                const removedAfk = client.clearAfkState(message.guild.id, message.author.id);
                if (removedAfk) {
                    const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
                    if (member?.manageable) {
                        const nickname = removedAfk.originalNickname === null ? null : removedAfk.originalNickname;
                        await member.setNickname(nickname, 'AFK removed after user activity').catch(() => null);
                    }

                    await message.author.send(`Welcome back in ${message.guild.name}, I removed your AFK`).catch(() => null);

                    const notified = new Set();
                    for (const subscriber of removedAfk.notifyUsers || []) {
                        const notifyKey = `${subscriber.userId}:${subscriber.channelId}`;
                        if (notified.has(notifyKey)) continue;
                        notified.add(notifyKey);

                        const subscriberUser = client.users.cache.get(subscriber.userId)
                            || await client.users.fetch(subscriber.userId).catch(() => null);
                        if (!subscriberUser) continue;

                        await subscriberUser.send(`${message.member?.displayName || message.author.username} is back online from AFK.`).catch(() => null);
                    }
                }
            }
        }

        const mentionedAfkMembers = [];
        for (const user of message.mentions.users.values()) {
            if (user.id === message.author.id) continue;
            const state = client.getAfkState(message.guild.id, user.id);
            if (!state) continue;
            mentionedAfkMembers.push({ user, state });
        }

        if (mentionedAfkMembers.length) {
            const firstMention = mentionedAfkMembers[0];
            const mentionedMember = message.guild.members.cache.get(firstMention.user.id)
                || await message.guild.members.fetch(firstMention.user.id).catch(() => null);
            const displayName = stripAfkPrefix(mentionedMember?.displayName || firstMention.user.globalName || firstMention.user.username || 'User');
            const notifyEnabled = client.getAfkNotifyEnabled(message.guild.id, firstMention.user.id);

            let components = [];
            if (notifyEnabled) {
                const buttonLabel = `Tell me when ${displayName} is back`;
                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`afk_notify_me:${message.guild.id}:${firstMention.user.id}`)
                        .setLabel(buttonLabel.length <= 80 ? buttonLabel : `Tell me when ${displayName.slice(0, 59)}... is back`)
                        .setStyle(ButtonStyle.Secondary)
                );
                components = [row];
            }

            await message.channel.send({
                content: `${displayName} is AFK: **${firstMention.state.message.replace(/\*/g, '\\*')}** - ${formatAfkElapsed(firstMention.state.setAt)}`,
                components,
                allowedMentions: { parse: [], users: [], roles: [], repliedUser: false }
            }).catch(() => null);
        }
    }

    if (message.guild && message.member && message.content) {
        const guildAutomodRules = client.getAutomodRules(message.guild.id);
        if (guildAutomodRules.length) {
            const contentLower = message.content.toLowerCase();
            const now = Date.now();

            for (const rule of guildAutomodRules) {
                if (!rule.enabled) continue;

                if (rule.ignoreAdmins && message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
                    continue;
                }

                const allowedChannels = Array.isArray(rule.allowedChannelIds) ? rule.allowedChannelIds : [];
                const ignoredChannels = Array.isArray(rule.ignoredChannelIds) ? rule.ignoredChannelIds : [];
                const allowedRoles = Array.isArray(rule.allowedRoleIds) ? rule.allowedRoleIds : [];
                const ignoredRoles = Array.isArray(rule.ignoredRoleIds) ? rule.ignoredRoleIds : [];
                const allowedUsers = Array.isArray(rule.allowedUserIds) ? rule.allowedUserIds : [];
                const ignoredUsers = Array.isArray(rule.ignoredUserIds) ? rule.ignoredUserIds : [];
                const hasAllowedIdentityFilters = allowedRoles.length > 0 || allowedUsers.length > 0;
                const matchesAllowedRole = allowedRoles.length > 0 && message.member.roles.cache.some(role => allowedRoles.includes(role.id));
                const matchesAllowedUser = allowedUsers.includes(message.author.id);

                if (allowedChannels.length && !allowedChannels.includes(message.channel.id)) continue;
                if (ignoredChannels.includes(message.channel.id)) continue;
                if (ignoredRoles.length && message.member.roles.cache.some(role => ignoredRoles.includes(role.id))) continue;
                if (ignoredUsers.includes(message.author.id)) continue;
                if (hasAllowedIdentityFilters && !matchesAllowedRole && !matchesAllowedUser) continue;

                const type = String(rule.type || (rule.trigger ? 'keyword' : 'anti_links')).trim().toLowerCase();
                if (type === 'forum_automod') continue;
                const normalizedActions = [...new Set((Array.isArray(rule.actions) ? rule.actions : [rule.action || 'delete'])
                    .map(v => String(v || '').trim().toLowerCase())
                    .filter(v => ['delete', 'delete_warn', 'timeout', 'kick', 'ban'].includes(v)))];
                const actions = normalizedActions.length ? normalizedActions : ['delete'];
                const custom = rule.custom && typeof rule.custom === 'object' ? rule.custom : {};
                let matched = false;
                let matchDetails = null;

                if (type === 'mentions_cooldown') {
                    const mentionCount = (message.mentions.users?.size || 0) + (message.mentions.roles?.size || 0);
                    if (mentionCount > 0) {
                        const maxMentions = Math.max(1, Number(custom.maxMentions) || 6);
                        const windowMs = Math.max(1000, (Number(custom.windowSeconds) || 30) * 1000);
                        const bucketKey = `${message.guild.id}:${message.author.id}:${rule.id}`;
                        const bucket = client.automodMentionBuckets.get(bucketKey) || [];
                        const filtered = bucket.filter(item => now - item.ts <= windowMs);
                        filtered.push({ ts: now, count: mentionCount });
                        client.automodMentionBuckets.set(bucketKey, filtered);
                        const totalMentions = filtered.reduce((sum, item) => sum + item.count, 0);
                        matched = totalMentions >= maxMentions;
                        matchDetails = `${totalMentions} mentions in ${Math.round(windowMs / 1000)}s`;
                    }
                } else if (type === 'fast_message_spam') {
                    const maxMessages = Math.max(2, Number(custom.maxMessages) || 8);
                    const windowMs = Math.max(1000, (Number(custom.windowSeconds) || 5) * 1000);
                    const bucketKey = `${message.guild.id}:${message.author.id}:${rule.id}`;
                    const bucket = client.automodMessageBuckets.get(bucketKey) || [];
                    const filtered = bucket.filter(ts => now - ts <= windowMs);
                    filtered.push(now);
                    client.automodMessageBuckets.set(bucketKey, filtered);
                    matched = filtered.length >= maxMessages;
                    matchDetails = `${filtered.length} messages in ${Math.round(windowMs / 1000)}s`;
                } else if (type === 'anti_newline') {
                    const maxNewlines = Math.max(1, Number(custom.maxNewlines) || 7);
                    const runs = message.content.match(/\n+/g) || [];
                    const highestRun = runs.length ? Math.max(...runs.map(run => run.length)) : 0;
                    matched = highestRun >= maxNewlines;
                    matchDetails = `newline run: ${highestRun}`;
                } else if (type === 'character_count') {
                    const maxCharacters = Math.max(25, Number(custom.maxCharacters) || 350);
                    matched = message.content.length >= maxCharacters;
                    matchDetails = `characters: ${message.content.length}`;
                } else if (type === 'emoji_spam') {
                    const maxEmojis = Math.max(1, Number(custom.maxEmojis) || 6);
                    const customEmojiCount = (message.content.match(/<a?:\w+:\d+>/g) || []).length;
                    const unicodeEmojiCount = (message.content.match(/\p{Extended_Pictographic}/gu) || []).length;
                    const emojiCount = customEmojiCount + unicodeEmojiCount;
                    matched = emojiCount >= maxEmojis;
                    matchDetails = `emoji count: ${emojiCount}`;
                } else if (type === 'word_blacklist') {
                    const wildcardWords = Array.isArray(custom.bannedWordsWildcard) ? custom.bannedWordsWildcard.map(v => String(v).toLowerCase()) : [];
                    const exactWords = Array.isArray(custom.bannedWordsExact) ? custom.bannedWordsExact.map(v => String(v).toLowerCase()) : [];
                    const normalizedTokens = contentLower.split(/[^a-z0-9_]+/g).filter(Boolean);
                    const hasWildcard = wildcardWords.some(word => word && contentLower.includes(word));
                    const hasExact = exactWords.some(word => word && normalizedTokens.includes(word));
                    matched = hasWildcard || hasExact;
                    matchDetails = hasExact ? 'exact banned word' : (hasWildcard ? 'wildcard banned phrase' : null);
                } else if (type === 'anti_links') {
                    const links = message.content.match(/((?:https?:\/\/|www\.)[^\s<]+)/gi) || [];
                    if (links.length) {
                        const deleteAllLinks = custom.deleteAllLinks !== false;
                        const allowlist = Array.isArray(custom.allowedLinks) ? custom.allowedLinks.map(v => String(v).toLowerCase()) : [];
                        const disallowed = links.filter((link) => {
                            const lower = link.toLowerCase();
                            if (deleteAllLinks) return !allowlist.some(prefix => prefix && lower.includes(prefix));
                            return !allowlist.some(prefix => prefix && lower.includes(prefix));
                        });
                        matched = deleteAllLinks ? disallowed.length > 0 : disallowed.length > 0;
                        matchDetails = `links found: ${links.length}`;
                    }
                } else if (type === 'invite_links') {
                    const inviteMatches = [...message.content.matchAll(/(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]+)/gi)];
                    if (inviteMatches.length) {
                        const allowedInvites = Array.isArray(custom.allowedInvites)
                            ? custom.allowedInvites.map(v => String(v).toLowerCase())
                            : [];
                        const blocked = inviteMatches.filter((match) => {
                            const code = String(match[1] || '').toLowerCase();
                            const full = String(match[0] || '').toLowerCase();
                            return !allowedInvites.some(value => value && (code === value || full.includes(value)));
                        });
                        matched = blocked.length > 0;
                        matchDetails = `invite links: ${inviteMatches.length}`;
                    }
                } else if (type === 'masked_links') {
                    const masked = [...message.content.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi)];
                    matched = masked.some(match => {
                        const text = String(match[1] || '').toLowerCase();
                        const url = String(match[2] || '').toLowerCase();
                        return !text.includes(url.replace(/^https?:\/\//, ''));
                    });
                    matchDetails = matched ? 'masked markdown link' : null;
                } else if (type === 'zalgo_text') {
                    const zalgoMarks = message.content.match(/[\u0300-\u036f\u0483-\u0489\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06E8\u06EA-\u06ED]/g) || [];
                    matched = zalgoMarks.length >= 6;
                    matchDetails = `zalgo marks: ${zalgoMarks.length}`;
                } else {
                    const trigger = String(rule.trigger || '').trim().toLowerCase();
                    if (!trigger) continue;
                    matched = rule.matchType === 'exact'
                        ? contentLower === trigger
                        : contentLower.includes(trigger);
                    matchDetails = `keyword: ${trigger}`;
                }

                if (!matched) continue;

                const reason = `AutoMod ${rule.name || rule.type || 'rule'} matched (${matchDetails || 'rule trigger'})`;
                const logChannelId = String(rule.logChannelId || '').trim();
                const customResponse = String(rule.customResponse || '').trim();
                const executedActions = [];
                let messageDeleted = false;
                const ensureDeleted = async () => {
                    if (messageDeleted) return;
                    if (message.deletable) {
                        await message.delete().catch(err => console.error('AutoMod failed to delete message:', err));
                        messageDeleted = true;
                    }
                };

                for (const action of actions) {
                    if (action === 'delete') {
                        await ensureDeleted();
                        executedActions.push('Delete');
                        continue;
                    }

                    if (action === 'delete_warn') {
                        await ensureDeleted();
                        const warning = await message.channel.send({
                            content: customResponse || `<@${message.author.id}>, your message was removed by AutoMod.`,
                            allowedMentions: { parse: [], users: [message.author.id], roles: [], repliedUser: false }
                        }).catch(() => null);
                        executedActions.push('Warn + Delete');

                        if (warning) {
                            setTimeout(() => {
                                warning.delete().catch(() => {});
                            }, 10_000);
                        }
                        continue;
                    }

                    if (action === 'timeout') {
                        const timeoutMs = parseDurationMs(String(rule.timeoutDuration || '').trim()) || parseDurationMs('10m');
                        if (timeoutMs && message.member.moderatable && !message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
                            await message.member.timeout(timeoutMs, reason)
                                .catch(err => console.error('AutoMod failed to timeout member:', err));

                            if (typeof client.addModLog === 'function') {
                                client.addModLog(message.guild.id, {
                                    action: 'Mute',
                                    userId: message.author.id,
                                    userTag: message.author.tag,
                                    moderatorId: client.user?.id || '0',
                                    moderatorTag: `${client.user?.tag || 'AutoMod'}`,
                                    reason,
                                    duration: String(rule.timeoutDuration || '10m'),
                                    timestamp: new Date().toISOString(),
                                    infractionRule: 'automod',
                                    infractionRuleLabel: 'AutoMod'
                                });
                            }
                        }
                        executedActions.push(`Timeout (${String(rule.timeoutDuration || '10m')})`);
                        continue;
                    }

                    if (action === 'kick') {
                        if (message.member.kickable && !message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
                            await message.member.kick(reason).catch(err => console.error('AutoMod failed to kick member:', err));
                            if (typeof client.addModLog === 'function') {
                                client.addModLog(message.guild.id, {
                                    action: 'Kick',
                                    userId: message.author.id,
                                    userTag: message.author.tag,
                                    moderatorId: client.user?.id || '0',
                                    moderatorTag: `${client.user?.tag || 'AutoMod'}`,
                                    reason,
                                    timestamp: new Date().toISOString(),
                                    infractionRule: 'automod',
                                    infractionRuleLabel: 'AutoMod'
                                });
                            }
                        }
                        executedActions.push('Kick');
                        continue;
                    }

                    if (action === 'ban') {
                        if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
                            await message.guild.members.ban(message.author.id, { reason }).catch(err => console.error('AutoMod failed to ban member:', err));
                            if (typeof client.addModLog === 'function') {
                                client.addModLog(message.guild.id, {
                                    action: 'Ban',
                                    userId: message.author.id,
                                    userTag: message.author.tag,
                                    moderatorId: client.user?.id || '0',
                                    moderatorTag: `${client.user?.tag || 'AutoMod'}`,
                                    reason,
                                    timestamp: new Date().toISOString(),
                                    infractionRule: 'automod',
                                    infractionRuleLabel: 'AutoMod'
                                });
                            }
                        }
                        executedActions.push('Ban');
                    }
                }

                if (logChannelId) {
                    const logChannel = message.guild.channels.cache.get(logChannelId)
                        || await message.guild.channels.fetch(logChannelId).catch(() => null);
                    if (logChannel && logChannel.isTextBased()) {
                        const rawPreview = String(message.content || '').trim();
                        const normalizedPreview = rawPreview
                            .replace(/\s+/g, ' ')
                            .trim();
                        const previewShort = normalizedPreview.length > 180
                            ? `${normalizedPreview.slice(0, 177)}...`
                            : (normalizedPreview || '(no text content)');
                        const avatarUrl = message.author.displayAvatarURL({ extension: 'png', size: 256 });
                        const prettyReasonByType = {
                            mentions_cooldown: 'Too many mentions',
                            fast_message_spam: 'Message spam',
                            anti_newline: 'Too many new lines',
                            character_count: 'Message too long',
                            emoji_spam: 'Too many emojis',
                            blacklisted_emojis: 'Blacklisted Reactions',
                            word_blacklist: 'Banned Word',
                            anti_links: 'Links detected',
                            invite_links: 'Invite links detected',
                            masked_links: 'Masked links',
                            zalgo_text: 'Zalgo text',
                            keyword: 'Keyword matched'
                        };
                        const reasonLabel = prettyReasonByType[String(rule.type || '').trim().toLowerCase()]
                            || String(rule.name || rule.type || 'AutoMod').slice(0, 200);
                        let detailText = String(matchDetails || '').trim();
                        if (!detailText) {
                            detailText = executedActions.length
                                ? executedActions.join(', ')
                                : String(actions.join(', '));
                        }
                        if (String(rule.type || '').trim().toLowerCase() === 'word_blacklist') {
                            detailText = previewShort;
                        }
                        const automodEmbed = new EmbedBuilder()
                            .setColor(0xED4245)
                            .setAuthor({ name: message.author.tag, iconURL: avatarUrl })
                            .setDescription(`Message sent by <@${message.author.id}> deleted in <#${message.channel.id}>\n${previewShort}`)
                            .addFields(
                                { name: 'Reason', value: String(reasonLabel).slice(0, 1024), inline: true },
                                { name: 'Detailed Reason', value: String(detailText).slice(0, 1024), inline: true }
                            )
                            .setFooter({ text: `ID: ${message.author.id}` })
                            .setTimestamp();

                        await logChannel.send({
                            embeds: [automodEmbed],
                            allowedMentions: { parse: [], users: [], roles: [], repliedUser: false }
                        }).catch(() => {});
                    }
                }

                break;
            }
        }

        const guildAutoresponders = client.getAutoresponders(message.guild.id);
        if (guildAutoresponders.length) {
            const contentLower = message.content.toLowerCase();

            for (const responder of guildAutoresponders) {
                if (!responder.enabled) continue;

                const trigger = String(responder.trigger || '').trim().toLowerCase();
                if (!trigger) continue;

                const allowedChannels = Array.isArray(responder.allowedChannelIds) ? responder.allowedChannelIds : [];
                const ignoredChannels = Array.isArray(responder.ignoredChannelIds) ? responder.ignoredChannelIds : [];
                const allowedRoles = Array.isArray(responder.allowedRoleIds) ? responder.allowedRoleIds : [];
                const ignoredRoles = Array.isArray(responder.ignoredRoleIds) ? responder.ignoredRoleIds : [];
                const allowedUsers = Array.isArray(responder.allowedUserIds) ? responder.allowedUserIds : [];
                const ignoredUsers = Array.isArray(responder.ignoredUserIds) ? responder.ignoredUserIds : [];
                const hasAllowedIdentityFilters = allowedRoles.length > 0 || allowedUsers.length > 0;
                const matchesAllowedRole = allowedRoles.length > 0 && message.member.roles.cache.some(role => allowedRoles.includes(role.id));
                const matchesAllowedUser = allowedUsers.includes(message.author.id);

                if (allowedChannels.length && !allowedChannels.includes(message.channel.id)) continue;
                if (ignoredChannels.includes(message.channel.id)) continue;
                if (ignoredRoles.length && message.member.roles.cache.some(role => ignoredRoles.includes(role.id))) continue;
                if (ignoredUsers.includes(message.author.id)) continue;
                if (hasAllowedIdentityFilters && !matchesAllowedRole && !matchesAllowedUser) continue;

                const isMatch = responder.matchType === 'exact'
                    ? contentLower === trigger
                    : contentLower.includes(trigger);
                if (!isMatch) continue;

                const cooldownKey = `${message.guild.id}:${message.channel.id}:${responder.id}`;
                const lastSentAt = client.autoresponderCooldowns.get(cooldownKey) || 0;
                if (Date.now() - lastSentAt < 5000) continue;

                client.autoresponderCooldowns.set(cooldownKey, Date.now());
                const expiry = client.parseAutoresponderExpiry(responder.response);
                const includeAppeals = /<appeals>/i.test(expiry.output);
                const responseText = includeAppeals
                    ? expiry.output.replace(/<appeals>/gi, '').trim()
                    : expiry.output;
                const rendered = client.applyAutoresponderVariables(responseText, message);
                const components = includeAppeals
                    ? [new ActionRowBuilder().addComponents(
                        new ButtonBuilder()
                            .setLabel('Appeals')
                            .setStyle(ButtonStyle.Link)
                            .setURL(`https://discord.com/channels/${message.guild.id}/${APPEALS_PARENT_CHANNEL_ID}`)
                    )]
                    : [];
                if (!rendered.output.trim() && !components.length) continue;
                const sentMessage = await message.channel.send({
                    content: rendered.output || undefined,
                    components,
                    allowedMentions: {
                        parse: [],
                        users: [message.author.id],
                        roles: rendered.mentionedRoleIds,
                        repliedUser: false
                    }
                }).catch(err => console.error('Failed to send autoresponder message:', err));
                if (sentMessage && expiry.deleteAfterMs !== null) {
                    const timer = setTimeout(() => {
                        sentMessage.delete().catch(err => {
                            if (Number(err?.code) !== 10008) {
                                console.error('Failed to delete autoresponder message:', err);
                            }
                        });
                    }, expiry.deleteAfterMs);
                    if (typeof timer.unref === 'function') timer.unref();
                }
                break;
            }
        }
    }

    if (!message.content || !message.content.startsWith(prefix)) return;
    if (!message.guild) return;

    const args = message.content.slice(prefix.length).trim().split(/\s+/);
    const commandName = args.shift().toLowerCase();
    const command = client.commands.get(commandName)
        || (commandName === 'av' ? client.commands.get('avatar') : null);
    if (!command) return;
    const accessCommandName = command.name || commandName;

    const moderationPrefixCommands = new Set(['mute', 'ban', 'unmute', 'unban', 'purge']);
    const shouldHideModerationCommand = client.getHideCommandState(message.guild.id, message.author.id)
        && moderationPrefixCommands.has(commandName);

    const commandLevel = typeof client.getCommandAccessLevel === 'function'
        ? client.getCommandAccessLevel(accessCommandName)
        : (command.public ? 'public' : 'moderator');

    if (commandLevel === 'admin' && !HARD_CODED_ADMINS.includes(message.author.id)) {
        await client.sendPrefixCommandResponse(message.channel, 'Only the bot admins can use this command.');
        return;
    }

    if (commandLevel === 'public') {
        if (!client.isPublicMemberAllowed(message.member)) {
            return;
        }
    } else if (commandLevel === 'moderator' && command.name !== 'fetch') {
        if (!client.isMemberAllowed(message.member)) {
            return;
        }
    }

    try {
        await command.execute({ client, message, args });
    } catch (err) {
        console.error(err);
        await client.sendPrefixCommandResponse(message.channel, 'There was an error executing that command.');
    }

    if (shouldHideModerationCommand && message.deletable) {
        await message.delete().catch(() => null);
    }
});

client.on('messageReactionAdd', async (reaction, user) => {
    try {
        if (reaction.partial) {
            await reaction.fetch().catch(() => null);
        }

        if (user?.partial) {
            await user.fetch().catch(() => null);
        }

        if (!reaction?.message?.guild || !user || user.bot) return;

        const guild = reaction.message.guild;
        const channel = reaction.message.channel;
        if (!channel) return;

        const guildAutomodRules = client.getAutomodRules(guild.id);
        if (!guildAutomodRules.length) return;

        const blacklistedEmojiRules = guildAutomodRules.filter(rule => String(rule?.type || '').trim().toLowerCase() === 'blacklisted_emojis' && rule.enabled !== false);
        const reactionRules = guildAutomodRules.filter(rule => String(rule?.type || '').trim().toLowerCase() === 'reaction_cooldown' && rule.enabled !== false);
        if (!blacklistedEmojiRules.length && !reactionRules.length) return;

        let member = guild.members.cache.get(user.id) || null;
        if (!member) {
            member = await guild.members.fetch(user.id).catch(() => null);
        }
        if (!member) return;

        const now = Date.now();
        const reactionEmojiKey = getReactionEmojiKey(reaction.emoji);

        if (blacklistedEmojiRules.length) {
            let blacklistedMatch = false;
            let matchedRuleForLogging = null;

            for (const rule of blacklistedEmojiRules) {
                const allowedChannels = Array.isArray(rule.allowedChannelIds) ? rule.allowedChannelIds : [];
                const ignoredChannels = Array.isArray(rule.ignoredChannelIds) ? rule.ignoredChannelIds : [];
                const allowedRoles = Array.isArray(rule.allowedRoleIds) ? rule.allowedRoleIds : [];
                const ignoredRoles = Array.isArray(rule.ignoredRoleIds) ? rule.ignoredRoleIds : [];
                const allowedUsers = Array.isArray(rule.allowedUserIds) ? rule.allowedUserIds : [];
                const ignoredUsers = Array.isArray(rule.ignoredUserIds) ? rule.ignoredUserIds : [];
                const hasAllowedIdentityFilters = allowedRoles.length > 0 || allowedUsers.length > 0;
                const matchesAllowedRole = allowedRoles.length > 0 && member.roles.cache.some(role => allowedRoles.includes(role.id));
                const matchesAllowedUser = allowedUsers.includes(user.id);

                if (allowedChannels.length && !allowedChannels.includes(channel.id)) continue;
                if (ignoredChannels.includes(channel.id)) continue;
                if (ignoredRoles.length && member.roles.cache.some(role => ignoredRoles.includes(role.id))) continue;
                if (ignoredUsers.includes(user.id)) continue;
                if (hasAllowedIdentityFilters && !matchesAllowedRole && !matchesAllowedUser) continue;

                const custom = rule.custom && typeof rule.custom === 'object' ? rule.custom : {};
                const blockedList = Array.isArray(custom.blacklistedEmojis) ? custom.blacklistedEmojis : [];
                const blockedKeys = new Set(blockedList.map(normalizeEmojiKey).filter(Boolean));
                if (!reactionEmojiKey || !blockedKeys.has(reactionEmojiKey)) continue;

                blacklistedMatch = true;
                if (!matchedRuleForLogging) {
                    matchedRuleForLogging = rule;
                }
            }

            if (blacklistedMatch) {
                await reaction.users.remove(user.id).catch(() => null);

                const logChannelId = String(matchedRuleForLogging?.logChannelId || '').trim();
                const customResponse = String(matchedRuleForLogging?.customResponse || '').trim();

                if (customResponse) {
                    await user.send({
                        embeds: [new EmbedBuilder().setColor(0xED4245).setDescription(customResponse)]
                    }).catch(() => null);
                }

                if (logChannelId) {
                    const logChannel = guild.channels.cache.get(logChannelId)
                        || await guild.channels.fetch(logChannelId).catch(() => null);
                    if (logChannel && logChannel.isTextBased()) {
                        const automodEmbed = new EmbedBuilder()
                            .setColor(0xED4245)
                            .setAuthor({ name: user.tag, iconURL: user.displayAvatarURL({ extension: 'png', size: 256 }) })
                            .setDescription(`Reaction removed for <@${user.id}> in <#${channel.id}> due to blacklisted reactions.`)
                            .addFields(
                                { name: 'Reason', value: 'Blacklisted Reactions', inline: true },
                                { name: 'Detailed Reason', value: `Blocked emoji: ${getEmojiDisplayFromKey(reactionEmojiKey)}`, inline: true }
                            )
                            .setFooter({ text: `ID: ${user.id}` })
                            .setTimestamp();

                        await logChannel.send({
                            embeds: [automodEmbed],
                            allowedMentions: { parse: [], users: [], roles: [], repliedUser: false }
                        }).catch(() => null);
                    }
                }

                return;
            }
        }

        // Only process reactions where this user created the emoji reaction on the message
        // (count becomes 1). Clicking an already-existing emoji should be ignored.
        const reactionCount = Number(reaction.count || 0);
        const isNewEmojiReaction = reactionCount === 1;
        if (!isNewEmojiReaction) {
            return;
        }

        for (const rule of reactionRules) {
            if (rule.ignoreAdmins && member.permissions.has(PermissionsBitField.Flags.Administrator)) {
                continue;
            }

            const allowedChannels = Array.isArray(rule.allowedChannelIds) ? rule.allowedChannelIds : [];
            const ignoredChannels = Array.isArray(rule.ignoredChannelIds) ? rule.ignoredChannelIds : [];
            const allowedRoles = Array.isArray(rule.allowedRoleIds) ? rule.allowedRoleIds : [];
            const ignoredRoles = Array.isArray(rule.ignoredRoleIds) ? rule.ignoredRoleIds : [];
            const allowedUsers = Array.isArray(rule.allowedUserIds) ? rule.allowedUserIds : [];
            const ignoredUsers = Array.isArray(rule.ignoredUserIds) ? rule.ignoredUserIds : [];
            const hasAllowedIdentityFilters = allowedRoles.length > 0 || allowedUsers.length > 0;
            const matchesAllowedRole = allowedRoles.length > 0 && member.roles.cache.some(role => allowedRoles.includes(role.id));
            const matchesAllowedUser = allowedUsers.includes(user.id);

            if (allowedChannels.length && !allowedChannels.includes(channel.id)) continue;
            if (ignoredChannels.includes(channel.id)) continue;
            if (ignoredRoles.length && member.roles.cache.some(role => ignoredRoles.includes(role.id))) continue;
            if (ignoredUsers.includes(user.id)) continue;
            if (hasAllowedIdentityFilters && !matchesAllowedRole && !matchesAllowedUser) continue;

            const custom = rule.custom && typeof rule.custom === 'object' ? rule.custom : {};
            const maxDifferentMessages = Math.max(1, Number(custom.maxDifferentMessages ?? custom.maxReactions) || 5);
            const windowMs = Math.max(1000, (Number(custom.windowSeconds) || 10) * 1000);
            const cooldownMs = Math.max(1000, (Number(custom.cooldownSeconds) || 30) * 1000);
            const bucketKey = `${guild.id}:${user.id}:${rule.id}`;
            const cooldownUntil = Number(client.automodReactionCooldowns.get(bucketKey) || 0);
            const logChannelId = String(rule.logChannelId || '').trim();

            const tryRemoveReaction = async () => {
                await reaction.users.remove(user.id).catch(() => null);
            };

            if (cooldownUntil > now) {
                await tryRemoveReaction();
                break;
            }

            const bucket = client.automodReactionBuckets.get(bucketKey) || [];
            const filtered = bucket
                .map(item => {
                    if (item && typeof item === 'object') {
                        return {
                            ts: Number(item.ts) || 0,
                            messageId: item.messageId ? String(item.messageId) : null,
                            channelId: item.channelId ? String(item.channelId) : null,
                            emojiKey: item.emojiKey ? String(item.emojiKey) : null
                        };
                    }
                    return {
                        ts: Number(item) || 0,
                        messageId: null,
                        channelId: null,
                        emojiKey: null
                    };
                })
                .filter(item => now - item.ts <= windowMs);

            const messageId = String(reaction.message.id || '');
            const channelId = String(reaction.message.channelId || reaction.message.channel?.id || '');
            const emojiKey = reaction.emoji?.id
                ? `custom:${reaction.emoji.id}`
                : `unicode:${String(reaction.emoji?.name || '')}`;
            filtered.push({
                ts: now,
                messageId: messageId || null,
                channelId: channelId || null,
                emojiKey: emojiKey || null
            });

            client.automodReactionBuckets.set(bucketKey, filtered);

            const uniqueMessageCount = new Set(filtered.map(item => item.messageId).filter(Boolean)).size;
            if (uniqueMessageCount < maxDifferentMessages) {
                continue;
            }

            const cooldownUntilTs = now + cooldownMs;
            client.automodReactionCooldowns.set(bucketKey, cooldownUntilTs);
            await tryRemoveReaction();

            const trackedReactions = new Map();
            for (const item of filtered) {
                if (!item.messageId || !item.channelId || !item.emojiKey) continue;
                const key = `${item.channelId}:${item.messageId}:${item.emojiKey}`;
                if (!trackedReactions.has(key)) {
                    trackedReactions.set(key, {
                        channelId: item.channelId,
                        messageId: item.messageId,
                        emojiKey: item.emojiKey
                    });
                }
            }

            const removeSpecificUserReaction = async (targetMessage, targetEmojiKey) => {
                if (!targetMessage || !targetEmojiKey) return;

                let entryReaction = null;
                if (targetEmojiKey.startsWith('custom:')) {
                    const emojiId = targetEmojiKey.slice('custom:'.length);
                    entryReaction = [...targetMessage.reactions.cache.values()].find(item => String(item.emoji?.id || '') === emojiId) || null;
                } else if (targetEmojiKey.startsWith('unicode:')) {
                    const emojiName = targetEmojiKey.slice('unicode:'.length);
                    entryReaction = [...targetMessage.reactions.cache.values()].find(item => String(item.emoji?.name || '') === emojiName) || null;
                }

                if (!entryReaction) return;
                await entryReaction.users.remove(user.id).catch(() => null);
            };

            for (const tracked of trackedReactions.values()) {
                try {
                    let targetChannel = guild.channels.cache.get(tracked.channelId) || null;
                    if (!targetChannel) {
                        targetChannel = await guild.channels.fetch(tracked.channelId).catch(() => null);
                    }
                    if (!targetChannel || typeof targetChannel.messages?.fetch !== 'function') continue;
                    const targetMessage = await targetChannel.messages.fetch(tracked.messageId).catch(() => null);
                    await removeSpecificUserReaction(targetMessage, tracked.emojiKey);
                } catch (_) {
                    // Ignore per-message cleanup failures to avoid blocking core enforcement.
                }
            }

            const customResponse = String(rule.customResponse || '').trim();
            if (customResponse) {
                await user.send({
                    embeds: [new EmbedBuilder().setColor(0xED4245).setDescription(customResponse)]
                }).catch(() => null);
            }

            if (logChannelId) {
                const logChannel = guild.channels.cache.get(logChannelId)
                    || await guild.channels.fetch(logChannelId).catch(() => null);
                if (logChannel && logChannel.isTextBased()) {
                    const automodEmbed = new EmbedBuilder()
                        .setColor(0xED4245)
                        .setAuthor({ name: user.tag, iconURL: user.displayAvatarURL({ extension: 'png', size: 256 }) })
                        .setDescription(`Reaction removed for <@${user.id}> in <#${channel.id}> due to reaction cooldown.`)
                        .addFields(
                            { name: 'Reason', value: 'Reaction Cooldown', inline: true },
                            { name: 'Detailed Reason', value: `Added ${uniqueMessageCount} reactions in ${Math.round(windowMs / 1000)}s. ${Math.round(cooldownMs / 1000)} second reaction cooldown.`, inline: true }
                        )
                        .setFooter({ text: `ID: ${user.id}` })
                        .setTimestamp();

                    await logChannel.send({
                        embeds: [automodEmbed],
                        allowedMentions: { parse: [], users: [], roles: [], repliedUser: false }
                    }).catch(() => null);
                }
            }

            break;
        }
    } catch (err) {
        console.error('AutoMod reaction cooldown handler failed:', err);
    }
});

client.login(token).catch((err) => {
    console.error('Discord login failed. Check the active token in config.json and DISCORD_TOKEN env.', err);
    process.exit(1);
});