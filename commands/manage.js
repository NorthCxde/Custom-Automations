const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    ChannelSelectMenuBuilder,
    ChannelType,
    RoleSelectMenuBuilder,
    UserSelectMenuBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const { RULE_CHOICES, parseDurationMs, normalizeInfractionStep } = require('../infractions');
const { FORUM_ID, TBD_FORUM_ID } = require('../lib/forum-automod');

const MANAGE_RULE_SELECT_ID = 'manage_infraction_rule_select';
const MANAGE_PANEL_SELECT_ID = 'manage_panel_select';
const MANAGE_USER_SELECT_ID = 'manage_user_infraction_user_select';
const MANAGE_USER_CASE_SELECT_ID = 'manage_user_infraction_case_select';
const MANAGE_USER_INFRACTIONS_RESET_PROMPT_ID = 'manage_user_infractions_reset_prompt';
const MANAGE_USER_INFRACTIONS_RESET_CONFIRM_ID = 'manage_user_infractions_reset_confirm';
const MANAGE_USER_INFRACTIONS_RESET_CANCEL_ID = 'manage_user_infractions_reset_cancel';
const MANAGE_USER_INFRACTIONS_AUTO_RESET_ID = 'manage_user_infractions_auto_reset';
const MANAGE_USER_INFRACTIONS_AUTO_RESET_MODAL_PREFIX = 'manage_user_infractions_auto_reset_modal:';
const MODAL_INFRACTION_RESET_INTERVAL_INPUT_ID = 'infractions_reset_interval';
const MODAL_INFRACTION_RESET_START_DATE_INPUT_ID = 'infractions_reset_start_date';
const MODAL_INFRACTION_RESET_START_TIME_INPUT_ID = 'infractions_reset_start_time';
const MODAL_INFRACTION_RESET_TIMEZONE_INPUT_ID = 'infractions_reset_timezone';
const MANAGE_EDIT_PREFIX = 'manage_infraction_rule_edit:';
const MANAGE_RESET_PREFIX = 'manage_infraction_rule_reset:';
const MANAGE_REMOVE_PREFIX = 'manage_user_infraction_remove:';
const MANAGE_MODAL_PREFIX = 'manage_infraction_modal:';
const MODAL_STEPS_INPUT_ID = 'steps';

const MANAGE_MODSTATS_USER_SELECT_ID = 'manage_modstats_user_select';
const MANAGE_MODSTATS_ACTION_SELECT_ID = 'manage_modstats_action_select';
const MANAGE_MODSTATS_EDIT_PREFIX = 'manage_modstats_edit:';
const MANAGE_MODSTATS_EDIT_PERIOD_PREFIX = 'manage_modstats_edit_period:';
const MANAGE_MODSTATS_RESET_USER_PREFIX = 'manage_modstats_reset_user:';
const MANAGE_MODSTATS_RESET_ALL_ID = 'manage_modstats_reset_all';
const MANAGE_MODSTATS_MODAL_PREFIX = 'manage_modstats_modal:';
const MODAL_MODSTATS_MUTES_INPUT_ID = 'mutes';
const MODAL_MODSTATS_BANS_INPUT_ID = 'bans';
const MODAL_MODSTATS_KICKS_INPUT_ID = 'kicks';
const MODAL_MODSTATS_WARNS_INPUT_ID = 'warns';

const MANAGE_PANEL_RULES = 'rules';
const MANAGE_PANEL_USER_INFRACTIONS = 'user_infractions';
const MANAGE_PANEL_MODSTATS = 'modstats';
const MANAGE_PANEL_AUTOMOD = 'automod';
const MANAGE_PANEL_BLACKLISTED_EMOJIS = 'blacklisted_emojis';
const MANAGE_PANEL_REVOKED_INVITES = 'revoked_invites';
const MANAGE_PANEL_SECURITY = 'security';
const MANAGE_PANEL_AUTORESPONDER = 'autoresponder';
const MANAGE_PANEL_PERMS = 'perms';
const MANAGE_PANEL_EMBEDS = 'embeds';
const MANAGE_PERMS_COMMAND_SELECT_ID = 'manage_perms_command_select';
const MANAGE_PERMS_LEVEL_SELECT_PREFIX = 'manage_perms_level_select:';
const MANAGE_EMBEDS_SELECT_ID = 'manage_embeds_select';
const MANAGE_EMBEDS_CREATE_ID = 'manage_embeds_create';
const MANAGE_EMBEDS_EDIT_ID = 'manage_embeds_edit';
const MANAGE_EMBEDS_IMAGE_ID = 'manage_embeds_image';
const MANAGE_EMBEDS_IMAGE_MODAL_PREFIX = 'manage_embeds_image_modal:';
const MODAL_EMBED_IMAGE_INPUT_ID = 'embed_image_url';
const MANAGE_EMBEDS_SAVE_ID = 'manage_embeds_save';
const MANAGE_EMBEDS_SEND_TEST_ID = 'manage_embeds_send_test';
const MANAGE_EMBEDS_DELETE_ID = 'manage_embeds_delete';
const MANAGE_EMBEDS_ADVANCED_ID = 'manage_embeds_advanced';
const MANAGE_EMBEDS_FIELDS_ID = 'manage_embeds_fields';
const MANAGE_EMBEDS_MAIN_MODAL_PREFIX = 'manage_embeds_modal:';
const MANAGE_EMBEDS_ADVANCED_MODAL_PREFIX = 'manage_embeds_advanced_modal:';
const MANAGE_EMBEDS_FIELDS_MODAL_PREFIX = 'manage_embeds_fields_modal:';
const MANAGE_EMBEDS_SELECTED_PREFIX = 'manage_embeds_selected:';
const MODAL_EMBED_NAME_INPUT_ID = 'embed_name';
const MODAL_EMBED_CHANNEL_INPUT_ID = 'embed_channel';
const MODAL_EMBED_TITLE_INPUT_ID = 'embed_title';
const MODAL_EMBED_DESCRIPTION_INPUT_ID = 'embed_description';
const MODAL_EMBED_COLOR_INPUT_ID = 'embed_color';
const MODAL_EMBED_ADVANCED_JSON_INPUT_ID = 'embed_advanced_json';
const MODAL_EMBED_FIELDS_JSON_INPUT_ID = 'embed_fields_json';

const MANAGE_EMBEDS_FILE = path.join(__dirname, '..', 'data', 'manageEmbeds.json');
const EMBED_DRAFTS = new Map();
const EMBED_SELECTIONS = new Map();

const ADMIN_SLASH_COMMAND_NAMES = new Set([
    'perms',
    'logs',
    'enablecommands',
    'setboostchannel',
    'setcontentchannel',
    'autoresponder',
    'synccommands',
    'manage',
    'manuallogschannel',
    'publicperms',
    'setinvitelogs',
    'infractions',
    'unban',
    'watchlist'
]);
const ALWAYS_PUBLIC_SLASH_COMMAND_NAMES = new Set(['remind']);

const MANAGE_REVOKED_INVITE_SELECT_ID = 'manage_revoked_invite_select';
const MANAGE_REVOKED_INVITE_REMOVE_PREFIX = 'manage_revoked_invite_remove:';
const MANAGE_REVOKED_INVITES_CLEAR_ID = 'manage_revoked_invites_clear';

const MANAGE_SECURITY_TOGGLE_ACCOUNT_AGE_ID = 'manage_security_toggle_account_age';
const MANAGE_SECURITY_EDIT_ACCOUNT_AGE_ID = 'manage_security_edit_account_age';
const MANAGE_SECURITY_EDIT_WHITELIST_ID = 'manage_security_edit_whitelist';
const MANAGE_SECURITY_CLEAR_WHITELIST_ID = 'manage_security_clear_whitelist';
const MANAGE_JOIN_FILTER_TOGGLE_ID = 'manage_join_filter_toggle';
const MANAGE_JOIN_FILTER_EDIT_KEYWORDS_ID = 'manage_join_filter_edit_keywords';
const MANAGE_JOIN_FILTER_CLEAR_KEYWORDS_ID = 'manage_join_filter_clear_keywords';
const MANAGE_SECURITY_SECTION_SELECT_ID = 'manage_security_section_select';
const MANAGE_SECURITY_SECTION_ACCOUNT_AGE = 'account_age';
const MANAGE_SECURITY_SECTION_JOIN_FILTER = 'join_filter';
const MANAGE_SECURITY_MODAL_PREFIX = 'manage_security_modal:';
const MODAL_SECURITY_ACCOUNT_AGE_DAYS_INPUT_ID = 'account_age_days';
const MODAL_SECURITY_WHITELIST_INPUT_ID = 'whitelist_ids';
const MODAL_SECURITY_JOIN_FILTER_KEYWORDS_INPUT_ID = 'join_filter_keywords';
const MANAGE_AUTORESPONDER_OPEN_ID = 'manage_autoresponder_open';

const MANAGE_AUTOMOD_RULE_SELECT_ID = 'manage_automod_rule_select';
const MANAGE_AUTOMOD_PAGE_PREFIX = 'manage_automod_page:';
const AUTOMOD_PAGE_SIZE = 10;
const MANAGE_AUTOMOD_CREATE_ID = 'manage_automod_create';
const MANAGE_FORUM_AUTOMOD_CREATE_ID = 'manage_forum_automod_create';
const MANAGE_AUTOMOD_EDIT_PREFIX = 'manage_automod_edit:';
const MANAGE_AUTOMOD_DELETE_PREFIX = 'manage_automod_delete:';
const MANAGE_AUTOMOD_DRAFT_ALLOWED_CHANNELS_ID = 'manage_automod_draft_allowed_channels';
const MANAGE_AUTOMOD_DRAFT_IGNORED_CHANNELS_ID = 'manage_automod_draft_ignored_channels';
const MANAGE_AUTOMOD_DRAFT_LOG_CHANNEL_ID = 'manage_automod_draft_log_channel';
const MANAGE_AUTOMOD_DRAFT_ALLOWED_ROLES_ID = 'manage_automod_draft_allowed_roles';
const MANAGE_AUTOMOD_DRAFT_IGNORED_ROLES_ID = 'manage_automod_draft_ignored_roles';
const MANAGE_AUTOMOD_DRAFT_ALLOWED_USERS_ID = 'manage_automod_draft_allowed_users';
const MANAGE_AUTOMOD_DRAFT_IGNORED_USERS_ID = 'manage_automod_draft_ignored_users';
const MANAGE_AUTOMOD_DRAFT_MATCH_ID = 'manage_automod_draft_match';
const MANAGE_AUTOMOD_DRAFT_TYPE_ID = 'manage_automod_draft_type';
const MANAGE_AUTOMOD_DRAFT_ACTION_ID = 'manage_automod_draft_action';
const MANAGE_AUTOMOD_DRAFT_IGNORE_ADMINS_ID = 'manage_automod_draft_ignore_admins';
const MANAGE_AUTOMOD_DRAFT_ENABLED_ID = 'manage_automod_draft_enabled';
const MANAGE_AUTOMOD_DRAFT_FIELD_ID = 'manage_automod_draft_field';
const MANAGE_AUTOMOD_DRAFT_CUSTOM_ID = 'manage_automod_draft_custom';
const MANAGE_AUTOMOD_DRAFT_ROLES_ID = 'manage_automod_draft_roles';
const MANAGE_AUTOMOD_DRAFT_USERS_ID = 'manage_automod_draft_users';
const MANAGE_AUTOMOD_DRAFT_SAVE_ID = 'manage_automod_draft_save';
const MANAGE_AUTOMOD_MODAL_PREFIX = 'manage_automod_modal:';
const MANAGE_AUTOMOD_CUSTOM_MODAL_PREFIX = 'manage_automod_custom_modal:';
const MODAL_AUTOMOD_NAME_INPUT_ID = 'name';
const MODAL_AUTOMOD_TRIGGER_INPUT_ID = 'trigger';
const MODAL_AUTOMOD_ACTION_INPUT_ID = 'action';
const MODAL_AUTOMOD_TIMEOUT_INPUT_ID = 'timeout';
const MODAL_AUTOMOD_CUSTOM_A_ID = 'custom_a';
const MODAL_AUTOMOD_CUSTOM_B_ID = 'custom_b';
const MODAL_AUTOMOD_CUSTOM_C_ID = 'custom_c';
const MODAL_AUTOMOD_CUSTOM_RESPONSE_INPUT_ID = 'custom_response';

const MANAGE_BLACKLISTED_EMOJIS_SELECT_ID = 'manage_blacklisted_emojis_select';
const MANAGE_BLACKLISTED_EMOJIS_CREATE_ID = 'manage_blacklisted_emojis_create';
const MANAGE_BLACKLISTED_EMOJIS_EDIT_PREFIX = 'manage_blacklisted_emojis_edit:';
const MANAGE_BLACKLISTED_EMOJIS_DELETE_PREFIX = 'manage_blacklisted_emojis_delete:';
const MANAGE_BLACKLISTED_EMOJIS_MODAL_PREFIX = 'manage_blacklisted_emojis_modal:';
const MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_PREFIX = 'manage_blacklisted_emojis_role_filters:';
const MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_BACK_PREFIX = 'manage_blacklisted_emojis_role_filters_back:';
const MANAGE_BLACKLISTED_EMOJIS_ALLOWED_ROLES_PREFIX = 'manage_blacklisted_emojis_allowed_roles:';
const MANAGE_BLACKLISTED_EMOJIS_IGNORED_ROLES_PREFIX = 'manage_blacklisted_emojis_ignored_roles:';
const MODAL_BLACKLISTED_EMOJIS_NAME_INPUT_ID = 'blacklisted_emojis_name';
const MODAL_BLACKLISTED_EMOJIS_LIST_INPUT_ID = 'blacklisted_emojis_list';

function truncate(text, max = 100) {
    const value = String(text || '').trim();
    if (!value) return 'No reason provided';
    return value.length > max ? `${value.slice(0, max - 3)}...` : value;
}

function readEmbedStore() {
    if (!fs.existsSync(MANAGE_EMBEDS_FILE)) {
        fs.mkdirSync(path.dirname(MANAGE_EMBEDS_FILE), { recursive: true });
        fs.writeFileSync(MANAGE_EMBEDS_FILE, '{}', 'utf8');
    }

    try {
        return JSON.parse(fs.readFileSync(MANAGE_EMBEDS_FILE, 'utf8') || '{}');
    } catch (err) {
        console.error('Failed to read manage embeds store:', err);
        return {};
    }
}

function writeEmbedStore(store) {
    fs.mkdirSync(path.dirname(MANAGE_EMBEDS_FILE), { recursive: true });
    fs.writeFileSync(MANAGE_EMBEDS_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function getEmbedGuildEntries(store, guildId) {
    const guildStore = store?.[guildId];
    const entries = Array.isArray(guildStore?.entries) ? guildStore.entries : [];
    return entries.filter(entry => entry && entry.id);
}

function getEmbedDraftKey(guildId, userId) {
    return `${guildId}:${userId}`;
}

function createDefaultEmbedDraft(userId) {
    const now = new Date().toISOString();
    return {
        id: `embed_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`,
        guildId: null,
        userId,
        name: 'New Embed',
        channelId: '',
        title: '',
        description: '',
        color: '#57F287',
        content: '',
        url: '',
        timestamp: false,
        author: { name: '', url: '', iconUrl: '' },
        footer: { text: '', iconUrl: '' },
        thumbnailUrl: '',
        imageUrl: '',
        fields: [],
        extra: {},
        createdAt: now,
        updatedAt: now,
        messageId: null,
        messageChannelId: null,
        lastSentAt: null
    };
}

function createEmbedFromDraft(client, guildId, draft) {
    const prepared = resolveEmbedDraftPlaceholders(client, guildId, draft);
    const embed = new EmbedBuilder();
    const color = String(prepared.color || '').trim();
    if (color) {
        try { embed.setColor(color); } catch (_) { embed.setColor(0x57F287); }
    } else {
        embed.setColor(0x57F287);
    }

    const title = String(prepared.title || '').trim();
    const description = String(prepared.description || '').trim();
    const content = String(prepared.content || '').trim();
    const url = String(prepared.url || '').trim();
    const author = prepared.author || {};
    const footer = prepared.footer || {};

    if (title) embed.setTitle(title);
    if (description) embed.setDescription(description);
    if (url) embed.setURL(url);
    if (author.name || author.iconUrl || author.url) {
        const authorData = {};
        if (author.name) authorData.name = author.name;
        if (author.iconUrl) authorData.iconURL = author.iconUrl;
        if (author.url) authorData.url = author.url;
        embed.setAuthor(authorData);
    }
    if (footer.text || footer.iconUrl) {
        const footerData = {};
        if (footer.text) footerData.text = footer.text;
        if (footer.iconUrl) footerData.iconURL = footer.iconUrl;
        embed.setFooter(footerData);
    }
    if (prepared.thumbnailUrl) embed.setThumbnail(prepared.thumbnailUrl);
    if (prepared.imageUrl) embed.setImage(prepared.imageUrl);
    if (prepared.timestamp) embed.setTimestamp(new Date());

    for (const field of Array.isArray(prepared.fields) ? prepared.fields : []) {
        if (!field || !field.name || !field.value) continue;
        embed.addFields({
            name: String(field.name).slice(0, 256),
            value: String(field.value).slice(0, 1024),
            inline: Boolean(field.inline)
        });
    }

    return { embed, content: String(prepared.content || content || '').trim() };
}

function resolveEmbedPlaceholdersInValue(client, guildId, value) {
    if (typeof value === 'string') {
        return resolveEmbedTemplateText(value, client, guildId);
    }

    if (Array.isArray(value)) {
        return value.map(item => resolveEmbedPlaceholdersInValue(client, guildId, item));
    }

    if (value && typeof value === 'object') {
        const out = {};
        for (const [key, childValue] of Object.entries(value)) {
            out[key] = resolveEmbedPlaceholdersInValue(client, guildId, childValue);
        }
        return out;
    }

    return value;
}

function buildResolvedEmbedPayload(client, guildId, draft) {
    const { embed, content } = createEmbedFromDraft(client, guildId, draft);
    const embedJson = typeof embed.toJSON === 'function' ? embed.toJSON() : embed;
    return {
        content: resolveEmbedTemplateText(content, client, guildId),
        embed: resolveEmbedPlaceholdersInValue(client, guildId, embedJson)
    };
}

function parseEmbedChannelId(raw) {
    const text = String(raw || '').trim();
    const match = text.match(/^(\d{17,20})$/);
    return match ? match[1] : '';
}

function parseEmbedFieldsJson(raw) {
    const text = String(raw || '').trim();
    if (!text) return [];
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (err) {
        throw new Error('Fields must be valid JSON.');
    }
    if (!Array.isArray(parsed)) throw new Error('Fields JSON must be an array.');
    return parsed.map((field) => ({
        name: String(field?.name || '').trim(),
        value: String(field?.value || '').trim(),
        inline: Boolean(field?.inline)
    })).filter(field => field.name && field.value);
}

function parseEmbedDraftFromInputs(draft, fields) {
    draft.name = String(fields.name || '').trim() || draft.name || 'New Embed';
    draft.channelId = parseEmbedChannelId(fields.channel) || draft.channelId || '';
    draft.title = String(fields.title || '').trim();
    draft.description = String(fields.description || '').trim();
    draft.color = String(fields.color || '').trim() || draft.color || '#57F287';
    return draft;
}

function buildEmbedSummaryLines(entry, selected = false) {
    const parts = [];
    parts.push(selected ? '▶' : '•');
    parts.push(`**${entry.name || 'Untitled Embed'}**`);
    parts.push(entry.channelId ? `<#${entry.channelId}>` : 'No channel');
    parts.push(entry.messageId ? `linked: ${entry.messageId}` : 'unlinked');
    return parts.join(' ');
}

function buildEmbedsManagePayload(client, guildId, notice, selectedEmbedId = null, draft = null) {
    const store = readEmbedStore();
    const entries = getEmbedGuildEntries(store, guildId);
    const selectedEntry = entries.find(entry => entry.id === selectedEmbedId) || null;
    const activeDraft = draft || (selectedEntry ? { ...selectedEntry } : null) || null;

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Embeds')
        .setDescription('Create and manage embed messages.')
        .addFields(
            { name: 'Saved Embeds', value: entries.length ? entries.slice(0, 8).map((entry) => buildEmbedSummaryLines(entry, entry.id === selectedEmbedId)).join('\n') : 'No embeds saved yet.', inline: false }
        )
        .setTimestamp();

    if (activeDraft) {
        const preview = createEmbedFromDraft(client, guildId, activeDraft);
        const previewJson = typeof preview.embed.toJSON === 'function' ? preview.embed.toJSON() : {};
        embed.addFields(
            { name: 'Selected Embed', value: `**${activeDraft.name || 'Untitled Embed'}**`, inline: true },
            { name: 'Channel', value: activeDraft.channelId ? `<#${activeDraft.channelId}>` : 'Not set', inline: true },
            { name: 'Linked Message', value: activeDraft.messageId ? `[Jump to message](https://discord.com/channels/${guildId}/${activeDraft.messageChannelId || activeDraft.channelId || ''}/${activeDraft.messageId})` : 'None yet', inline: false },
            { name: 'Preview Title', value: previewJson.title || 'None', inline: true },
            { name: 'Preview Description', value: truncate(previewJson.description || 'None', 1024), inline: false }
        );
    }

    const options = entries.slice(0, 25).map((entry) => ({
        label: truncate(entry.name || 'Untitled Embed', 100),
        value: entry.id,
        description: truncate(entry.channelId ? `#${entry.channelId}` : 'No channel set', 100),
        default: entry.id === selectedEmbedId
    }));

    const components = [buildPanelSelectRow(MANAGE_PANEL_EMBEDS)];
    if (options.length) {
        components.push(
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(MANAGE_EMBEDS_SELECT_ID)
                    .setPlaceholder('Select an embed to edit')
                    .addOptions(options)
            )
        );
    }

    components.push(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(MANAGE_EMBEDS_CREATE_ID).setLabel('Create New').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(MANAGE_EMBEDS_EDIT_ID).setLabel('Edit Selected').setStyle(ButtonStyle.Primary).setDisabled(!selectedEntry),
            new ButtonBuilder().setCustomId(MANAGE_EMBEDS_SEND_TEST_ID).setLabel('Send Test').setStyle(ButtonStyle.Secondary).setDisabled(!selectedEntry),
            new ButtonBuilder().setCustomId(MANAGE_EMBEDS_SAVE_ID).setLabel('Save / Sync').setStyle(ButtonStyle.Success).setDisabled(!activeDraft),
            new ButtonBuilder().setCustomId(MANAGE_EMBEDS_DELETE_ID).setLabel('Delete').setStyle(ButtonStyle.Danger).setDisabled(!selectedEntry)
        )
    );

    const payload = { embeds: [embed], components };
    components.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(MANAGE_EMBEDS_IMAGE_ID)
            .setLabel('Image')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!activeDraft)
    ));
    if (notice) payload.content = String(notice);
    return payload;
}

function buildEmbedMainModal(draft) {
    const modal = new ModalBuilder()
        .setCustomId(`${MANAGE_EMBEDS_MAIN_MODAL_PREFIX}${draft.id}`)
        .setTitle(draft.messageId ? 'Edit Embed Message' : 'Create Embed Message');

    const nameInput = new TextInputBuilder()
        .setCustomId(MODAL_EMBED_NAME_INPUT_ID)
        .setLabel('Embed Name')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue(String(draft.name || 'New Embed').slice(0, 100));

    const channelInput = new TextInputBuilder()
        .setCustomId(MODAL_EMBED_CHANNEL_INPUT_ID)
        .setLabel('Target Channel ID')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue(String(draft.channelId || '').slice(0, 100));

    const titleInput = new TextInputBuilder()
        .setCustomId(MODAL_EMBED_TITLE_INPUT_ID)
        .setLabel('Embed Title')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setValue(String(draft.title || '').slice(0, 100));

    const descriptionInput = new TextInputBuilder()
        .setCustomId(MODAL_EMBED_DESCRIPTION_INPUT_ID)
        .setLabel('Embed Description')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
        .setValue(String(draft.description || '').slice(0, 4000));

    const colorInput = new TextInputBuilder()
        .setCustomId(MODAL_EMBED_COLOR_INPUT_ID)
        .setLabel('Color (hex)')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setValue(String(draft.color || '#57F287').slice(0, 32));

    modal.addComponents(
        new ActionRowBuilder().addComponents(nameInput),
        new ActionRowBuilder().addComponents(channelInput),
        new ActionRowBuilder().addComponents(titleInput),
        new ActionRowBuilder().addComponents(descriptionInput),
        new ActionRowBuilder().addComponents(colorInput)
    );

    return modal;
}

function buildEmbedAdvancedModal(draft) {
    const modal = new ModalBuilder()
        .setCustomId(`${MANAGE_EMBEDS_ADVANCED_MODAL_PREFIX}${draft.id}`)
        .setTitle('Embed - Advanced JSON');

    const jsonInput = new TextInputBuilder()
        .setCustomId(MODAL_EMBED_ADVANCED_JSON_INPUT_ID)
        .setLabel('Advanced JSON (content, url, author, footer, thumbnailUrl, imageUrl, fields, timestamp)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
        .setValue(JSON.stringify(draft.extra || {}, null, 2).slice(0, 4000));

    modal.addComponents(new ActionRowBuilder().addComponents(jsonInput));
    return modal;
}

function buildEmbedFieldsModal(draft) {
    const modal = new ModalBuilder()
        .setCustomId(`${MANAGE_EMBEDS_FIELDS_MODAL_PREFIX}${draft.id}`)
        .setTitle('Embed - Fields JSON');

    const fieldsInput = new TextInputBuilder()
        .setCustomId(MODAL_EMBED_FIELDS_JSON_INPUT_ID)
        .setLabel('Fields JSON array (name, value, inline)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
        .setValue(JSON.stringify(draft.fields || [], null, 2).slice(0, 4000));

    modal.addComponents(new ActionRowBuilder().addComponents(fieldsInput));
    return modal;
}

function getEmbedDraftKey(guildId, userId) {
    return `${guildId}:${userId}`;
}

function getEmbedDraft(guildId, userId) {
    return EMBED_DRAFTS.get(getEmbedDraftKey(guildId, userId)) || null;
}

function setEmbedDraft(guildId, userId, draft) {
    EMBED_DRAFTS.set(getEmbedDraftKey(guildId, userId), normalizeEmbedDraft(draft));
    return draft;
}

function clearEmbedDraft(guildId, userId) {
    EMBED_DRAFTS.delete(getEmbedDraftKey(guildId, userId));
}

function loadEmbedAdvanced(extraRaw) {
    const raw = String(extraRaw || '').trim();
    if (!raw) return {};
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        throw new Error('Advanced JSON must be valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Advanced JSON must be an object.');
    }
    return parsed;
}

function normalizeEmbedDraft(draft) {
    const next = { ...draft };
    next.name = String(next.name || 'New Embed').trim();
    next.channelId = String(next.channelId || '').trim();
    next.title = String(next.title || '').trim();
    next.description = String(next.description || '').trim();
    next.color = String(next.color || '#57F287').trim();
    next.content = String(next.content || '').trim();
    next.url = String(next.url || '').trim();
    next.thumbnailUrl = String(next.thumbnailUrl || '').trim();
    next.imageUrl = String(next.imageUrl || '').trim();
    next.timestamp = Boolean(next.timestamp);
    next.author = {
        name: String(next.author?.name || '').trim(),
        url: String(next.author?.url || '').trim(),
        iconUrl: String(next.author?.iconUrl || '').trim()
    };
    next.footer = {
        text: String(next.footer?.text || '').trim(),
        iconUrl: String(next.footer?.iconUrl || '').trim()
    };
    next.fields = Array.isArray(next.fields)
        ? next.fields.map(field => ({
            name: String(field?.name || '').trim(),
            value: String(field?.value || '').trim(),
            inline: Boolean(field?.inline)
        })).filter(field => field.name && field.value)
        : [];
    next.extra = next.extra && typeof next.extra === 'object' && !Array.isArray(next.extra) ? next.extra : {};
    return next;
}

function applyAdvancedEmbedOptions(draft) {
    const merged = normalizeEmbedDraft(draft);
    const extra = merged.extra || {};

    if (typeof extra.color === 'string' && String(extra.color).trim()) merged.color = String(extra.color).trim();
    if (typeof extra.content === 'string') merged.content = String(extra.content || '').trim();
    if (typeof extra.url === 'string') merged.url = String(extra.url || '').trim();
    if (typeof extra.thumbnailUrl === 'string') merged.thumbnailUrl = String(extra.thumbnailUrl || '').trim();
    if (typeof extra.imageUrl === 'string') merged.imageUrl = String(extra.imageUrl || '').trim();
    if (typeof extra.thumbnail === 'string') merged.thumbnailUrl = String(extra.thumbnail || '').trim();
    if (typeof extra.image === 'string') merged.imageUrl = String(extra.image || '').trim();
    if (extra.thumbnail && typeof extra.thumbnail === 'object' && !Array.isArray(extra.thumbnail)) {
        merged.thumbnailUrl = String(extra.thumbnail.url || extra.thumbnailUrl || '').trim();
    }
    if (extra.image && typeof extra.image === 'object' && !Array.isArray(extra.image)) {
        merged.imageUrl = String(extra.image.url || extra.imageUrl || '').trim();
    }
    if (typeof extra.timestamp !== 'undefined') merged.timestamp = Boolean(extra.timestamp);
    if (extra.author && typeof extra.author === 'object' && !Array.isArray(extra.author)) {
        merged.author = {
            name: String(extra.author.name || '').trim(),
            url: String(extra.author.url || '').trim(),
            iconUrl: String(extra.author.iconUrl || '').trim()
        };
    }
    if (extra.footer && typeof extra.footer === 'object' && !Array.isArray(extra.footer)) {
        merged.footer = {
            text: String(extra.footer.text || '').trim(),
            iconUrl: String(extra.footer.iconUrl || '').trim()
        };
    }
    if (Array.isArray(extra.fields)) {
        merged.fields = extra.fields.map(field => ({
            name: String(field?.name || '').trim(),
            value: String(field?.value || '').trim(),
            inline: Boolean(field?.inline)
        })).filter(field => field.name && field.value);
    }

    return merged;
}

function parseEmbedStatPeriod(periodRaw) {
    const value = String(periodRaw || '').trim().toLowerCase();
    if (!value || value === 'alltime') return null;
    const match = value.match(/^(\d+)days?$/i);
    if (!match) return null;
    const days = Number(match[1]);
    return Number.isFinite(days) && days > 0 ? days : null;
}

function getModStatsCounts(client, guildId, moderatorId = null, days = null) {
    const logs = client.modLogs?.get(guildId) || [];
    const periodDays = Number.isFinite(days) && days > 0 ? Math.floor(days) : null;
    const cutoff = periodDays ? Date.now() - (periodDays * 24 * 60 * 60 * 1000) : null;

    const filtered = logs.filter((log) => {
        if (log.source === 'trello_blacklist') return false;
        if (moderatorId && String(log.moderatorId || '') !== String(moderatorId)) return false;
        if (cutoff === null) return true;
        const ts = new Date(log.timestamp).getTime();
        return Number.isFinite(ts) && ts >= cutoff;
    });

    return {
        mutes: filtered.filter(log => String(log.action || '').trim() === 'Mute').length,
        bans: filtered.filter(log => ['Ban', 'Temp Ban'].includes(String(log.action || '').trim())).length,
        kicks: filtered.filter(log => String(log.action || '').trim() === 'Kick').length,
        warns: filtered.filter(log => String(log.action || '').trim() === 'Warn').length
    };
}

function getRobloxBanStats(client, guildId, moderatorId) {
    const statsCommand = require('./stats');
    const logs = client.modLogs?.get(guildId) || [];
    const { counts, totalBans } = statsCommand.getModeratorBanCounts(client, guildId, logs);
    const normalizedModeratorId = client.whitelistedModeratorIds?.has(String(moderatorId))
        ? String(client.statsOwnerId || moderatorId)
        : String(moderatorId);
    const count = Number(counts.get(normalizedModeratorId) || 0);
    const percentage = totalBans ? (count / totalBans) * 100 : 0;
    return { count, percentage, totalBans };
}

function resolveEmbedStatToken(client, guildId, token) {
    const raw = String(token || '').trim();
    if (!raw) return null;

    if (raw.toLowerCase() === 'totalbans') {
        const statsCommand = require('./stats');
        const logs = client.modLogs?.get(guildId) || [];
        const { totalBans } = statsCommand.getModeratorBanCounts(client, guildId, logs);
        return String(totalBans);
    }

    const robloxBanMatch = raw.match(/^(\d{17,20})_(robloxbans|%|&)$/i);
    if (robloxBanMatch) {
        const stats = getRobloxBanStats(client, guildId, robloxBanMatch[1]);
        return ['%', '&'].includes(robloxBanMatch[2].toLowerCase())
            ? `${stats.percentage.toFixed(1)}%`
            : String(stats.count);
    }

    const userMatch = raw.match(/^(\d{17,20})_(bans|mutes|kicks|warns)(?:_(alltime|\d+days?))?$/i);
    if (userMatch) {
        const userId = userMatch[1];
        const metric = userMatch[2].toLowerCase();
        const days = parseEmbedStatPeriod(userMatch[3] || 'alltime');
        const counts = getModStatsCounts(client, guildId, userId, days);
        return String(counts[metric] ?? '0');
    }

    const genericMatch = raw.match(/^(bans|mutes|kicks|warns)(?:_(alltime|\d+days?))?$/i);
    if (genericMatch) {
        const metric = genericMatch[1].toLowerCase();
        const days = parseEmbedStatPeriod(genericMatch[2] || 'alltime');
        const counts = getModStatsCounts(client, guildId, null, days);
        return String(counts[metric] ?? '0');
    }

    return null;
}

function resolveEmbedTemplateText(text, client, guildId) {
    const raw = String(text || '');
    const withTotalBans = raw.replace(/(?:\{totalbans\}|<totalbans>)/gi, (match) => {
        const replacement = resolveEmbedStatToken(client, guildId, 'totalbans');
        return replacement === null ? match : replacement;
    });
    const withRobloxStats = withTotalBans.replace(/(?:\{(\d{17,20})_(robloxbans|%|&)\}|<(\d{17,20})_(robloxbans|%|&)\>)/gi, (match, curlyUserId, curlyMetric, angleUserId, angleMetric) => {
        const userId = curlyUserId || angleUserId;
        const metric = curlyMetric || angleMetric;
        const replacement = resolveEmbedStatToken(client, guildId, `${userId}_${metric}`);
        return replacement === null ? match : replacement;
    });
    return withRobloxStats.replace(/\{(?:(\d{17,20})_)?(bans|mutes|kicks|warns)(?:_(alltime|\d+days?))?\}/gi, (match, userId, metric, period) => {
        const token = userId ? `${userId}_${metric}${period ? `_${period}` : ''}` : `${metric}${period ? `_${period}` : ''}`;
        const replacement = resolveEmbedStatToken(client, guildId, token);
        return replacement === null ? match : replacement;
    });
}

function resolveEmbedDraftPlaceholders(client, guildId, draft) {
    const resolved = normalizeEmbedDraft(draft);
    resolved.name = resolveEmbedTemplateText(resolved.name, client, guildId);
    resolved.title = resolveEmbedTemplateText(resolved.title, client, guildId);
    resolved.description = resolveEmbedTemplateText(resolved.description, client, guildId);
    resolved.content = resolveEmbedTemplateText(resolved.content, client, guildId);
    resolved.url = resolveEmbedTemplateText(resolved.url, client, guildId);
    resolved.thumbnailUrl = resolveEmbedTemplateText(resolved.thumbnailUrl, client, guildId);
    resolved.imageUrl = resolveEmbedTemplateText(resolved.imageUrl, client, guildId);
    resolved.author = {
        name: resolveEmbedTemplateText(resolved.author?.name || '', client, guildId),
        url: resolveEmbedTemplateText(resolved.author?.url || '', client, guildId),
        iconUrl: resolveEmbedTemplateText(resolved.author?.iconUrl || '', client, guildId)
    };
    resolved.footer = {
        text: resolveEmbedTemplateText(resolved.footer?.text || '', client, guildId),
        iconUrl: resolveEmbedTemplateText(resolved.footer?.iconUrl || '', client, guildId)
    };
    resolved.fields = (Array.isArray(resolved.fields) ? resolved.fields : []).map(field => ({
        name: resolveEmbedTemplateText(field.name || '', client, guildId),
        value: resolveEmbedTemplateText(field.value || '', client, guildId),
        inline: Boolean(field.inline)
    }));
    resolved.extra = resolved.extra && typeof resolved.extra === 'object' && !Array.isArray(resolved.extra)
        ? resolved.extra
        : {};
    return resolved;
}

function getEmbedSelectedId(guildId, userId) {
    return EMBED_SELECTIONS.get(getEmbedDraftKey(guildId, userId)) || null;
}

function setEmbedSelectedId(guildId, userId, embedId) {
    if (!embedId) {
        EMBED_SELECTIONS.delete(getEmbedDraftKey(guildId, userId));
        return null;
    }

    EMBED_SELECTIONS.set(getEmbedDraftKey(guildId, userId), embedId);
    return embedId;
}

function readEmbedEntry(guildId, embedId) {
    const store = readEmbedStore();
    const entries = getEmbedGuildEntries(store, guildId);
    return entries.find(entry => entry.id === embedId) || null;
}

function upsertEmbedEntry(guildId, entry) {
    const store = readEmbedStore();
    if (!store[guildId] || typeof store[guildId] !== 'object') store[guildId] = { entries: [] };
    if (!Array.isArray(store[guildId].entries)) store[guildId].entries = [];

    const normalized = normalizeEmbedDraft({ ...entry, guildId, updatedAt: new Date().toISOString() });
    const index = store[guildId].entries.findIndex(item => item.id === normalized.id);
    if (index === -1) {
        store[guildId].entries.push(normalized);
    } else {
        store[guildId].entries[index] = { ...store[guildId].entries[index], ...normalized };
    }

    writeEmbedStore(store);
    return normalized;
}

function removeEmbedEntry(guildId, embedId) {
    const store = readEmbedStore();
    const entries = getEmbedGuildEntries(store, guildId);
    const nextEntries = entries.filter(entry => entry.id !== embedId);
    if (!store[guildId] || typeof store[guildId] !== 'object') store[guildId] = { entries: [] };
    store[guildId].entries = nextEntries;
    writeEmbedStore(store);
    return entries.length !== nextEntries.length;
}

async function resolveEmbedTargetChannel(client, interaction, draft) {
    const channelId = String(draft.channelId || draft.messageChannelId || interaction.channelId || '').trim();
    if (!channelId) return null;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || typeof channel.isTextBased !== 'function' || !channel.isTextBased()) return null;
    return channel;
}

async function syncEmbedMessage(client, interaction, draft, { testOnly = false } = {}) {
    const targetChannel = await resolveEmbedTargetChannel(client, interaction, draft);
    if (!targetChannel) {
        throw new Error('Unable to resolve the target channel for this embed.');
    }

    const embedPayload = buildResolvedEmbedPayload(client, interaction.guild.id, draft);
    const messagePayload = {
        content: embedPayload.content || undefined,
        embeds: [embedPayload.embed],
        allowedMentions: { parse: [], users: [], roles: [], repliedUser: false }
    };

    if (testOnly) {
        const sent = await targetChannel.send(messagePayload);
        return { channelId: targetChannel.id, messageId: sent.id, testOnly: true };
    }

    if (draft.messageId && draft.messageChannelId === targetChannel.id) {
        const existing = await targetChannel.messages.fetch(draft.messageId).catch(() => null);
        if (existing) {
            await existing.edit(messagePayload);
            return { channelId: targetChannel.id, messageId: existing.id, updated: true };
        }
    }

    const sent = await targetChannel.send(messagePayload);
    return { channelId: targetChannel.id, messageId: sent.id, updated: false };
}

function isInfractionEntry(entry) {
    const action = String(entry?.action || '').trim().toLowerCase();
    return Boolean(
        entry?.infractionRule
        || entry?.infractionCount
        || ['mute', 'kick', 'ban', 'temp ban', 'ticket blacklist'].includes(action)
    );
}

function getUserInfractionEntries(client, guildId, userId) {
    if (!guildId || !userId || typeof client.getModLogs !== 'function') return [];
    return (client.getModLogs(guildId, userId) || []).filter(isInfractionEntry);
}

function formatInfractionEntry(entry) {
    const parts = [`Case ${entry.caseNumber ?? entry.caseId ?? 'N/A'}`, entry.action || 'Unknown'];
    if (entry.infractionRuleLabel) parts.push(entry.infractionRuleLabel);
    if (entry.duration) parts.push(entry.duration);
    return parts.join(' - ');
}

function buildPanelSelectRow(selectedPanel) {
    return new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(MANAGE_PANEL_SELECT_ID)
            .setPlaceholder('Select a manage panel')
            .addOptions([
                {
                    label: 'Infraction Rules',
                    value: MANAGE_PANEL_RULES,
                    description: 'Edit escalation ladders for each rule',
                    default: selectedPanel === MANAGE_PANEL_RULES
                },
                {
                    label: 'User Infractions',
                    value: MANAGE_PANEL_USER_INFRACTIONS,
                    description: 'Review or remove a user\'s infraction cases',
                    default: selectedPanel === MANAGE_PANEL_USER_INFRACTIONS
                },
                {
                    label: 'Modstats',
                    value: MANAGE_PANEL_MODSTATS,
                    description: 'Edit or reset moderation statistics',
                    default: selectedPanel === MANAGE_PANEL_MODSTATS
                },
                {
                    label: 'Automod',
                    value: MANAGE_PANEL_AUTOMOD,
                    description: 'Create and manage custom automod rules',
                    default: selectedPanel === MANAGE_PANEL_AUTOMOD
                },
                {
                    label: 'Blacklisted Reactions',
                    value: MANAGE_PANEL_BLACKLISTED_EMOJIS,
                    description: 'Block specific reactions',
                    default: selectedPanel === MANAGE_PANEL_BLACKLISTED_EMOJIS
                },
                {
                    label: 'Revoked Invites',
                    value: MANAGE_PANEL_REVOKED_INVITES,
                    description: 'Review and manage revoked invite history',
                    default: selectedPanel === MANAGE_PANEL_REVOKED_INVITES
                },
                {
                    label: 'Security',
                    value: MANAGE_PANEL_SECURITY,
                    description: 'Configure join security rules',
                    default: selectedPanel === MANAGE_PANEL_SECURITY
                },
                {
                    label: 'Auto Responder',
                    value: MANAGE_PANEL_AUTORESPONDER,
                    description: 'Open autoresponder management flow',
                    default: selectedPanel === MANAGE_PANEL_AUTORESPONDER
                },
                {
                    label: 'Perms',
                    value: MANAGE_PANEL_PERMS,
                    description: 'View slash command access by rank',
                    default: selectedPanel === MANAGE_PANEL_PERMS
                },
                {
                    label: 'Embeds',
                    value: MANAGE_PANEL_EMBEDS,
                    description: 'Create and sync linked embed messages',
                    default: selectedPanel === MANAGE_PANEL_EMBEDS
                }
            ])
    );
}

function formatCommandList(commands, maxLen = 1024) {
    const list = [...new Set((commands || []).map(name => String(name || '').trim().toLowerCase()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b));
    if (!list.length) return 'None';

    const out = [];
    let total = 0;
    for (const name of list) {
        const item = `\`/${name}\``;
        const next = total + (out.length ? 2 : 0) + item.length;
        if (next > maxLen - 20) break;
        out.push(item);
        total = next;
    }

    if (out.length < list.length) {
        out.push(`+${list.length - out.length} more`);
    }

    return out.join(', ');
}

function formatRoleSummary(guild, roleSet, emptySetLabel) {
    if (roleSet === null) return 'All members';
    if (!(roleSet instanceof Set) || roleSet.size === 0) return emptySetLabel;

    const names = [];
    for (const roleId of roleSet) {
        const role = guild?.roles?.cache?.get(roleId);
        names.push(role ? role.name : `Unknown Role (${roleId})`);
    }

    const text = names.join(', ');
    return text.length > 1024 ? `${text.slice(0, 1021)}...` : text;
}

function normalizeCommandAccessLevel(level) {
    const normalized = String(level || '').trim().toLowerCase();
    if (normalized === 'admin' || normalized === 'public') return normalized;
    return 'moderator';
}

function buildPermsManagePayload(client, guild, notice, selectedCommandName = null) {
    const slashNames = [...new Set(Array.from(client.slashCommands?.keys?.() || []).map(v => String(v || '').trim().toLowerCase()).filter(Boolean))];

    const getLevel = (name) => {
        if (typeof client.getCommandAccessLevel === 'function') {
            return normalizeCommandAccessLevel(client.getCommandAccessLevel(name));
        }

        const normalized = String(name || '').trim().toLowerCase();
        if (ADMIN_SLASH_COMMAND_NAMES.has(normalized)) return 'admin';
        if (ALWAYS_PUBLIC_SLASH_COMMAND_NAMES.has(normalized)) return 'public';
        if (Array.from(client.publicCommandNames || []).map(v => String(v || '').trim().toLowerCase()).includes(normalized)) return 'public';
        return 'moderator';
    };

    const adminCommands = slashNames.filter(name => getLevel(name) === 'admin');
    const moderatorCommands = slashNames.filter(name => getLevel(name) === 'moderator');
    const publicCommands = slashNames.filter(name => getLevel(name) === 'public');

    const selectedCommand = slashNames.includes(String(selectedCommandName || '').trim().toLowerCase())
        ? String(selectedCommandName).trim().toLowerCase()
        : (slashNames[0] || null);
    const selectedLevel = selectedCommand ? getLevel(selectedCommand) : 'moderator';

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Perms')
        .setDescription('View which slash commands are available by access level.')
        .addFields(
            { name: 'Admin Level Commands', value: formatCommandList(adminCommands), inline: false },
            { name: 'Moderator Level Commands', value: formatCommandList(moderatorCommands), inline: false },
            { name: 'Public Level Commands', value: formatCommandList(publicCommands), inline: false },
            { name: 'Selected Command', value: selectedCommand ? `\`/${selectedCommand}\`` : 'None', inline: true },
            { name: 'Selected Level', value: selectedCommand ? `\`${selectedLevel}\`` : 'N/A', inline: true }
        )
        .setTimestamp();

    const commandOptions = slashNames.slice(0, 25).map(name => ({
        label: `/${name}`.slice(0, 100),
        value: name,
        default: selectedCommand === name
    }));

    const levelSelectCustomId = selectedCommand
        ? `${MANAGE_PERMS_LEVEL_SELECT_PREFIX}${selectedCommand}`
        : `${MANAGE_PERMS_LEVEL_SELECT_PREFIX}none`;

    const payload = {
        embeds: [embed],
        components: [
            buildPanelSelectRow(MANAGE_PANEL_PERMS)
        ]
    };

    if (commandOptions.length) {
        payload.components.push(
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(MANAGE_PERMS_COMMAND_SELECT_ID)
                    .setPlaceholder('Select a slash command')
                    .addOptions(commandOptions)
            )
        );

        payload.components.push(
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(levelSelectCustomId)
                    .setPlaceholder('Set permission level for selected command')
                    .addOptions([
                        { label: 'Admin', value: 'admin', default: selectedLevel === 'admin' },
                        { label: 'Moderator', value: 'moderator', default: selectedLevel === 'moderator' },
                        { label: 'Public', value: 'public', default: selectedLevel === 'public' }
                    ])
            )
        );
    }

    return payload;
}

function buildAutoresponderManagePayload(client, guildId, notice) {
    const responders = client.getAutoresponders ? client.getAutoresponders(guildId) : [];
    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Auto Responder')
        .setDescription('Create automatic replies when members send configured words or phrases.')
        .addFields({
            name: 'Status',
            value: `${responders.length} autoresponder${responders.length === 1 ? '' : 's'} configured for this server.`,
            inline: false
        })
        .setTimestamp();

    const payload = {
        embeds: [embed],
        components: [
            buildPanelSelectRow(MANAGE_PANEL_AUTORESPONDER),
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(MANAGE_AUTORESPONDER_OPEN_ID)
                    .setLabel('Open Auto Responder')
                    .setStyle(ButtonStyle.Primary)
            )
        ]
    };

    if (notice) {
        payload.content = String(notice);
    }

    return payload;
}

function parseSecurityUserIds(text) {
    return [...new Set(
        String(text || '')
            .split(/[\s,\n]+/)
            .map(part => part.trim())
            .map(part => {
                const mention = part.match(/^<@!?(\d{17,20})>$/);
                return mention ? mention[1] : part;
            })
            .filter(part => /^\d{17,20}$/.test(part))
    )];
}

function buildSecurityManagePayload(client, guildId, notice, selectedSection = MANAGE_SECURITY_SECTION_ACCOUNT_AGE, selectedPanelForRow = MANAGE_PANEL_SECURITY) {
    const settings = typeof client.getSecuritySettings === 'function'
        ? client.getSecuritySettings(guildId)
        : {
            accountAge: { enabled: true, minAgeDays: 7, whitelistedUserIds: [] },
            joinFilter: { enabled: true, keywordBlacklist: [] }
        };

    const whitelist = Array.isArray(settings.accountAge.whitelistedUserIds)
        ? settings.accountAge.whitelistedUserIds
        : [];
    const joinFilter = settings.joinFilter && typeof settings.joinFilter === 'object'
        ? settings.joinFilter
        : { enabled: true, keywordBlacklist: [] };
    const keywords = Array.isArray(joinFilter.keywordBlacklist)
        ? joinFilter.keywordBlacklist
        : [];

    const normalizedSection = selectedSection === MANAGE_SECURITY_SECTION_JOIN_FILTER
        ? MANAGE_SECURITY_SECTION_JOIN_FILTER
        : MANAGE_SECURITY_SECTION_ACCOUNT_AGE;

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Security')
        .setDescription('Configure join security rules for this server.')
        .setTimestamp();

    if (normalizedSection === MANAGE_SECURITY_SECTION_ACCOUNT_AGE) {
        embed.addFields(
            { name: 'Section', value: 'Account Age', inline: false },
            { name: 'Enabled', value: settings.accountAge.enabled ? 'Yes' : 'No', inline: true },
            { name: 'Minimum Account Age', value: `${settings.accountAge.minAgeDays} day(s)`, inline: true },
            { name: 'Whitelisted IDs', value: whitelist.length ? whitelist.map(id => `\`${id}\``).join(', ').slice(0, 1024) : 'None', inline: false },
            { name: 'Behavior', value: 'Accounts younger than the configured age are automatically kicked and logged in the invite tracker channel.', inline: false }
        );
    } else if (normalizedSection === MANAGE_SECURITY_SECTION_JOIN_FILTER) {
        embed.addFields(
            { name: 'Section', value: 'Join Filter', inline: false },
            { name: 'Enabled', value: joinFilter.enabled !== false ? 'Yes' : 'No', inline: true },
            { name: 'Blacklisted Keywords', value: keywords.length ? keywords.map(v => `\`${v}\``).join(', ').slice(0, 1024) : 'None', inline: false },
            { name: 'Match Logic', value: 'Raw contains matching only.', inline: false },
            { name: 'Action', value: 'DM first, then kick with reason: `For suspicious Discord account.`', inline: false }
        );
    }

    const securitySectionSelectRow = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(MANAGE_SECURITY_SECTION_SELECT_ID)
            .setPlaceholder('Choose a security section')
            .addOptions([
                {
                    label: 'Account Age',
                    value: MANAGE_SECURITY_SECTION_ACCOUNT_AGE,
                    description: 'Minimum account age + whitelist',
                    default: normalizedSection === MANAGE_SECURITY_SECTION_ACCOUNT_AGE
                },
                {
                    label: 'Join Filter',
                    value: MANAGE_SECURITY_SECTION_JOIN_FILTER,
                    description: 'Kick joins by username keyword matches',
                    default: normalizedSection === MANAGE_SECURITY_SECTION_JOIN_FILTER
                }
            ])
    );

    const payload = {
        embeds: [embed],
        components: [
            buildPanelSelectRow(selectedPanelForRow),
            securitySectionSelectRow
        ]
    };

    if (normalizedSection === MANAGE_SECURITY_SECTION_ACCOUNT_AGE) {
        payload.components.push(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(MANAGE_SECURITY_TOGGLE_ACCOUNT_AGE_ID)
                    .setLabel(settings.accountAge.enabled ? 'Disable Account Age' : 'Enable Account Age')
                    .setStyle(settings.accountAge.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
                new ButtonBuilder()
                    .setCustomId(MANAGE_SECURITY_EDIT_ACCOUNT_AGE_ID)
                    .setLabel('Edit Account Age')
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setCustomId(MANAGE_SECURITY_EDIT_WHITELIST_ID)
                    .setLabel('Edit Whitelist')
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setCustomId(MANAGE_SECURITY_CLEAR_WHITELIST_ID)
                    .setLabel('Clear Whitelist')
                    .setStyle(ButtonStyle.Secondary)
            )
        );
    } else if (normalizedSection === MANAGE_SECURITY_SECTION_JOIN_FILTER) {
        payload.components.push(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(MANAGE_JOIN_FILTER_TOGGLE_ID)
                    .setLabel(joinFilter.enabled !== false ? 'Disable Join Filter' : 'Enable Join Filter')
                    .setStyle(joinFilter.enabled !== false ? ButtonStyle.Danger : ButtonStyle.Success),
                new ButtonBuilder()
                    .setCustomId(MANAGE_JOIN_FILTER_EDIT_KEYWORDS_ID)
                    .setLabel('Edit Join Filter Keywords')
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setCustomId(MANAGE_JOIN_FILTER_CLEAR_KEYWORDS_ID)
                    .setLabel('Clear Join Filter Keywords')
                    .setStyle(ButtonStyle.Secondary)
            )
        );
    }

    if (notice) {
        payload.content = String(notice);
    }

    return payload;
}

function hasSecurityBackend(client) {
    return typeof client.getSecuritySettings === 'function'
        && typeof client.updateSecuritySettings === 'function';
}

function parseJoinFilterKeywords(text) {
    return [...new Set(
        String(text || '')
            .split(/[\n,]+/)
            .map(part => part.trim().toLowerCase())
            .filter(Boolean)
            .filter(part => part.length >= 2 && part.length <= 32)
    )];
}

function formatStep(step, index) {
    const number = `${index + 1}.`;
    if (!step) return `${number} moderator_decision`;
    if ((step.type === 'timeout' || step.type === 'temp_ban') && step.duration) {
        return `${number} ${step.type} ${step.duration}`;
    }
    return `${number} ${step.type}`;
}

function ruleToModalText(rule) {
    if (!rule || !Array.isArray(rule.steps)) return '';
    return rule.steps
        .map((step) => {
            if (!step) return '';
            if ((step.type === 'timeout' || step.type === 'temp_ban') && step.duration) {
                return `${step.type} ${step.duration}`;
            }
            return String(step.type || '').trim();
        })
        .filter(Boolean)
        .join('\n');
}

function parseModalSteps(text) {
    const lines = String(text || '')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);

    if (!lines.length) {
        return { steps: [], errors: ['At least one step is required.'] };
    }

    const steps = [];
    const errors = [];

    lines.forEach((line, idx) => {
        const cleaned = line
            .replace(/^\d+\s*[).:-]\s*/, '')
            .replace(/^[-*]\s*/, '')
            .trim();

        if (!cleaned) return;

        const normalized = cleaned
            .toLowerCase()
            .replace(/[:]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const parts = normalized.split(' ');
        let type = parts[0] || '';
        let duration = parts[1] || null;

        if (type === 'temp' && parts[1] === 'ban') {
            type = 'temp_ban';
            duration = parts[2] || null;
        }
        if (type === 'moderator' && parts[1] === 'decision') {
            type = 'moderator_decision';
            duration = null;
        }
        if (type === 'ticket' && parts[1] === 'blacklist') {
            type = 'ticket_blacklist';
            duration = null;
        }

        const rawStep = {
            type,
            ...(duration ? { duration } : {})
        };

        const normalizedStep = normalizeInfractionStep(rawStep);
        if (!normalizedStep) {
            errors.push(`Line ${idx + 1} is invalid: "${line}"`);
            return;
        }

        if (normalizedStep.type === 'timeout' && !parseDurationMs(normalizedStep.duration)) {
            errors.push(`Line ${idx + 1} has invalid timeout duration.`);
            return;
        }

        steps.push(normalizedStep);
    });

    return { steps, errors };
}

function buildRuleManagePayload(client, guildId, selectedRuleKey) {
    const rules = client.getInfractionRules(guildId);
    const fallbackKey = RULE_CHOICES[0]?.value;
    const safeRuleKey = rules[selectedRuleKey] ? selectedRuleKey : fallbackKey;
    const rule = rules[safeRuleKey];

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Infraction Rules')
        .setDescription('Select a rule, then edit or reset its escalation steps.\nUse one step per line in this format: `timeout 6h`, `kick`, `ban`, `moderator_decision`, `temp_ban 7d`, `ticket_blacklist`.')
        .addFields(
            { name: 'Rule', value: rule?.label || safeRuleKey, inline: false },
            { name: 'Current Steps', value: rule?.steps?.map(formatStep).join('\n') || 'No steps configured.', inline: false }
        )
        .setTimestamp();

    const selectRow = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(MANAGE_RULE_SELECT_ID)
            .setPlaceholder('Select rule to edit')
            .addOptions(RULE_CHOICES.map(choice => ({
                label: rules[choice.value]?.label || choice.name,
                value: choice.value,
                default: choice.value === safeRuleKey
            })))
    );

    const buttonRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`${MANAGE_EDIT_PREFIX}${safeRuleKey}`)
            .setLabel('Edit Steps')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(`${MANAGE_RESET_PREFIX}${safeRuleKey}`)
            .setLabel('Reset Rule')
            .setStyle(ButtonStyle.Danger)
    );

    return { embeds: [embed], components: [buildPanelSelectRow(MANAGE_PANEL_RULES), selectRow, buttonRow] };
}

function buildInfractionResetScheduleModal(currentSchedule = null) {
    const intervalMonths = String(currentSchedule?.intervalMonths || 2);
    const nextMonth = new Date();
    nextMonth.setDate(1);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const defaultStartDate = [
        nextMonth.getFullYear(),
        String(nextMonth.getMonth() + 1).padStart(2, '0'),
        '01'
    ].join('-');
    const startDate = String(currentSchedule?.startDate || defaultStartDate);
    const startTime = String(currentSchedule?.startTime || '00:00');
    const timezone = String(currentSchedule?.timezone || 'EST');

    const modal = new ModalBuilder()
        .setCustomId(`${MANAGE_USER_INFRACTIONS_AUTO_RESET_MODAL_PREFIX}guild`)
        .setTitle('Automatic Infraction Reset');

    modal.addComponents(
        new ActionRowBuilder().addComponents(
            new TextInputBuilder()
                .setCustomId(MODAL_INFRACTION_RESET_INTERVAL_INPUT_ID)
                .setLabel('Reset every (months)')
                .setPlaceholder('2')
                .setValue(intervalMonths)
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
            new TextInputBuilder()
                .setCustomId(MODAL_INFRACTION_RESET_START_DATE_INPUT_ID)
                .setLabel('Start date (YYYY-MM-DD)')
                .setPlaceholder('2026-09-01')
                .setValue(startDate)
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
            new TextInputBuilder()
                .setCustomId(MODAL_INFRACTION_RESET_START_TIME_INPUT_ID)
                .setLabel('Start time (HH:MM)')
                .setPlaceholder('00:00')
                .setValue(startTime)
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
            new TextInputBuilder()
                .setCustomId(MODAL_INFRACTION_RESET_TIMEZONE_INPUT_ID)
                .setLabel('Timezone (EST, UTC, -05:00)')
                .setPlaceholder('EST')
                .setValue(timezone)
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
        )
    );

    return modal;
}

function buildUserInfractionsPayload(client, guildId, selectedUserId, selectedCaseNumber, notice, showResetConfirm = false) {
    const entries = selectedUserId ? getUserInfractionEntries(client, guildId, selectedUserId) : [];
    const selectedEntry = selectedCaseNumber
        ? entries.find(entry => String(entry.caseNumber ?? entry.caseId) === String(selectedCaseNumber))
        : null;
    const resetSchedule = typeof client.getInfractionResetSchedule === 'function'
        ? client.getInfractionResetSchedule(guildId)
        : null;

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - User Infractions')
        .setDescription('Pick a user to review their recorded infraction cases. Removing a false case will also reduce future escalation counts that rely on modlogs.')
        .setTimestamp();

    if (resetSchedule?.enabled) {
        const nextRunAt = resetSchedule.nextRunAt ? new Date(resetSchedule.nextRunAt) : null;
        embed.addFields({
            name: 'Auto Reset Schedule',
            value: [
                `Every ${resetSchedule.intervalMonths} month(s)`,
                `Starts: ${resetSchedule.startDate} ${resetSchedule.startTime} ${resetSchedule.timezone}`,
                `Next reset: ${nextRunAt && Number.isFinite(nextRunAt.getTime()) ? nextRunAt.toISOString().replace('T', ' ').replace('Z', ' UTC') : 'Not scheduled yet'}`
            ].join('\n'),
            inline: false
        });
    }

    if (!selectedUserId) {
        embed.addFields({
            name: 'Select a User',
            value: 'Use the user picker below to load infraction cases for a member.',
            inline: false
        });
    } else {
        const userLabel = entries[0]?.userTag ? `${entries[0].userTag} (<@${selectedUserId}>)` : `<@${selectedUserId}>`;
        embed.addFields({ name: 'Selected User', value: `${userLabel}\nID: ${selectedUserId}`, inline: false });

        if (!entries.length) {
            embed.addFields({
                name: 'Recorded Infractions',
                value: 'No removable infraction cases were found for this user.',
                inline: false
            });
        } else {
            embed.addFields({
                name: 'Recorded Infractions',
                value: entries.slice(0, 10).map((entry) => {
                    const details = [
                        `Case ${entry.caseNumber ?? entry.caseId ?? 'N/A'}: ${entry.action || 'Unknown'}`,
                        entry.infractionRuleLabel ? `Rule: ${entry.infractionRuleLabel}` : null,
                        entry.duration ? `Duration: ${entry.duration}` : null,
                        entry.reason ? `Reason: ${truncate(entry.reason, 90)}` : null
                    ].filter(Boolean);
                    return details.join(' | ');
                }).join('\n') || 'No removable infraction cases were found for this user.',
                inline: false
            });
        }

        if (selectedEntry) {
            embed.addFields({
                name: 'Selected Case',
                value: [
                    `Case ${selectedEntry.caseNumber ?? selectedEntry.caseId ?? 'N/A'} - ${selectedEntry.action || 'Unknown'}`,
                    selectedEntry.infractionRuleLabel ? `Rule: ${selectedEntry.infractionRuleLabel}` : null,
                    selectedEntry.duration ? `Duration: ${selectedEntry.duration}` : null,
                    selectedEntry.reason ? `Reason: ${truncate(selectedEntry.reason, 250)}` : 'Reason: No reason provided',
                    selectedEntry.timestamp ? `Timestamp: ${selectedEntry.timestamp}` : null
                ].filter(Boolean).join('\n'),
                inline: false
            });
        }
    }

    const components = [
        buildPanelSelectRow(MANAGE_PANEL_USER_INFRACTIONS),
        new ActionRowBuilder().addComponents(
            new UserSelectMenuBuilder()
                .setCustomId(MANAGE_USER_SELECT_ID)
                .setPlaceholder('Select a user to review infractions')
                .setMinValues(1)
                .setMaxValues(1)
        )
    ];

    if (selectedUserId && entries.length) {
        components.push(
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(`${MANAGE_USER_CASE_SELECT_ID}:${selectedUserId}`)
                    .setPlaceholder('Select an infraction case')
                    .addOptions(entries.slice(0, 25).map(entry => ({
                        label: formatInfractionEntry(entry).slice(0, 100),
                        value: String(entry.caseNumber ?? entry.caseId),
                        description: truncate(entry.reason || entry.timestamp || 'No reason provided', 100),
                        default: String(entry.caseNumber ?? entry.caseId) === String(selectedCaseNumber || '')
                    })))
            )
        );
    }

    if (selectedEntry) {
        components.push(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`${MANAGE_REMOVE_PREFIX}${selectedUserId}:${selectedEntry.caseNumber ?? selectedEntry.caseId}`)
                    .setLabel(`Remove Case ${selectedEntry.caseNumber ?? selectedEntry.caseId}`)
                    .setStyle(ButtonStyle.Danger)
            )
        );
    }

    components.push(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(MANAGE_USER_INFRACTIONS_AUTO_RESET_ID)
                .setLabel('Auto Reset Schedule')
                .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
                .setCustomId(MANAGE_USER_INFRACTIONS_RESET_PROMPT_ID)
                .setLabel('Reset Infractions')
                .setStyle(ButtonStyle.Danger)
        )
    );

    if (showResetConfirm) {
        components.push(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(MANAGE_USER_INFRACTIONS_RESET_CONFIRM_ID)
                    .setLabel('Yes, Reset')
                    .setStyle(ButtonStyle.Danger),
                new ButtonBuilder()
                    .setCustomId(MANAGE_USER_INFRACTIONS_RESET_CANCEL_ID)
                    .setLabel('No, Cancel')
                    .setStyle(ButtonStyle.Secondary)
            )
        );
    }

    return {
        content: notice || null,
        embeds: [embed],
        components
    };
}

function buildModstatsManagePayload(client, guildId, selectedUserId, notice) {
    const userOverrides = selectedUserId
        ? (client.modStatsOverrides?.get(guildId)?.get(selectedUserId) || {})
        : null;

    // Calculate actual modstats from logs for each time period (count actions PERFORMED by this user)
    let stats7d = null, stats30d = null, statsAll = null;
    if (selectedUserId) {
        const logs = client.modLogs?.get(guildId) || [];
        const userLogs = logs.filter(log => log.source !== 'trello_blacklist' && String(log.moderatorId) === String(selectedUserId));
        
        const MS_7D  = 7  * 24 * 60 * 60 * 1000;
        const MS_30D = 30 * 24 * 60 * 60 * 1000;
        const now = Date.now();

        // 7 days
        const logs7d = userLogs.filter(log => {
            const ts = new Date(log.timestamp).getTime();
            return !isNaN(ts) && now - ts <= MS_7D;
        });
        const logs7dStats = {
            mutes: logs7d.filter(log => log.action === 'Mute').length,
            bans: logs7d.filter(log => log.action === 'Ban' || log.action === 'Temp Ban').length,
            kicks: logs7d.filter(log => log.action === 'Kick').length,
            warns: logs7d.filter(log => log.action === 'Warn').length
        };
        stats7d = require('./modstats').getDiscordModstatsCounts(client, guildId, selectedUserId, '7d');

        // 30 days
        const logs30d = userLogs.filter(log => {
            const ts = new Date(log.timestamp).getTime();
            return !isNaN(ts) && now - ts <= MS_30D;
        });
        const logs30dStats = {
            mutes: logs30d.filter(log => log.action === 'Mute').length,
            bans: logs30d.filter(log => log.action === 'Ban' || log.action === 'Temp Ban').length,
            kicks: logs30d.filter(log => log.action === 'Kick').length,
            warns: logs30d.filter(log => log.action === 'Warn').length
        };
        stats30d = require('./modstats').getDiscordModstatsCounts(client, guildId, selectedUserId, '30d');

        // All time
        const logsAllStats = {
            mutes: userLogs.filter(log => log.action === 'Mute').length,
            bans: userLogs.filter(log => log.action === 'Ban' || log.action === 'Temp Ban').length,
            kicks: userLogs.filter(log => log.action === 'Kick').length,
            warns: userLogs.filter(log => log.action === 'Warn').length
        };
        statsAll = require('./modstats').getDiscordModstatsCounts(client, guildId, selectedUserId);
    }

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Modstats')
        .setDescription('Edit moderation statistics for a user, reset a user\'s stats, or reset all stats in the server.')
        .setTimestamp();

    const components = [buildPanelSelectRow(MANAGE_PANEL_MODSTATS)];

    if (!selectedUserId) {
        embed.addFields({
            name: 'Select a User',
            value: 'Pick a user below to edit their moderation statistics.',
            inline: false
        });

        components.push(
            new ActionRowBuilder().addComponents(
                new UserSelectMenuBuilder()
                    .setCustomId(MANAGE_MODSTATS_USER_SELECT_ID)
                    .setPlaceholder('Select a user to manage modstats')
                    .setMinValues(1)
                    .setMaxValues(1)
            )
        );

        components.push(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(MANAGE_MODSTATS_RESET_ALL_ID)
                    .setLabel('Reset All Modstats in Server')
                    .setStyle(ButtonStyle.Danger)
            )
        );
    } else {
        embed.addFields(
            { name: 'Selected User', value: `<@${selectedUserId}>\nID: ${selectedUserId}`, inline: false },
            { name: 'Last 7 Days', value: `Mutes: ${stats7d.mutes} | Bans: ${stats7d.bans} | Kicks: ${stats7d.kicks} | Warns: ${stats7d.warns}`, inline: false },
            { name: 'Last 30 Days', value: `Mutes: ${stats30d.mutes} | Bans: ${stats30d.bans} | Kicks: ${stats30d.kicks} | Warns: ${stats30d.warns}`, inline: false },
            { name: 'All Time', value: `Mutes: ${statsAll.mutes} | Bans: ${statsAll.bans} | Kicks: ${statsAll.kicks} | Warns: ${statsAll.warns}`, inline: false }
        );

        components.push(
            new ActionRowBuilder().addComponents(
                new UserSelectMenuBuilder()
                    .setCustomId(MANAGE_MODSTATS_USER_SELECT_ID)
                    .setPlaceholder('Select a different user')
                    .setMinValues(1)
                    .setMaxValues(1)
            )
        );

        components.push(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`${MANAGE_MODSTATS_EDIT_PREFIX}${selectedUserId}`)
                    .setLabel('Edit Stats')
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setCustomId(`${MANAGE_MODSTATS_RESET_USER_PREFIX}${selectedUserId}`)
                    .setLabel('Reset This User')
                    .setStyle(ButtonStyle.Danger)
            )
        );

        components.push(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(MANAGE_MODSTATS_RESET_ALL_ID)
                    .setLabel('Reset All Modstats in Server')
                    .setStyle(ButtonStyle.Danger)
            )
        );
    }

    return {
        content: notice || null,
        embeds: [embed],
        components
    };
}

function createZeroModstatsOverride() {
    const zeroStats = { mutes: 0, bans: 0, kicks: 0, warns: 0, resetAt: new Date().toISOString() };
    return {
        '7d': { ...zeroStats },
        '30d': { ...zeroStats },
        all: { ...zeroStats }
    };
}

function getGuildModeratorIds(client, guildId) {
    const ids = new Set(client.manualModerators || []);
    for (const entry of client.modLogs?.get(guildId) || []) {
        const moderatorId = String(entry.moderatorId || '').trim();
        if (moderatorId) ids.add(moderatorId);
    }
    return ids;
}

function buildRevokedInvitesPayload(client, guildId, selectedEntryId, notice) {
    const entries = typeof client.getRevokedInvites === 'function'
        ? client.getRevokedInvites(guildId)
        : [];
    const selected = selectedEntryId
        ? entries.find(entry => entry.id === selectedEntryId)
        : null;

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Revoked Invites')
        .setDescription('View revoked invite history. Remove single entries or clear the whole history.')
        .setTimestamp();

    if (!entries.length) {
        embed.addFields({ name: 'History', value: 'No revoked invites recorded yet.', inline: false });
    } else {
        const lines = entries.slice(0, 10).map((entry, index) => {
            const when = entry.revokedAt ? `<t:${Math.floor(new Date(entry.revokedAt).getTime() / 1000)}:R>` : 'Unknown time';
            const by = entry.revokedById ? `<@${entry.revokedById}>` : (entry.revokedByTag || 'Unknown admin');
            return `${index + 1}. \`${entry.code}\` - by ${by} - ${when}`;
        });

        embed.addFields({ name: 'Recent Revoked Invites', value: lines.join('\n'), inline: false });
    }

    if (selected) {
        embed.addFields({
            name: 'Selected Entry',
            value: [
                `Code: \`${selected.code}\``,
                `Revoked By: ${selected.revokedById ? `<@${selected.revokedById}>` : (selected.revokedByTag || 'Unknown')}`,
                `Inviter: ${selected.inviterId ? `<@${selected.inviterId}>` : (selected.inviterTag || 'Unknown')}`,
                `Uses At Revoke: ${Number(selected.usesAtRevoke || 0)}`,
                selected.revokedAt ? `Revoked At: <t:${Math.floor(new Date(selected.revokedAt).getTime() / 1000)}:F>` : null
            ].filter(Boolean).join('\n'),
            inline: false
        });
    }

    const components = [buildPanelSelectRow(MANAGE_PANEL_REVOKED_INVITES)];

    if (entries.length) {
        components.push(
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(MANAGE_REVOKED_INVITE_SELECT_ID)
                    .setPlaceholder('Select a revoked invite entry')
                    .setMinValues(1)
                    .setMaxValues(1)
                    .addOptions(entries.slice(0, 25).map((entry) => ({
                        label: String(entry.code || 'unknown').slice(0, 100),
                        value: entry.id,
                        description: `By ${entry.revokedByTag || entry.revokedById || 'Unknown'} | Uses ${Number(entry.usesAtRevoke || 0)}`.slice(0, 100),
                        default: entry.id === selectedEntryId
                    })))
            )
        );

        components.push(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(selected ? `${MANAGE_REVOKED_INVITE_REMOVE_PREFIX}${selected.id}` : `${MANAGE_REVOKED_INVITE_REMOVE_PREFIX}none`)
                    .setLabel('Remove Selected')
                    .setStyle(ButtonStyle.Danger)
                    .setDisabled(!selected),
                new ButtonBuilder()
                    .setCustomId(MANAGE_REVOKED_INVITES_CLEAR_ID)
                    .setLabel('Clear All')
                    .setStyle(ButtonStyle.Secondary)
            )
        );
    }

    return {
        content: notice || null,
        embeds: [embed],
        components
    };
}

const AUTOMOD_TYPE_ORDER = [
    'forum_automod',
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
    'emoji_spam',
    'anti_links',
    'keyword'
];

const AUTOMOD_TYPE_LABELS = {
    forum_automod: 'Forum Automod',
    mentions_cooldown: 'Mentions Cooldown',
    reaction_cooldown: 'Reaction Cooldown',
    blacklisted_emojis: 'Blacklisted Reactions',
    masked_links: 'Masked Links',
    invite_links: 'Invite Links',
    fast_message_spam: 'Fast Message Spam',
    anti_newline: 'Anti Newline',
    character_count: 'Character Count',
    zalgo_text: 'Zalgo Text',
    word_blacklist: 'Word Blacklist',
    emoji_spam: 'Emoji Spam',
    anti_links: 'Anti Links',
    keyword: 'Keyword Trigger'
};

const AUTOMOD_ACTION_ORDER = ['delete', 'delete_warn', 'timeout', 'kick', 'ban'];
const AUTOMOD_ACTION_LABELS = {
    delete: 'Delete',
    delete_warn: 'Warn + Delete',
    timeout: 'Instant Mute',
    kick: 'Kick',
    ban: 'Ban'
};

const AUTOMOD_ACTION_PRESETS = [
    ['delete'],
    ['delete', 'delete_warn'],
    ['delete', 'timeout'],
    ['delete', 'kick'],
    ['delete', 'ban'],
    ['delete', 'delete_warn', 'timeout']
];

function normalizeAutomodActions(rawActions, fallbackAction = 'delete') {
    const source = Array.isArray(rawActions) ? rawActions : [rawActions || fallbackAction];
    const normalized = [...new Set(source
        .map(value => String(value || '').trim().toLowerCase())
        .filter(value => AUTOMOD_ACTION_ORDER.includes(value)))];

    return normalized.length ? normalized : ['delete'];
}

function parseAutomodActionsInput(text) {
    const rawTokens = String(text || '')
        .split(/[,+]/g)
        .map(v => v.trim().toLowerCase())
        .filter(Boolean);

    if (!rawTokens.length) {
        return { actions: ['delete'], invalid: [] };
    }

    const invalid = rawTokens.filter(token => !AUTOMOD_ACTION_ORDER.includes(token));
    const actions = normalizeAutomodActions(rawTokens);
    return { actions, invalid };
}

function formatAutomodActions(actions) {
    return normalizeAutomodActions(actions)
        .map(action => AUTOMOD_ACTION_LABELS[action] || action)
        .join(' + ');
}

function getAutomodDraftKey(guildId, userId) {
    return `${guildId}:${userId}`;
}

function getDefaultCustomForType(type) {
    switch (type) {
    case 'mentions_cooldown':
        return { maxMentions: 6, windowSeconds: 30 };
    case 'reaction_cooldown':
        return { maxDifferentMessages: 5, windowSeconds: 10, cooldownSeconds: 30 };
    case 'blacklisted_emojis':
        return { blacklistedEmojis: [] };
    case 'fast_message_spam':
        return { maxMessages: 8, windowSeconds: 5 };
    case 'anti_newline':
        return { maxNewlines: 7 };
    case 'character_count':
        return { maxCharacters: 350 };
    case 'emoji_spam':
        return { maxEmojis: 6 };
    case 'word_blacklist':
        return { bannedWordsWildcard: [], bannedWordsExact: [] };
    case 'anti_links':
        return { deleteAllLinks: true, allowedLinks: [] };
    case 'invite_links':
        return { allowedInvites: [] };
    default:
        return {};
    }
}

function sanitizeCustomByType(type, customInput) {
    const defaults = getDefaultCustomForType(type);
    const custom = { ...(customInput && typeof customInput === 'object' ? customInput : {}) };

    if (type === 'mentions_cooldown') {
        return {
            maxMentions: Math.max(1, Number(custom.maxMentions) || defaults.maxMentions),
            windowSeconds: Math.max(1, Number(custom.windowSeconds) || defaults.windowSeconds)
        };
    }

    if (type === 'reaction_cooldown') {
        const maxDifferentMessagesRaw = custom.maxDifferentMessages ?? custom.maxReactions;
        return {
            maxDifferentMessages: Math.max(1, Number(maxDifferentMessagesRaw) || defaults.maxDifferentMessages),
            windowSeconds: Math.max(1, Number(custom.windowSeconds) || defaults.windowSeconds),
            cooldownSeconds: Math.max(1, Number(custom.cooldownSeconds) || defaults.cooldownSeconds)
        };
    }

    if (type === 'blacklisted_emojis') {
        const blacklistedEmojis = Array.isArray(custom.blacklistedEmojis)
            ? custom.blacklistedEmojis.map(String).map(value => value.trim()).filter(Boolean)
            : [];
        return {
            blacklistedEmojis
        };
    }

    if (type === 'fast_message_spam') {
        return {
            maxMessages: Math.max(2, Number(custom.maxMessages) || defaults.maxMessages),
            windowSeconds: Math.max(1, Number(custom.windowSeconds) || defaults.windowSeconds)
        };
    }

    if (type === 'anti_newline') {
        return {
            maxNewlines: Math.max(1, Number(custom.maxNewlines) || defaults.maxNewlines)
        };
    }

    if (type === 'character_count') {
        return {
            maxCharacters: Math.max(25, Number(custom.maxCharacters) || defaults.maxCharacters)
        };
    }

    if (type === 'emoji_spam') {
        return {
            maxEmojis: Math.max(1, Number(custom.maxEmojis) || defaults.maxEmojis)
        };
    }

    if (type === 'word_blacklist') {
        return {
            bannedWordsWildcard: Array.isArray(custom.bannedWordsWildcard) ? custom.bannedWordsWildcard.map(String).map(v => v.trim()).filter(Boolean) : [],
            bannedWordsExact: Array.isArray(custom.bannedWordsExact) ? custom.bannedWordsExact.map(String).map(v => v.trim()).filter(Boolean) : []
        };
    }

    if (type === 'anti_links') {
        return {
            deleteAllLinks: custom.deleteAllLinks !== false,
            allowedLinks: Array.isArray(custom.allowedLinks) ? custom.allowedLinks.map(String).map(v => v.trim()).filter(Boolean) : []
        };
    }

    if (type === 'invite_links') {
        return {
            allowedInvites: Array.isArray(custom.allowedInvites) ? custom.allowedInvites.map(String).map(v => v.trim()).filter(Boolean) : []
        };
    }

    return defaults;
}

function buildAutomodDraftFromRule(rule, userId) {
    const type = AUTOMOD_TYPE_ORDER.includes(rule?.type) ? rule.type : 'keyword';
    const actions = type === 'forum_automod' ? ['delete'] : normalizeAutomodActions(rule?.actions, rule?.action);
    return {
        id: String(rule?.id || `am_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`),
        name: String(rule?.name || AUTOMOD_TYPE_LABELS[type] || 'AutoMod Rule').trim(),
        type,
        trigger: String(rule?.trigger || '').trim(),
        matchType: rule?.matchType === 'exact' ? 'exact' : 'contains',
        actions,
        action: actions[0],
        timeoutDuration: String(rule?.timeoutDuration || '10m').trim() || '10m',
        enabled: rule?.enabled !== false,
        ignoreAdmins: rule?.ignoreAdmins !== false,
        allowedChannelIds: Array.isArray(rule?.allowedChannelIds) ? [...rule.allowedChannelIds] : [],
        ignoredChannelIds: Array.isArray(rule?.ignoredChannelIds) ? [...rule.ignoredChannelIds] : [],
        allowedRoleIds: Array.isArray(rule?.allowedRoleIds) ? [...rule.allowedRoleIds] : [],
        ignoredRoleIds: Array.isArray(rule?.ignoredRoleIds) ? [...rule.ignoredRoleIds] : [],
        allowedUserIds: Array.isArray(rule?.allowedUserIds) ? [...rule.allowedUserIds] : [],
        ignoredUserIds: Array.isArray(rule?.ignoredUserIds) ? [...rule.ignoredUserIds] : [],
        custom: sanitizeCustomByType(type, rule?.custom),
        logChannelId: String(rule?.logChannelId || '').trim(),
        customResponse: String(rule?.customResponse || '').trim(),
        createdBy: String(rule?.createdBy || userId || ''),
        createdAt: String(rule?.createdAt || new Date().toISOString())
    };
}

function normalizeEmojiKey(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    const customMatch = text.match(/^<a?:[^:>]+:(\d+)>$/);
    if (customMatch) return `custom:${customMatch[1]}`;
    const rawCustomId = text.match(/^\d{17,20}$/);
    if (rawCustomId) return `custom:${rawCustomId[0]}`;
    return `unicode:${text.replace(/\uFE0F/g, '')}`;
}

function getEmojiDisplayFromKey(key) {
    const text = String(key || '').trim();
    if (!text) return '';
    if (text.startsWith('custom:')) return `custom emoji ${text.slice('custom:'.length)}`;
    if (text.startsWith('unicode:')) return text.slice('unicode:'.length);
    return text;
}

function parseBlacklistedEmojiList(text) {
    return String(text || '')
        .split(/[\n,]+/g)
        .map(value => value.trim())
        .filter(Boolean);
}

function findUnsupportedEmojiShortcodes(values) {
    return values.filter((value) => /^:[a-z0-9_+-]+:$/i.test(String(value || '').trim()));
}

function buildBlacklistedEmojisManagePayload(client, guildId, selectedRuleId = null, notice = null) {
    const rules = client.getAutomodRules(guildId)
        .filter(rule => String(rule?.type || '').trim().toLowerCase() === 'blacklisted_emojis');
    const selected = rules.find(rule => rule.id === selectedRuleId) || null;

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Blacklisted Reactions')
        .setDescription('Create emoji reaction blacklists. Matching reactions are removed immediately.')
        .setTimestamp();

    if (!rules.length) {
        embed.addFields({
            name: 'No Blacklisted Reactions Yet',
            value: 'Create your first emoji blacklist rule below.',
            inline: false
        });
    } else {
        embed.addFields({
            name: 'Rules',
            value: rules.slice(0, 10).map((rule) => {
                const custom = sanitizeCustomByType('blacklisted_emojis', rule.custom);
                const blacklisted = Array.isArray(custom.blacklistedEmojis) && custom.blacklistedEmojis.length
                    ? custom.blacklistedEmojis.join(', ')
                    : 'None';
                return [
                    `**${truncate(rule.name || 'Blacklisted Reactions', 64)}**`,
                    `Emojis: ${truncate(blacklisted, 220)}`,
                    `Status: ${rule.enabled === false ? 'Disabled' : 'Enabled'}`
                ].join(' | ');
            }).join('\n\n') || 'No emoji blacklist rules found.',
            inline: false
        });
    }

    if (selected) {
        const custom = sanitizeCustomByType('blacklisted_emojis', selected.custom);
        const roleMentions = (ids) => ids.length ? ids.map(id => `<@&${id}>`).join(', ') : 'None';
        embed.addFields(
            { name: 'Selected Rule', value: `**${selected.name || 'Blacklisted Reactions'}**`, inline: true },
            { name: 'Enabled', value: selected.enabled === false ? 'No' : 'Yes', inline: true },
            { name: 'Blacklisted Reactions', value: Array.isArray(custom.blacklistedEmojis) && custom.blacklistedEmojis.length ? custom.blacklistedEmojis.join(', ') : 'None', inline: false },
            { name: 'Allowed Roles (Whitelist)', value: roleMentions(Array.isArray(selected.allowedRoleIds) ? selected.allowedRoleIds : []), inline: false },
            { name: 'Ignored Roles', value: roleMentions(Array.isArray(selected.ignoredRoleIds) ? selected.ignoredRoleIds : []), inline: false }
        );
    }

    const options = rules.slice(0, 25).map((rule) => ({
        label: truncate(rule.name || 'Blacklisted Reactions', 100),
        value: rule.id,
        description: `${rule.enabled === false ? 'Disabled' : 'Enabled'} rule`.slice(0, 100),
        default: rule.id === selectedRuleId
    }));

    const components = [buildPanelSelectRow(MANAGE_PANEL_BLACKLISTED_EMOJIS)];
    if (options.length) {
        components.push(
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(MANAGE_BLACKLISTED_EMOJIS_SELECT_ID)
                    .setPlaceholder('Select a blacklist rule')
                    .addOptions(options)
            )
        );
    }

    components.push(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(MANAGE_BLACKLISTED_EMOJIS_CREATE_ID).setLabel('Create New').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(selected ? `${MANAGE_BLACKLISTED_EMOJIS_EDIT_PREFIX}${selected.id}` : `${MANAGE_BLACKLISTED_EMOJIS_EDIT_PREFIX}none`).setLabel('Edit Selected').setStyle(ButtonStyle.Primary).setDisabled(!selected),
            new ButtonBuilder().setCustomId(selected ? `${MANAGE_BLACKLISTED_EMOJIS_DELETE_PREFIX}${selected.id}` : `${MANAGE_BLACKLISTED_EMOJIS_DELETE_PREFIX}none`).setLabel('Delete Selected').setStyle(ButtonStyle.Danger).setDisabled(!selected),
            new ButtonBuilder().setCustomId(selected ? `${MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_PREFIX}${selected.id}` : `${MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_PREFIX}none`).setLabel('Role Filters').setStyle(ButtonStyle.Secondary).setDisabled(!selected)
        )
    );

    const payload = { embeds: [embed], components };
    if (notice) payload.content = String(notice);
    return payload;
}

function buildBlacklistedEmojisRoleFiltersPayload(rule, notice = null) {
    const allowedRoleIds = Array.isArray(rule?.allowedRoleIds) ? rule.allowedRoleIds.map(String) : [];
    const ignoredRoleIds = Array.isArray(rule?.ignoredRoleIds) ? rule.ignoredRoleIds.map(String) : [];
    const roleMentions = (ids) => ids.length ? ids.map(id => `<@&${id}>`).join(', ') : 'None';

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Blacklisted Reactions - Role Filters')
        .setDescription(`Configure role whitelist/ignore filters for **${truncate(rule?.name || 'Blacklisted Reactions', 80)}**.`)
        .addFields(
            { name: 'Allowed Roles (Whitelist)', value: roleMentions(allowedRoleIds), inline: false },
            { name: 'Ignored Roles', value: roleMentions(ignoredRoleIds), inline: false }
        )
        .setTimestamp();

    const allowedRolesMenu = new RoleSelectMenuBuilder()
        .setCustomId(`${MANAGE_BLACKLISTED_EMOJIS_ALLOWED_ROLES_PREFIX}${rule.id}`)
        .setPlaceholder('Allowed Roles')
        .setMinValues(0)
        .setMaxValues(25);
    if (allowedRoleIds.length) {
        allowedRolesMenu.setDefaultRoles(allowedRoleIds.slice(0, 25));
    }

    const ignoredRolesMenu = new RoleSelectMenuBuilder()
        .setCustomId(`${MANAGE_BLACKLISTED_EMOJIS_IGNORED_ROLES_PREFIX}${rule.id}`)
        .setPlaceholder('Ignored Roles')
        .setMinValues(0)
        .setMaxValues(25);
    if (ignoredRoleIds.length) {
        ignoredRolesMenu.setDefaultRoles(ignoredRoleIds.slice(0, 25));
    }

    const payload = {
        embeds: [embed],
        components: [
            new ActionRowBuilder().addComponents(allowedRolesMenu),
            new ActionRowBuilder().addComponents(ignoredRolesMenu),
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`${MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_BACK_PREFIX}${rule.id}`)
                    .setLabel('Back')
                    .setStyle(ButtonStyle.Secondary)
            )
        ]
    };

    if (notice) payload.content = String(notice);
    return payload;
}

function buildBlacklistedEmojisModal(rule = null) {
    const modal = new ModalBuilder()
        .setCustomId(`${MANAGE_BLACKLISTED_EMOJIS_MODAL_PREFIX}${String(rule?.id || 'new')}`)
        .setTitle(rule ? 'Edit Blacklisted Reactions' : 'Create Blacklisted Reactions');

    const nameInput = new TextInputBuilder()
        .setCustomId(MODAL_BLACKLISTED_EMOJIS_NAME_INPUT_ID)
        .setLabel('Rule Name')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue(String(rule?.name || 'Blacklisted Reactions').slice(0, 100));

    const rawEmojiValue = Array.isArray(rule?.custom?.blacklistedEmojis)
        ? rule.custom.blacklistedEmojis.join('\n').slice(0, 4000)
        : '';

    const emojisInput = new TextInputBuilder()
        .setCustomId(MODAL_BLACKLISTED_EMOJIS_LIST_INPUT_ID)
        .setLabel('Blacklisted Reactions (comma/newline)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true);

    if (rawEmojiValue) {
        emojisInput.setValue(rawEmojiValue);
    }

    modal.addComponents(
        new ActionRowBuilder().addComponents(nameInput),
        new ActionRowBuilder().addComponents(emojisInput)
    );

    return modal;
}

function createDefaultAutomodDraft(userId) {
    return buildAutomodDraftFromRule({
        type: 'mentions_cooldown',
        actions: ['delete', 'delete_warn'],
        name: 'Mentions Cooldown'
    }, userId);
}

function formatAutomodCustom(type, custom = {}) {
    const value = sanitizeCustomByType(type, custom);
    if (type === 'mentions_cooldown') return `Max Mentions: ${value.maxMentions}\nWindow: ${value.windowSeconds}s`;
    if (type === 'reaction_cooldown') return `Max Different Messages: ${value.maxDifferentMessages}\nWindow: ${value.windowSeconds}s\nCooldown: ${value.cooldownSeconds}s`;
    if (type === 'blacklisted_emojis') {
        const blocked = Array.isArray(value.blacklistedEmojis) && value.blacklistedEmojis.length
            ? value.blacklistedEmojis.join(', ')
            : 'None';
        return `Blocked Emojis: ${truncate(blocked, 300)}`;
    }
    if (type === 'fast_message_spam') return `Max Messages: ${value.maxMessages}\nWindow: ${value.windowSeconds}s`;
    if (type === 'anti_newline') return `Max Newlines: ${value.maxNewlines}`;
    if (type === 'character_count') return `Max Characters: ${value.maxCharacters}`;
    if (type === 'emoji_spam') return `Max Emojis: ${value.maxEmojis}`;
    if (type === 'word_blacklist') {
        const wildcard = value.bannedWordsWildcard?.length ? value.bannedWordsWildcard.join(', ') : 'None';
        const exact = value.bannedWordsExact?.length ? value.bannedWordsExact.join(', ') : 'None';
        return `Wildcard Words: ${truncate(wildcard, 250)}\nExact Words: ${truncate(exact, 250)}`;
    }
    if (type === 'anti_links') {
        const allow = value.allowedLinks?.length ? value.allowedLinks.join(', ') : 'None';
        return `Mode: ${value.deleteAllLinks ? 'Delete all links' : 'Delete disallowed links only'}\nAllowlist: ${truncate(allow, 250)}`;
    }
    if (type === 'invite_links') {
        const allow = value.allowedInvites?.length ? value.allowedInvites.join(', ') : 'None';
        return `Allowed Invites: ${truncate(allow, 250)}`;
    }
    return 'No extra settings.';
}

function getAutomodCustomHint(type) {
    if (type === 'mentions_cooldown') return 'maxMentions=6\nwindowSeconds=30';
    if (type === 'reaction_cooldown') return 'maxDifferentMessages=5\nwindowSeconds=10\ncooldownSeconds=30';
    if (type === 'blacklisted_emojis') return 'blacklistedEmojis=😀, <:custom_emoji:123456789012345678>'; 
    if (type === 'fast_message_spam') return 'maxMessages=8\nwindowSeconds=5';
    if (type === 'anti_newline') return 'maxNewlines=7';
    if (type === 'character_count') return 'maxCharacters=350';
    if (type === 'emoji_spam') return 'maxEmojis=6';
    if (type === 'word_blacklist') return 'bannedWordsWildcard=paypal, /discord.gg\nbannedWordsExact=paypal, bio';
    if (type === 'anti_links') return 'deleteAllLinks=true\nallowedLinks=https://youtube.com, https://roblox.com';
    if (type === 'invite_links') return 'allowedInvites=myserver, discord.gg/myserver';
    return 'No custom keys for this rule type.';
}

function parsePositiveIntInput(value, fieldLabel, min = 1) {
    const parsed = Number(String(value || '').trim());
    if (!Number.isFinite(parsed) || parsed < min) {
        return { value: null, error: `${fieldLabel} must be a number >= ${min}.` };
    }
    return { value: Math.floor(parsed), error: null };
}

function formatAutomodRuleSummary(rule, idx) {
    const typeLabel = AUTOMOD_TYPE_LABELS[rule.type] || rule.type || 'Unknown';
    const actionLabel = rule.type === 'forum_automod' ? 'Delete post + restrict posting' : formatAutomodActions(rule.actions || rule.action);
    return `${idx + 1}. ${rule.name || typeLabel}\n${typeLabel} | ${actionLabel} | ${rule.enabled === false ? 'Disabled' : 'Enabled'}`;
}

function buildAutomodListPayload(client, guildId, selectedRuleId, notice, requestedPage) {
    const rules = client.getAutomodRules(guildId);
    const selected = rules.find(rule => rule.id === selectedRuleId) || null;
    const pageCount = Math.max(1, Math.ceil(rules.length / AUTOMOD_PAGE_SIZE));
    const selectedIndex = selected ? rules.findIndex(rule => rule.id === selected.id) : -1;
    const page = Math.max(0, Math.min(pageCount - 1, Number.isSafeInteger(requestedPage)
        ? requestedPage : selectedIndex >= 0 ? Math.floor(selectedIndex / AUTOMOD_PAGE_SIZE) : 0));
    const start = page * AUTOMOD_PAGE_SIZE;
    const pageRules = rules.slice(start, start + AUTOMOD_PAGE_SIZE);

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Automod')
        .setDescription('Build highly customizable automod rules with per-rule actions, thresholds, and permission filters.')
        .setTimestamp();

    if (!rules.length) {
        embed.addFields({
            name: 'No Rules Yet',
            value: 'Create your first automod rule below.',
            inline: false
        });
    } else {
        embed.addFields({
            name: `Rules (Page ${page + 1}/${pageCount})`,
            value: pageRules.map((rule, index) => formatAutomodRuleSummary(rule, start + index).slice(0, 100)).join('\n\n'),
            inline: false
        });

        if (selected) {
            embed.addFields({
                name: 'Selected Rule',
                value: [
                    `Name: ${selected.name || (AUTOMOD_TYPE_LABELS[selected.type] || selected.type)}`,
                    `Type: ${AUTOMOD_TYPE_LABELS[selected.type] || selected.type}`,
                    `Actions: ${selected.type === 'forum_automod' ? 'Delete post + restrict posting' : formatAutomodActions(selected.actions || selected.action)}`,
                    `Enabled: ${selected.enabled === false ? 'No' : 'Yes'}`
                ].join('\n'),
                inline: false
            });
        }
    }

    const components = [buildPanelSelectRow(MANAGE_PANEL_AUTOMOD)];

    if (rules.length) {
        components.push(
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(MANAGE_AUTOMOD_RULE_SELECT_ID)
                    .setPlaceholder('Select an automod rule to edit')
                    .setMinValues(1)
                    .setMaxValues(1)
                    .addOptions(pageRules.map((rule) => ({
                        label: String(rule.name || (AUTOMOD_TYPE_LABELS[rule.type] || rule.type)).slice(0, 100),
                        value: rule.id,
                        description: `${AUTOMOD_TYPE_LABELS[rule.type] || rule.type} | ${rule.enabled === false ? 'Disabled' : 'Enabled'}`.slice(0, 100),
                        default: rule.id === selectedRuleId
                    })))
            )
        );
    }

    components.push(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(MANAGE_AUTOMOD_CREATE_ID)
                .setLabel('Create New')
                .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
                .setCustomId(MANAGE_FORUM_AUTOMOD_CREATE_ID)
                .setLabel('Forum Automod')
                .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
                .setCustomId(selected ? `${MANAGE_AUTOMOD_EDIT_PREFIX}${selected.id}` : `${MANAGE_AUTOMOD_EDIT_PREFIX}none`)
                .setLabel('Edit Selected')
                .setStyle(ButtonStyle.Primary)
                .setDisabled(!selected),
            new ButtonBuilder()
                .setCustomId(selected ? `${MANAGE_AUTOMOD_DELETE_PREFIX}${selected.id}` : `${MANAGE_AUTOMOD_DELETE_PREFIX}none`)
                .setLabel('Delete Selected')
                .setStyle(ButtonStyle.Danger)
                .setDisabled(!selected)
        )
    );

    if (pageCount > 1) {
        components.push(new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`${MANAGE_AUTOMOD_PAGE_PREFIX}${page - 1}`)
                .setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
            new ButtonBuilder().setCustomId(`${MANAGE_AUTOMOD_PAGE_PREFIX}${page + 1}`)
                .setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(page === pageCount - 1)
        ));
    }

    return {
        content: notice || null,
        embeds: [embed],
        components
    };
}

function buildAutomodUserFiltersPayload(draft) {
    const userMentions = (ids) => ids.length ? ids.map(id => `<@${id}>`).join(', ') : 'None';
    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Automod Rule - User Filters')
        .setDescription('Configure allowed or ignored users for this automod rule.')
        .addFields(
            { name: 'Allowed Users', value: userMentions(draft.allowedUserIds), inline: false },
            { name: 'Ignored Users', value: userMentions(draft.ignoredUserIds), inline: false }
        );

    const allowedUsersMenu = new UserSelectMenuBuilder()
        .setCustomId(MANAGE_AUTOMOD_DRAFT_ALLOWED_USERS_ID)
        .setPlaceholder('Allowed Users')
        .setMinValues(0)
        .setMaxValues(25);
    if (typeof allowedUsersMenu.setDefaultUsers === 'function' && draft.allowedUserIds.length) {
        allowedUsersMenu.setDefaultUsers(draft.allowedUserIds.slice(0, 25));
    }

    const ignoredUsersMenu = new UserSelectMenuBuilder()
        .setCustomId(MANAGE_AUTOMOD_DRAFT_IGNORED_USERS_ID)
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
            new ActionRowBuilder().addComponents(ignoredUsersMenu),
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(MANAGE_AUTOMOD_DRAFT_BACK_ID)
                    .setLabel('Back')
                    .setStyle(ButtonStyle.Secondary)
            )
        ]
    };
}

const MANAGE_AUTOMOD_DRAFT_BACK_ID = 'manage_automod_draft_back';

function buildAutomodRoleFiltersPayload(draft) {
    const roleMentions = (ids) => ids.length ? ids.map(id => `<@&${id}>`).join(', ') : 'None';
    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Automod Rule - Role Filters')
        .setDescription('Configure allowed or ignored roles for this automod rule.')
        .addFields(
            { name: 'Allowed Roles', value: roleMentions(draft.allowedRoleIds), inline: false },
            { name: 'Ignored Roles', value: roleMentions(draft.ignoredRoleIds), inline: false }
        );

    const allowedRolesMenu = new RoleSelectMenuBuilder()
        .setCustomId(MANAGE_AUTOMOD_DRAFT_ALLOWED_ROLES_ID)
        .setPlaceholder('Allowed Roles')
        .setMinValues(0)
        .setMaxValues(25);
    if (draft.allowedRoleIds.length) {
        allowedRolesMenu.setDefaultRoles(draft.allowedRoleIds.slice(0, 25));
    }

    const ignoredRolesMenu = new RoleSelectMenuBuilder()
        .setCustomId(MANAGE_AUTOMOD_DRAFT_IGNORED_ROLES_ID)
        .setPlaceholder('Ignored Roles')
        .setMinValues(0)
        .setMaxValues(25);
    if (draft.ignoredRoleIds.length) {
        ignoredRolesMenu.setDefaultRoles(draft.ignoredRoleIds.slice(0, 25));
    }

    return {
        embeds: [embed],
        components: [
            new ActionRowBuilder().addComponents(allowedRolesMenu),
            new ActionRowBuilder().addComponents(ignoredRolesMenu),
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(MANAGE_AUTOMOD_DRAFT_BACK_ID)
                    .setLabel('Back')
                    .setStyle(ButtonStyle.Secondary)
            )
        ]
    };
}

function buildAutomodDraftPayload(draft, notice) {
    const channelMentions = (ids) => ids.length ? ids.map(id => `<#${id}>`).join(', ') : 'None';
    const roleMentions = (ids) => ids.length ? ids.map(id => `<@&${id}>`).join(', ') : 'None';
    const userMentions = (ids) => ids.length ? ids.map(id => `<@${id}>`).join(', ') : 'None';
    const typeLabel = AUTOMOD_TYPE_LABELS[draft.type] || draft.type;
    const actionLabel = draft.type === 'forum_automod' ? 'Delete post + restrict posting' : formatAutomodActions(draft.actions);

    const embed = new EmbedBuilder()
        .setColor(0x000000)
        .setTitle('Manage Panel - Automod Rule Editor')
        .setDescription(draft.type === 'forum_automod'
            ? `New titles in <#${FORUM_ID}> and <#${TBD_FORUM_ID}> matching any listed whole word trigger post deletion and a posting restriction. Administrators are always exempt.`
            : 'Fine-tune this rule, then press Save.')
        .addFields(
            { name: 'Name', value: draft.name || typeLabel, inline: false },
            { name: 'Rule Type', value: typeLabel, inline: true },
            { name: 'Actions', value: actionLabel, inline: true },
            { name: 'Enabled', value: draft.enabled ? 'Yes' : 'No', inline: true },
            { name: 'Match', value: draft.type === 'forum_automod' ? 'Whole words' : (draft.matchType === 'exact' ? 'Exact' : 'Contains'), inline: true },
            { name: 'Ignore Admins', value: draft.ignoreAdmins ? 'Yes' : 'No', inline: true },
            { name: 'Trigger / Pattern', value: draft.trigger || 'None', inline: false },
            { name: 'Timeout Duration', value: draft.timeoutDuration || '10m', inline: true },
            { name: 'Custom Settings', value: formatAutomodCustom(draft.type, draft.custom), inline: false },
            { name: 'Log Channel', value: draft.logChannelId ? `<#${draft.logChannelId}>` : 'None', inline: true },
            { name: 'Custom Response', value: draft.customResponse || 'None', inline: true },
            { name: 'Allowed Channels', value: channelMentions(draft.allowedChannelIds), inline: false },
            { name: 'Ignored Channels', value: channelMentions(draft.ignoredChannelIds), inline: false },
            { name: 'Allowed Roles', value: roleMentions(draft.allowedRoleIds), inline: false },
            { name: 'Ignored Roles', value: roleMentions(draft.ignoredRoleIds), inline: false },
            { name: 'Allowed Users', value: userMentions(draft.allowedUserIds), inline: false },
            { name: 'Ignored Users', value: userMentions(draft.ignoredUserIds), inline: false }
        )
        .setTimestamp();

    const allowedChannelsMenu = new ChannelSelectMenuBuilder()
        .setCustomId(MANAGE_AUTOMOD_DRAFT_ALLOWED_CHANNELS_ID)
        .setPlaceholder('Allowed Channels')
        .setMinValues(0)
        .setMaxValues(25);
    if (typeof allowedChannelsMenu.setDefaultChannels === 'function' && draft.allowedChannelIds.length) {
        allowedChannelsMenu.setDefaultChannels(draft.allowedChannelIds.slice(0, 25));
    }

    const ignoredChannelsMenu = new ChannelSelectMenuBuilder()
        .setCustomId(MANAGE_AUTOMOD_DRAFT_IGNORED_CHANNELS_ID)
        .setPlaceholder('Ignored Channels')
        .setMinValues(0)
        .setMaxValues(25);
    if (typeof ignoredChannelsMenu.setDefaultChannels === 'function' && draft.ignoredChannelIds.length) {
        ignoredChannelsMenu.setDefaultChannels(draft.ignoredChannelIds.slice(0, 25));
    }

    const logChannelMenu = new ChannelSelectMenuBuilder()
        .setCustomId(MANAGE_AUTOMOD_DRAFT_LOG_CHANNEL_ID)
        .setPlaceholder('Log Channel (optional)')
        .setMinValues(0)
        .setMaxValues(1);
    if (typeof logChannelMenu.setDefaultChannels === 'function' && draft.logChannelId) {
        logChannelMenu.setDefaultChannels([draft.logChannelId]);
    }

    const primaryRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_TYPE_ID)
            .setLabel(`Type: ${typeLabel}`.slice(0, 80))
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(draft.type === 'forum_automod'),
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_ACTION_ID)
            .setLabel(`Actions: ${actionLabel}`.slice(0, 80))
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(draft.type === 'forum_automod'),
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_MATCH_ID)
            .setLabel(draft.type === 'forum_automod' ? 'Match: Whole words' : `Match: ${draft.matchType === 'exact' ? 'Exact' : 'Contains'}`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(draft.type === 'forum_automod'),
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_ENABLED_ID)
            .setLabel(draft.enabled ? 'Disable' : 'Enable')
            .setStyle(draft.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_IGNORE_ADMINS_ID)
            .setLabel(`Ignore Admins: ${draft.ignoreAdmins ? 'On' : 'Off'}`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(draft.type === 'forum_automod')
    );

    const secondaryRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_FIELD_ID)
            .setLabel('Field')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_CUSTOM_ID)
            .setLabel('Custom')
            .setStyle(ButtonStyle.Primary)
            .setDisabled(draft.type === 'forum_automod'),
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_ROLES_ID)
            .setLabel('Roles')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_USERS_ID)
            .setLabel('Users')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(MANAGE_AUTOMOD_DRAFT_SAVE_ID)
            .setLabel('Save')
            .setStyle(ButtonStyle.Success)
    );

    return {
        content: notice || null,
        embeds: [embed],
        components: [
            new ActionRowBuilder().addComponents(allowedChannelsMenu),
            new ActionRowBuilder().addComponents(ignoredChannelsMenu),
            new ActionRowBuilder().addComponents(logChannelMenu),
            primaryRow,
            secondaryRow
        ]
    };
}

function parseAutomodCustomInput(text, draftType, currentCustom) {
    const out = { ...(currentCustom || {}) };
    const errors = [];
    const lines = String(text || '').split(/\r?\n/).map(v => v.trim()).filter(Boolean);

    for (const line of lines) {
        const sep = line.indexOf('=');
        if (sep === -1) {
            errors.push(`Invalid custom line: ${line}`);
            continue;
        }
        const key = line.slice(0, sep).trim();
        const value = line.slice(sep + 1).trim();
        if (!key) continue;

        if (['maxMentions', 'windowSeconds', 'maxMessages', 'maxNewlines', 'maxCharacters', 'maxEmojis'].includes(key)) {
            const n = Number(value);
            if (!Number.isFinite(n) || n < 1) {
                errors.push(`Invalid number for ${key}`);
            } else {
                out[key] = Math.floor(n);
            }
            continue;
        }

        if (key === 'deleteAllLinks') {
            out.deleteAllLinks = ['true', '1', 'yes', 'on'].includes(value.toLowerCase());
            continue;
        }

        if (['bannedWordsWildcard', 'bannedWordsExact', 'allowedLinks', 'allowedInvites', 'blacklistedEmojis'].includes(key)) {
            out[key] = value.split(',').map(v => v.trim()).filter(Boolean);
            continue;
        }

        errors.push(`Unknown custom key: ${key}`);
    }

    return { custom: sanitizeCustomByType(draftType, out), errors };
}

function buildAutomodRulePayloadFromDraft(draft, fallbackUserId) {
    const actions = (draft.type === 'forum_automod' || draft.type === 'reaction_cooldown' || draft.type === 'blacklisted_emojis')
        ? ['delete']
        : normalizeAutomodActions(draft.actions, draft.action);
    return {
        id: draft.id,
        name: String(draft.name || (AUTOMOD_TYPE_LABELS[draft.type] || 'Automod Rule')).trim(),
        type: AUTOMOD_TYPE_ORDER.includes(draft.type) ? draft.type : 'keyword',
        trigger: String(draft.trigger || '').trim(),
        matchType: draft.matchType === 'exact' ? 'exact' : 'contains',
        actions,
        action: actions[0],
        timeoutDuration: String(draft.timeoutDuration || '10m').trim() || '10m',
        enabled: draft.enabled !== false,
        ignoreAdmins: draft.ignoreAdmins !== false,
        allowedChannelIds: [...new Set((draft.allowedChannelIds || []).map(String))],
        ignoredChannelIds: [...new Set((draft.ignoredChannelIds || []).map(String))],
        allowedRoleIds: [...new Set((draft.allowedRoleIds || []).map(String))],
        ignoredRoleIds: [...new Set((draft.ignoredRoleIds || []).map(String))],
        allowedUserIds: [...new Set((draft.allowedUserIds || []).map(String))],
        ignoredUserIds: [...new Set((draft.ignoredUserIds || []).map(String))],
        custom: sanitizeCustomByType(draft.type, draft.custom),
        logChannelId: String(draft.logChannelId || '').trim(),
        customResponse: String(draft.customResponse || '').trim(),
        createdBy: draft.createdBy || fallbackUserId,
        createdAt: draft.createdAt || new Date().toISOString()
    };
}

function buildManagePayload(client, guildId, options = {}) {
    const {
        panel = MANAGE_PANEL_RULES,
        selectedRuleKey,
        selectedUserId,
        selectedCaseNumber,
        showUserInfractionResetConfirm = false,
        selectedModstatsUserId,
        selectedAutomodRuleId,
        automodPage,
        selectedRevokedInviteId,
        selectedSecuritySection,
        selectedPermCommand,
        selectedEmbedId,
        embedDraft,
        automodDraft,
        notice
    } = options;

    if (panel === MANAGE_PANEL_USER_INFRACTIONS) {
        return buildUserInfractionsPayload(client, guildId, selectedUserId, selectedCaseNumber, notice, showUserInfractionResetConfirm);
    }

    if (panel === MANAGE_PANEL_MODSTATS) {
        return buildModstatsManagePayload(client, guildId, selectedModstatsUserId, notice);
    }

    if (panel === MANAGE_PANEL_AUTOMOD) {
        if (automodDraft) return buildAutomodDraftPayload(automodDraft, notice);
        return buildAutomodListPayload(client, guildId, selectedAutomodRuleId, notice, automodPage);
    }

    if (panel === MANAGE_PANEL_BLACKLISTED_EMOJIS) {
        return buildBlacklistedEmojisManagePayload(client, guildId, selectedAutomodRuleId || null, notice);
    }

    if (panel === MANAGE_PANEL_REVOKED_INVITES) {
        return buildRevokedInvitesPayload(client, guildId, selectedRevokedInviteId, notice);
    }

    if (panel === MANAGE_PANEL_SECURITY) {
        return buildSecurityManagePayload(client, guildId, notice, selectedSecuritySection);
    }

    if (panel === MANAGE_PANEL_AUTORESPONDER) {
        return buildAutoresponderManagePayload(client, guildId, notice);
    }

    if (panel === MANAGE_PANEL_PERMS) {
        const guild = client.guilds?.cache?.get(guildId) || null;
        return buildPermsManagePayload(client, guild, notice, selectedPermCommand);
    }

    if (panel === MANAGE_PANEL_EMBEDS) {
        return buildEmbedsManagePayload(client, guildId, notice, selectedEmbedId || null, embedDraft || null);
    }

    return buildRuleManagePayload(client, guildId, selectedRuleKey);
}

module.exports = {
    name: 'manage',
    description: 'Hardcoded-admin management panel for moderation settings.',
    data: new SlashCommandBuilder()
        .setName('manage')
        .setDescription('Open the management panel for infractions and moderation settings.'),
    async executeInteraction({ client, interaction }) {
        if (!interaction.guild) {
            return interaction.reply({ content: 'This command must be used in a server channel.', ephemeral: true });
        }

        const firstRule = RULE_CHOICES[0]?.value;
        return interaction.reply({
            ...buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_RULES, selectedRuleKey: firstRule }),
            ephemeral: true
        });
    },
    async handleStringSelect({ client, interaction }) {
        if (interaction.customId !== MANAGE_RULE_SELECT_ID
            && interaction.customId !== MANAGE_PANEL_SELECT_ID
            && interaction.customId !== MANAGE_SECURITY_SECTION_SELECT_ID
            && interaction.customId !== MANAGE_PERMS_COMMAND_SELECT_ID
            && !interaction.customId.startsWith(MANAGE_PERMS_LEVEL_SELECT_PREFIX)
            && interaction.customId !== MANAGE_EMBEDS_SELECT_ID
            && interaction.customId !== MANAGE_BLACKLISTED_EMOJIS_SELECT_ID
            && interaction.customId !== MANAGE_AUTOMOD_RULE_SELECT_ID
            && interaction.customId !== MANAGE_REVOKED_INVITE_SELECT_ID
            && !interaction.customId.startsWith(`${MANAGE_USER_CASE_SELECT_ID}:`)
            && !interaction.customId.startsWith(MANAGE_MODSTATS_EDIT_PERIOD_PREFIX)) {
            return false;
        }
        if (!interaction.guild) {
            await interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            return true;
        }

        // Modstats: Handle time period selection for edit
        if (interaction.customId.startsWith(MANAGE_MODSTATS_EDIT_PERIOD_PREFIX)) {
            const userId = interaction.customId.slice(MANAGE_MODSTATS_EDIT_PERIOD_PREFIX.length);
            const timePeriod = interaction.values?.[0] || 'all';
            
            if (!client.modStatsOverrides) {
                client.modStatsOverrides = new Map();
            }
            if (!client.modStatsOverrides.has(interaction.guild.id)) {
                client.modStatsOverrides.set(interaction.guild.id, new Map());
            }
            
            // Calculate stats from logs using the EXACT same method as the panel
            const logs = client.modLogs?.get(interaction.guild.id) || [];
            const userLogs = logs.filter(log => log.source !== 'trello_blacklist' && String(log.moderatorId) === String(userId));
            const userOverrides = client.modStatsOverrides.get(interaction.guild.id).get(userId) || {};
            
            const MS_7D  = 7  * 24 * 60 * 60 * 1000;
            const MS_30D = 30 * 24 * 60 * 60 * 1000;
            const now = Date.now();
            
            let periodStats;
            if (timePeriod === '7d') {
                const logs7d = userLogs.filter(log => {
                    const ts = new Date(log.timestamp).getTime();
                    return !isNaN(ts) && now - ts <= MS_7D;
                });
                const logsStats = {
                    mutes: logs7d.filter(log => log.action === 'Mute').length,
                    bans: logs7d.filter(log => log.action === 'Ban' || log.action === 'Temp Ban').length,
                    kicks: logs7d.filter(log => log.action === 'Kick').length,
                    warns: logs7d.filter(log => log.action === 'Warn').length
                };
                // Use override if it exists, otherwise use logs
                periodStats = require('./modstats').getDiscordModstatsCounts(client, interaction.guild.id, userId, timePeriod);
            } else if (timePeriod === '30d') {
                const logs30d = userLogs.filter(log => {
                    const ts = new Date(log.timestamp).getTime();
                    return !isNaN(ts) && now - ts <= MS_30D;
                });
                const logsStats = {
                    mutes: logs30d.filter(log => log.action === 'Mute').length,
                    bans: logs30d.filter(log => log.action === 'Ban' || log.action === 'Temp Ban').length,
                    kicks: logs30d.filter(log => log.action === 'Kick').length,
                    warns: logs30d.filter(log => log.action === 'Warn').length
                };
                // Use override if it exists, otherwise use logs
                periodStats = require('./modstats').getDiscordModstatsCounts(client, interaction.guild.id, userId, timePeriod);
            } else {
                const logsStats = {
                    mutes: userLogs.filter(log => log.action === 'Mute').length,
                    bans: userLogs.filter(log => log.action === 'Ban' || log.action === 'Temp Ban').length,
                    kicks: userLogs.filter(log => log.action === 'Kick').length,
                    warns: userLogs.filter(log => log.action === 'Warn').length
                };
                // Use override if it exists, otherwise use logs
                periodStats = require('./modstats').getDiscordModstatsCounts(client, interaction.guild.id, userId, timePeriod);
            }
            
            // Ensure all values are valid numbers
            const mutesVal = Math.max(0, Number(periodStats.mutes) || 0);
            const bansVal = Math.max(0, Number(periodStats.bans) || 0);
            const kicksVal = Math.max(0, Number(periodStats.kicks) || 0);
            const warnsVal = Math.max(0, Number(periodStats.warns) || 0);

            const modal = new ModalBuilder()
                .setCustomId(`${MANAGE_MODSTATS_MODAL_PREFIX}${userId}:${timePeriod}:${Math.floor(Math.random() * 9999)}`)
                .setTitle(`Edit Modstats (${timePeriod === '7d' ? 'Last 7 Days' : timePeriod === '30d' ? 'Last 30 Days' : 'All Time'})`);

            const mutesInput = new TextInputBuilder()
                .setCustomId(MODAL_MODSTATS_MUTES_INPUT_ID)
                .setLabel('Mutes')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(mutesVal));
            
            const bansInput = new TextInputBuilder()
                .setCustomId(MODAL_MODSTATS_BANS_INPUT_ID)
                .setLabel('Bans')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(bansVal));
            
            const kicksInput = new TextInputBuilder()
                .setCustomId(MODAL_MODSTATS_KICKS_INPUT_ID)
                .setLabel('Kicks')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(kicksVal));
            
            const warnsInput = new TextInputBuilder()
                .setCustomId(MODAL_MODSTATS_WARNS_INPUT_ID)
                .setLabel('Warns')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(warnsVal));

            modal.addComponents(
                new ActionRowBuilder().addComponents(mutesInput),
                new ActionRowBuilder().addComponents(bansInput),
                new ActionRowBuilder().addComponents(kicksInput),
                new ActionRowBuilder().addComponents(warnsInput)
            );

            await interaction.showModal(modal);
            return true;
        }

        if (interaction.customId === MANAGE_PANEL_SELECT_ID) {
            const panel = interaction.values?.[0] || MANAGE_PANEL_RULES;
            if (panel === MANAGE_PANEL_USER_INFRACTIONS) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel }));
                return true;
            }

            if (panel === MANAGE_PANEL_MODSTATS) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_MODSTATS }));
                return true;
            }

             if (panel === MANAGE_PANEL_AUTOMOD) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_AUTOMOD }));
                return true;
            }

            if (panel === MANAGE_PANEL_BLACKLISTED_EMOJIS) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_BLACKLISTED_EMOJIS }));
                return true;
            }

            if (panel === MANAGE_PANEL_REVOKED_INVITES) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_REVOKED_INVITES }));
                return true;
            }

            if (panel === MANAGE_PANEL_SECURITY) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_SECURITY }));
                return true;
            }

            if (panel === MANAGE_PANEL_AUTORESPONDER) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_AUTORESPONDER }));
                return true;
            }

            if (panel === MANAGE_PANEL_PERMS) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_PERMS }));
                return true;
            }

            if (panel === MANAGE_PANEL_EMBEDS) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, { panel: MANAGE_PANEL_EMBEDS }));
                return true;
            }

            const firstRule = RULE_CHOICES[0]?.value;
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_RULES,
                selectedRuleKey: firstRule
            }));
            return true;
        }

        if (interaction.customId === MANAGE_SECURITY_SECTION_SELECT_ID) {
            const selectedValue = interaction.values?.[0] || MANAGE_SECURITY_SECTION_ACCOUNT_AGE;
            const selectedSecuritySection = selectedValue === MANAGE_SECURITY_SECTION_JOIN_FILTER
                ? MANAGE_SECURITY_SECTION_JOIN_FILTER
                : MANAGE_SECURITY_SECTION_ACCOUNT_AGE;
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_SECURITY,
                selectedSecuritySection
            }));
            return true;
        }

        if (interaction.customId === MANAGE_PERMS_COMMAND_SELECT_ID) {
            const selectedPermCommand = String(interaction.values?.[0] || '').trim().toLowerCase() || null;
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_PERMS,
                selectedPermCommand
            }));
            return true;
        }

        if (interaction.customId === MANAGE_EMBEDS_SELECT_ID) {
            const selectedEmbedId = String(interaction.values?.[0] || '').trim() || null;
            setEmbedSelectedId(interaction.guild.id, interaction.user.id, selectedEmbedId);
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_EMBEDS,
                selectedEmbedId,
                embedDraft: EMBED_DRAFTS.get(getEmbedDraftKey(interaction.guild.id, interaction.user.id)) || null
            }));
            return true;
        }

        if (interaction.customId === MANAGE_BLACKLISTED_EMOJIS_SELECT_ID) {
            const selectedAutomodRuleId = String(interaction.values?.[0] || '').trim() || null;
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_BLACKLISTED_EMOJIS,
                selectedAutomodRuleId
            }));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_PERMS_LEVEL_SELECT_PREFIX)) {
            const selectedPermCommand = interaction.customId.slice(MANAGE_PERMS_LEVEL_SELECT_PREFIX.length).trim().toLowerCase();
            const level = normalizeCommandAccessLevel(interaction.values?.[0]);

            if (!selectedPermCommand || selectedPermCommand === 'none') {
                await interaction.reply({ content: 'Select a command first.', ephemeral: true });
                return true;
            }

            if (typeof client.setCommandAccessLevel === 'function') {
                client.setCommandAccessLevel(selectedPermCommand, level);
            }

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_PERMS,
                selectedPermCommand
            }));

            await interaction.followUp({
                content: `✅ Successfully set /${selectedPermCommand} to ${level} level.`,
                ephemeral: true
            });
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_RULE_SELECT_ID) {
            const selectedAutomodRuleId = interaction.values?.[0] || null;
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_AUTOMOD,
                selectedAutomodRuleId
            }));
            return true;
        }

        if (interaction.customId === MANAGE_REVOKED_INVITE_SELECT_ID) {
            const selectedRevokedInviteId = interaction.values?.[0] || null;
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_REVOKED_INVITES,
                selectedRevokedInviteId
            }));
            return true;
        }

        if (interaction.customId.startsWith(`${MANAGE_USER_CASE_SELECT_ID}:`)) {
            const selectedUserId = interaction.customId.slice(`${MANAGE_USER_CASE_SELECT_ID}:`.length);
            const selectedCaseNumber = interaction.values?.[0] || null;
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_USER_INFRACTIONS,
                selectedUserId,
                selectedCaseNumber
            }));
            return true;
        }

        const selectedRuleKey = interaction.values?.[0] || RULE_CHOICES[0]?.value;
        await interaction.update(buildManagePayload(client, interaction.guild.id, {
            panel: MANAGE_PANEL_RULES,
            selectedRuleKey
        }));
        return true;
    },
    async handleButton({ client, interaction }) {
        if (!interaction.customId.startsWith(MANAGE_EDIT_PREFIX)
            && !interaction.customId.startsWith(MANAGE_RESET_PREFIX)
            && !interaction.customId.startsWith(MANAGE_REMOVE_PREFIX)
            && interaction.customId !== MANAGE_USER_INFRACTIONS_AUTO_RESET_ID
            && interaction.customId !== MANAGE_USER_INFRACTIONS_RESET_PROMPT_ID
            && interaction.customId !== MANAGE_USER_INFRACTIONS_RESET_CONFIRM_ID
            && interaction.customId !== MANAGE_USER_INFRACTIONS_RESET_CANCEL_ID
            && interaction.customId !== MANAGE_AUTOMOD_CREATE_ID
            && interaction.customId !== MANAGE_FORUM_AUTOMOD_CREATE_ID
            && !interaction.customId.startsWith(MANAGE_AUTOMOD_PAGE_PREFIX)
            && !interaction.customId.startsWith(MANAGE_AUTOMOD_EDIT_PREFIX)
            && !interaction.customId.startsWith(MANAGE_AUTOMOD_DELETE_PREFIX)
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_MATCH_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_TYPE_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_ACTION_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_IGNORE_ADMINS_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_ENABLED_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_FIELD_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_CUSTOM_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_ROLES_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_USERS_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_SAVE_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_BACK_ID
            && interaction.customId !== MANAGE_BLACKLISTED_EMOJIS_CREATE_ID
            && !interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_PREFIX)
            && !interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_BACK_PREFIX)
            && !interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_EDIT_PREFIX)
            && !interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_DELETE_PREFIX)
            && !interaction.customId.startsWith(MANAGE_MODSTATS_EDIT_PREFIX)
            && !interaction.customId.startsWith(MANAGE_MODSTATS_RESET_USER_PREFIX)
            && interaction.customId !== MANAGE_MODSTATS_RESET_ALL_ID
            && !interaction.customId.startsWith(MANAGE_REVOKED_INVITE_REMOVE_PREFIX)
            && interaction.customId !== MANAGE_REVOKED_INVITES_CLEAR_ID
            && interaction.customId !== MANAGE_SECURITY_TOGGLE_ACCOUNT_AGE_ID
            && interaction.customId !== MANAGE_SECURITY_EDIT_ACCOUNT_AGE_ID
            && interaction.customId !== MANAGE_SECURITY_EDIT_WHITELIST_ID
            && interaction.customId !== MANAGE_SECURITY_CLEAR_WHITELIST_ID
            && interaction.customId !== MANAGE_JOIN_FILTER_TOGGLE_ID
            && interaction.customId !== MANAGE_JOIN_FILTER_EDIT_KEYWORDS_ID
            && interaction.customId !== MANAGE_JOIN_FILTER_CLEAR_KEYWORDS_ID
            && interaction.customId !== MANAGE_AUTORESPONDER_OPEN_ID
            && interaction.customId !== MANAGE_EMBEDS_CREATE_ID
            && interaction.customId !== MANAGE_EMBEDS_EDIT_ID
            && interaction.customId !== MANAGE_EMBEDS_IMAGE_ID
            && interaction.customId !== MANAGE_EMBEDS_SAVE_ID
            && interaction.customId !== MANAGE_EMBEDS_SEND_TEST_ID
            && interaction.customId !== MANAGE_EMBEDS_DELETE_ID) {
            return false;
        }

        if (!interaction.guild) {
            await interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            return true;
        }

        const automodDraftKey = getAutomodDraftKey(interaction.guild.id, interaction.user.id);
        const getDraft = () => client.automodDrafts?.get(automodDraftKey) || null;
        const saveDraft = (draft) => {
            if (!client.automodDrafts) client.automodDrafts = new Map();
            client.automodDrafts.set(automodDraftKey, draft);
        };

        if (interaction.customId.startsWith(MANAGE_AUTOMOD_PAGE_PREFIX)) {
            const rawPage = interaction.customId.slice(MANAGE_AUTOMOD_PAGE_PREFIX.length);
            if (!/^\d+$/.test(rawPage) || !Number.isSafeInteger(Number(rawPage))) {
                await interaction.reply({ content: 'Invalid automod page.', ephemeral: true });
                return true;
            }
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_AUTOMOD,
                automodPage: Number(rawPage)
            }));
            return true;
        }

        if (interaction.customId === MANAGE_USER_INFRACTIONS_AUTO_RESET_ID) {
            const currentSchedule = typeof client.getInfractionResetSchedule === 'function'
                ? client.getInfractionResetSchedule(interaction.guild.id)
                : null;
            await interaction.showModal(buildInfractionResetScheduleModal(currentSchedule));
            return true;
        }

        if (interaction.customId === MANAGE_USER_INFRACTIONS_RESET_PROMPT_ID) {
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_USER_INFRACTIONS,
                notice: 'Warning: This resets all recorded auto-infraction progression (server-wide) back to bottom level. Continue?',
                showUserInfractionResetConfirm: true
            }));
            return true;
        }

        if (interaction.customId === MANAGE_USER_INFRACTIONS_RESET_CANCEL_ID) {
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_USER_INFRACTIONS,
                notice: 'Infraction reset canceled.',
                showUserInfractionResetConfirm: false
            }));
            return true;
        }

        if (interaction.customId === MANAGE_USER_INFRACTIONS_RESET_CONFIRM_ID) {
            const reset = typeof client.resetAllInfractionProgress === 'function'
                ? client.resetAllInfractionProgress(interaction.guild.id)
                : { resetCount: 0, totalCases: 0 };
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_USER_INFRACTIONS,
                notice: `Reset infraction progression on ${reset.resetCount} case(s) out of ${reset.totalCases} total case(s).`,
                showUserInfractionResetConfirm: false
            }));
            return true;
        }

        if (interaction.customId === MANAGE_AUTORESPONDER_OPEN_ID) {
            const autoresponderCommand = client.slashCommands?.get('autoresponder');
            if (!autoresponderCommand || typeof autoresponderCommand.executeInteraction !== 'function') {
                await interaction.reply({ content: 'Autoresponder command is unavailable in this build.', ephemeral: true });
                return true;
            }

            await autoresponderCommand.executeInteraction({ client, interaction });
            return true;
        }

        if (interaction.customId === MANAGE_BLACKLISTED_EMOJIS_CREATE_ID) {
            await interaction.showModal(buildBlacklistedEmojisModal(null));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_EDIT_PREFIX)) {
            const selectedRuleId = interaction.customId.slice(MANAGE_BLACKLISTED_EMOJIS_EDIT_PREFIX.length);
            const selectedRule = selectedRuleId && selectedRuleId !== 'none'
                ? client.getAutomodRules(interaction.guild.id).find(rule => rule.id === selectedRuleId)
                : null;
            if (!selectedRule) {
                await interaction.reply({ content: 'Select a blacklist rule first.', ephemeral: true });
                return true;
            }

            await interaction.showModal(buildBlacklistedEmojisModal(selectedRule));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_DELETE_PREFIX)) {
            const selectedRuleId = interaction.customId.slice(MANAGE_BLACKLISTED_EMOJIS_DELETE_PREFIX.length);
            if (!selectedRuleId || selectedRuleId === 'none') {
                await interaction.reply({ content: 'Select a blacklist rule first.', ephemeral: true });
                return true;
            }

            const deleted = typeof client.deleteAutomodRule === 'function'
                ? client.deleteAutomodRule(interaction.guild.id, selectedRuleId)
                : false;
            if (!deleted) {
                await interaction.reply({ content: 'That blacklist rule no longer exists.', ephemeral: true });
                return true;
            }

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_BLACKLISTED_EMOJIS,
                notice: 'Deleted the selected emoji blacklist.'
            }));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_PREFIX)) {
            const selectedRuleId = interaction.customId.slice(MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_PREFIX.length);
            const selectedRule = selectedRuleId && selectedRuleId !== 'none'
                ? client.getAutomodRules(interaction.guild.id).find(rule => rule.id === selectedRuleId && String(rule?.type || '').trim().toLowerCase() === 'blacklisted_emojis')
                : null;
            if (!selectedRule) {
                await interaction.reply({ content: 'Select a blacklist rule first.', ephemeral: true });
                return true;
            }

            await interaction.update(buildBlacklistedEmojisRoleFiltersPayload(selectedRule));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_BACK_PREFIX)) {
            const selectedRuleId = interaction.customId.slice(MANAGE_BLACKLISTED_EMOJIS_ROLE_FILTERS_BACK_PREFIX.length);
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_BLACKLISTED_EMOJIS,
                selectedAutomodRuleId: selectedRuleId && selectedRuleId !== 'none' ? selectedRuleId : null
            }));
            return true;
        }

        if (interaction.customId === MANAGE_EMBEDS_IMAGE_ID) {
            const selectedId = getEmbedSelectedId(interaction.guild.id, interaction.user.id);
            const selectedEntry = selectedId ? readEmbedEntry(interaction.guild.id, selectedId) : null;
            const draft = getEmbedDraft(interaction.guild.id, interaction.user.id)
                || (selectedEntry ? normalizeEmbedDraft({ ...selectedEntry }) : null);
            if (!draft) {
                await interaction.reply({ content: 'Create or select an embed first.', ephemeral: true });
                return true;
            }
            setEmbedDraft(interaction.guild.id, interaction.user.id, draft);
            const merged = applyAdvancedEmbedOptions(draft);
            const input = new TextInputBuilder()
                .setCustomId(MODAL_EMBED_IMAGE_INPUT_ID)
                .setLabel('Image link (leave blank to remove)')
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setMaxLength(2000)
                .setValue(String(merged.imageUrl || '').slice(0, 2000));
            await interaction.showModal(new ModalBuilder()
                .setCustomId(`${MANAGE_EMBEDS_IMAGE_MODAL_PREFIX}${draft.id}`)
                .setTitle('Embed Image')
                .addComponents(new ActionRowBuilder().addComponents(input)));
            return true;
        }

        if (interaction.customId === MANAGE_EMBEDS_CREATE_ID) {
            const draft = createDefaultEmbedDraft(interaction.user.id);
            draft.guildId = interaction.guild.id;
            setEmbedDraft(interaction.guild.id, interaction.user.id, draft);
            setEmbedSelectedId(interaction.guild.id, interaction.user.id, null);
            await interaction.showModal(buildEmbedMainModal(draft));
            return true;
        }

        if (interaction.customId === MANAGE_EMBEDS_EDIT_ID) {
            const selectedEmbedId = getEmbedSelectedId(interaction.guild.id, interaction.user.id);
            if (!selectedEmbedId) {
                await interaction.reply({ content: 'Select an embed first.', ephemeral: true });
                return true;
            }

            const selectedEntry = readEmbedEntry(interaction.guild.id, selectedEmbedId);
            if (!selectedEntry) {
                await interaction.reply({ content: 'That embed no longer exists.', ephemeral: true });
                return true;
            }

            const draft = normalizeEmbedDraft({ ...selectedEntry });
            draft.guildId = interaction.guild.id;
            setEmbedDraft(interaction.guild.id, interaction.user.id, draft);
            await interaction.showModal(buildEmbedMainModal(draft));
            return true;
        }

        if (interaction.customId === MANAGE_EMBEDS_SEND_TEST_ID || interaction.customId === MANAGE_EMBEDS_SAVE_ID || interaction.customId === MANAGE_EMBEDS_DELETE_ID) {
            const selectedEmbedId = getEmbedSelectedId(interaction.guild.id, interaction.user.id);
            const selectedEntry = selectedEmbedId ? readEmbedEntry(interaction.guild.id, selectedEmbedId) : null;
            const draft = getEmbedDraft(interaction.guild.id, interaction.user.id) || (selectedEntry ? normalizeEmbedDraft({ ...selectedEntry }) : null);

            if (!draft) {
                await interaction.reply({ content: 'Create or select an embed first.', ephemeral: true });
                return true;
            }

            if (interaction.customId === MANAGE_EMBEDS_DELETE_ID) {
                const target = selectedEntry || draft;
                if (target.messageId && target.messageChannelId) {
                    const channel = await client.channels.fetch(target.messageChannelId).catch(() => null);
                    const message = channel && channel.messages ? await channel.messages.fetch(target.messageId).catch(() => null) : null;
                    if (message) {
                        await message.delete().catch(() => null);
                    }
                }

                removeEmbedEntry(interaction.guild.id, target.id);
                if (getEmbedDraft(interaction.guild.id, interaction.user.id)?.id === target.id) {
                    clearEmbedDraft(interaction.guild.id, interaction.user.id);
                }
                setEmbedSelectedId(interaction.guild.id, interaction.user.id, null);
                await interaction.update(buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_EMBEDS,
                    notice: 'Deleted the selected embed.'
                }));
                return true;
            }

            if (interaction.customId === MANAGE_EMBEDS_SEND_TEST_ID) {
                await syncEmbedMessage(client, interaction, draft, { testOnly: true });
                await interaction.reply({ content: `✅ Sent a test message for **${draft.name || 'Untitled Embed'}**.`, ephemeral: true });
                return true;
            }

            const syncResult = await syncEmbedMessage(client, interaction, draft, { testOnly: false });
            draft.messageId = syncResult.messageId;
            draft.messageChannelId = syncResult.channelId;
            draft.lastSentAt = new Date().toISOString();
            draft.guildId = interaction.guild.id;
            upsertEmbedEntry(interaction.guild.id, draft);
            setEmbedDraft(interaction.guild.id, interaction.user.id, draft);

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_EMBEDS,
                selectedEmbedId: draft.id,
                embedDraft: draft,
                notice: syncResult.updated ? '✅ Updated the linked embed message.' : '✅ Created and linked the embed message.'
            }));
            setEmbedSelectedId(interaction.guild.id, interaction.user.id, draft.id);
            return true;
        }

        if ((interaction.customId === MANAGE_SECURITY_TOGGLE_ACCOUNT_AGE_ID
            || interaction.customId === MANAGE_SECURITY_EDIT_ACCOUNT_AGE_ID
            || interaction.customId === MANAGE_SECURITY_EDIT_WHITELIST_ID
            || interaction.customId === MANAGE_SECURITY_CLEAR_WHITELIST_ID
            || interaction.customId === MANAGE_JOIN_FILTER_TOGGLE_ID
            || interaction.customId === MANAGE_JOIN_FILTER_EDIT_KEYWORDS_ID
            || interaction.customId === MANAGE_JOIN_FILTER_CLEAR_KEYWORDS_ID)
            && !hasSecurityBackend(client)) {
            await interaction.reply({
                content: 'Security backend is not loaded yet. Pull latest changes and restart the bot.',
                ephemeral: true
            });
            return true;
        }

        if (interaction.customId === MANAGE_SECURITY_TOGGLE_ACCOUNT_AGE_ID) {
            const settings = client.getSecuritySettings(interaction.guild.id);
            client.updateSecuritySettings(interaction.guild.id, {
                accountAge: {
                    ...settings.accountAge,
                    enabled: !settings.accountAge.enabled
                }
            });

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_SECURITY,
                selectedSecuritySection: MANAGE_SECURITY_SECTION_ACCOUNT_AGE,
                notice: `Account Age security ${settings.accountAge.enabled ? 'disabled' : 'enabled'}.`
            }));
            return true;
        }

        if (interaction.customId === MANAGE_SECURITY_EDIT_ACCOUNT_AGE_ID) {
            const settings = client.getSecuritySettings(interaction.guild.id);
            const modal = new ModalBuilder()
                .setCustomId(`${MANAGE_SECURITY_MODAL_PREFIX}account_age`)
                .setTitle('Security - Account Age');

            const input = new TextInputBuilder()
                .setCustomId(MODAL_SECURITY_ACCOUNT_AGE_DAYS_INPUT_ID)
                .setLabel('Minimum account age in days')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(settings.accountAge.minAgeDays || 7));

            modal.addComponents(new ActionRowBuilder().addComponents(input));
            await interaction.showModal(modal);
            return true;
        }

        if (interaction.customId === MANAGE_SECURITY_EDIT_WHITELIST_ID) {
            const settings = client.getSecuritySettings(interaction.guild.id);
            const modal = new ModalBuilder()
                .setCustomId(`${MANAGE_SECURITY_MODAL_PREFIX}whitelist`)
                .setTitle('Security - Whitelist IDs');

            const input = new TextInputBuilder()
                .setCustomId(MODAL_SECURITY_WHITELIST_INPUT_ID)
                .setLabel('Whitelisted user IDs (comma/newline)')
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(false)
                .setValue((settings.accountAge.whitelistedUserIds || []).join('\n').slice(0, 4000));

            modal.addComponents(new ActionRowBuilder().addComponents(input));
            await interaction.showModal(modal);
            return true;
        }

        if (interaction.customId === MANAGE_SECURITY_CLEAR_WHITELIST_ID) {
            const settings = client.getSecuritySettings(interaction.guild.id);
            client.updateSecuritySettings(interaction.guild.id, {
                accountAge: {
                    ...settings.accountAge,
                    whitelistedUserIds: []
                }
            });

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_SECURITY,
                selectedSecuritySection: MANAGE_SECURITY_SECTION_ACCOUNT_AGE,
                notice: 'Cleared account age whitelist.'
            }));
            return true;
        }

        if (interaction.customId === MANAGE_JOIN_FILTER_TOGGLE_ID) {
            const settings = client.getSecuritySettings(interaction.guild.id);
            const joinFilter = settings.joinFilter && typeof settings.joinFilter === 'object'
                ? settings.joinFilter
                : { enabled: true, keywordBlacklist: [] };

            client.updateSecuritySettings(interaction.guild.id, {
                joinFilter: {
                    ...joinFilter,
                    enabled: joinFilter.enabled === false
                }
            });

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_SECURITY,
                selectedSecuritySection: MANAGE_SECURITY_SECTION_JOIN_FILTER,
                notice: `Join Filter ${joinFilter.enabled === false ? 'enabled' : 'disabled'}.`
            }));
            return true;
        }

        if (interaction.customId === MANAGE_JOIN_FILTER_EDIT_KEYWORDS_ID) {
            const settings = client.getSecuritySettings(interaction.guild.id);
            const joinFilter = settings.joinFilter && typeof settings.joinFilter === 'object'
                ? settings.joinFilter
                : { enabled: true, keywordBlacklist: [] };

            const modal = new ModalBuilder()
                .setCustomId(`${MANAGE_SECURITY_MODAL_PREFIX}join_filter_keywords`)
                .setTitle('Join Filter - Keywords');

            const input = new TextInputBuilder()
                .setCustomId(MODAL_SECURITY_JOIN_FILTER_KEYWORDS_INPUT_ID)
                .setLabel('Keywords (comma/newline, 2-32 chars each)')
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(false)
                .setValue((joinFilter.keywordBlacklist || []).join('\n').slice(0, 4000));

            modal.addComponents(new ActionRowBuilder().addComponents(input));
            await interaction.showModal(modal);
            return true;
        }

        if (interaction.customId === MANAGE_JOIN_FILTER_CLEAR_KEYWORDS_ID) {
            const settings = client.getSecuritySettings(interaction.guild.id);
            const joinFilter = settings.joinFilter && typeof settings.joinFilter === 'object'
                ? settings.joinFilter
                : { enabled: true, keywordBlacklist: [] };

            client.updateSecuritySettings(interaction.guild.id, {
                joinFilter: {
                    ...joinFilter,
                    keywordBlacklist: []
                }
            });

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_SECURITY,
                selectedSecuritySection: MANAGE_SECURITY_SECTION_JOIN_FILTER,
                notice: 'Cleared join filter keywords.'
            }));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_REVOKED_INVITE_REMOVE_PREFIX)) {
            const entryId = interaction.customId.slice(MANAGE_REVOKED_INVITE_REMOVE_PREFIX.length);
            if (!entryId || entryId === 'none') {
                await interaction.reply({ content: 'No revoked invite entry is selected.', ephemeral: true });
                return true;
            }

            const removed = typeof client.removeRevokedInvite === 'function'
                ? client.removeRevokedInvite(interaction.guild.id, entryId)
                : false;

            if (!removed) {
                await interaction.reply({ content: 'That revoked invite entry no longer exists.', ephemeral: true });
                return true;
            }

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_REVOKED_INVITES,
                notice: 'Removed selected revoked invite entry.'
            }));
            return true;
        }

        if (interaction.customId === MANAGE_REVOKED_INVITES_CLEAR_ID) {
            if (typeof client.clearRevokedInvites === 'function') {
                client.clearRevokedInvites(interaction.guild.id);
            }

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_REVOKED_INVITES,
                notice: 'Cleared revoked invite history for this server.'
            }));
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_CREATE_ID || interaction.customId === MANAGE_FORUM_AUTOMOD_CREATE_ID) {
            if (interaction.customId === MANAGE_FORUM_AUTOMOD_CREATE_ID
                && client.getAutomodRules(interaction.guild.id).some(rule => rule.type === 'forum_automod')) {
                await interaction.reply({ content: 'A Forum Automod rule already exists. Select it to edit it.', ephemeral: true });
                return true;
            }
            const draft = interaction.customId === MANAGE_FORUM_AUTOMOD_CREATE_ID
                ? buildAutomodDraftFromRule({
                    type: 'forum_automod', name: 'Forum Automod', trigger: 'Selling, Robux, USD',
                    actions: ['delete'], enabled: false, allowedChannelIds: [FORUM_ID, TBD_FORUM_ID],
                    logChannelId: '1577552335507562586'
                }, interaction.user.id)
                : createDefaultAutomodDraft(interaction.user.id);
            saveDraft(draft);
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_AUTOMOD,
                automodDraft: draft,
                notice: draft.type === 'forum_automod'
                    ? 'Forum Automod starts disabled. Edit the comma-separated whole words under Field, then enable and save when ready.'
                    : 'Created a new automod draft. Configure and save it.'
            }));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_AUTOMOD_EDIT_PREFIX)) {
            const ruleId = interaction.customId.slice(MANAGE_AUTOMOD_EDIT_PREFIX.length);
            const rule = client.getAutomodRules(interaction.guild.id).find(item => item.id === ruleId);
            if (!rule) {
                await interaction.reply({ content: 'That automod rule could not be found.', ephemeral: true });
                return true;
            }

            const draft = buildAutomodDraftFromRule(rule, interaction.user.id);
            saveDraft(draft);
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_AUTOMOD,
                automodDraft: draft,
                notice: `Editing automod rule: ${draft.name}`
            }));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_AUTOMOD_DELETE_PREFIX)) {
            const ruleId = interaction.customId.slice(MANAGE_AUTOMOD_DELETE_PREFIX.length);
            const deleted = typeof client.deleteAutomodRule === 'function'
                ? client.deleteAutomodRule(interaction.guild.id, ruleId)
                : false;
            if (!deleted) {
                await interaction.reply({ content: 'That automod rule no longer exists.', ephemeral: true });
                return true;
            }

            if (client.automodDrafts) client.automodDrafts.delete(automodDraftKey);
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_AUTOMOD,
                notice: 'Automod rule deleted.'
            }));
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_BACK_ID) {
            const draft = getDraft();
            if (draft) {
                await interaction.update(buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_AUTOMOD,
                    automodDraft: draft,
                    notice: 'Returned to automod editor.'
                }));
            } else {
                await interaction.update(buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_AUTOMOD
                }));
            }
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_USERS_ID) {
            const draft = getDraft();
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            await interaction.update({
                content: 'Configure user filters, then return to the main draft.',
                ...buildAutomodUserFiltersPayload(draft)
            });
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_ROLES_ID) {
            const draft = getDraft();
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            await interaction.update({
                content: 'Configure role filters, then return to the main draft.',
                ...buildAutomodRoleFiltersPayload(draft)
            });
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_CUSTOM_ID) {
            const draft = getDraft();
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            const custom = sanitizeCustomByType(draft.type, draft.custom);
            const modal = new ModalBuilder()
                .setCustomId(`${MANAGE_AUTOMOD_CUSTOM_MODAL_PREFIX}${draft.id}`)
                .setTitle(`Custom: ${String(draft.name || 'Automod').slice(0, 25)}`);

            if (draft.type === 'mentions_cooldown' || draft.type === 'fast_message_spam') {
                const countLabel = draft.type === 'mentions_cooldown' ? 'Max Mentions' : 'Max Messages';
                const countValue = draft.type === 'mentions_cooldown' ? custom.maxMentions : custom.maxMessages;
                const countInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_A_ID)
                    .setLabel(countLabel)
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setValue(String(countValue || '1'));
                const windowInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_B_ID)
                    .setLabel('Window Seconds')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setValue(String(custom.windowSeconds || '5'));
                modal.addComponents(
                    new ActionRowBuilder().addComponents(countInput),
                    new ActionRowBuilder().addComponents(windowInput)
                );
            } else if (draft.type === 'reaction_cooldown') {
                const maxReactionsInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_A_ID)
                    .setLabel('Max Different Messages')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setValue(String(custom.maxDifferentMessages || custom.maxReactions || '5'));
                const windowInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_B_ID)
                    .setLabel('Window Seconds')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setValue(String(custom.windowSeconds || '10'));
                const cooldownInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_C_ID)
                    .setLabel('Cooldown Seconds')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setValue(String(custom.cooldownSeconds || '30'));
                modal.addComponents(
                    new ActionRowBuilder().addComponents(maxReactionsInput),
                    new ActionRowBuilder().addComponents(windowInput),
                    new ActionRowBuilder().addComponents(cooldownInput)
                );
            } else if (draft.type === 'anti_newline' || draft.type === 'character_count' || draft.type === 'emoji_spam') {
                const inputLabel = draft.type === 'anti_newline'
                    ? 'Max Newlines'
                    : (draft.type === 'character_count' ? 'Max Characters' : 'Max Emojis');
                const value = draft.type === 'anti_newline'
                    ? custom.maxNewlines
                    : (draft.type === 'character_count' ? custom.maxCharacters : custom.maxEmojis);
                const input = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_A_ID)
                    .setLabel(inputLabel)
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setValue(String(value || '1'));
                modal.addComponents(new ActionRowBuilder().addComponents(input));
            } else if (draft.type === 'word_blacklist') {
                const wildcardInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_A_ID)
                    .setLabel('Wildcard Words (comma separated)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false)
                    .setValue((custom.bannedWordsWildcard || []).join(', ').slice(0, 4000));
                const exactInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_B_ID)
                    .setLabel('Exact Words (comma separated)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false)
                    .setValue((custom.bannedWordsExact || []).join(', ').slice(0, 4000));
                modal.addComponents(
                    new ActionRowBuilder().addComponents(wildcardInput),
                    new ActionRowBuilder().addComponents(exactInput)
                );
            } else if (draft.type === 'anti_links') {
                const modeInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_A_ID)
                    .setLabel('Delete All Links? (true/false)')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setValue(String(custom.deleteAllLinks !== false));
                const allowInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_B_ID)
                    .setLabel('Allowed Links (comma separated)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false)
                    .setValue((custom.allowedLinks || []).join(', ').slice(0, 4000));
                modal.addComponents(
                    new ActionRowBuilder().addComponents(modeInput),
                    new ActionRowBuilder().addComponents(allowInput)
                );
            } else if (draft.type === 'invite_links') {
                const inviteInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_CUSTOM_A_ID)
                    .setLabel('Allowed Invites (comma separated)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false)
                    .setValue((custom.allowedInvites || []).join(', ').slice(0, 4000));
                modal.addComponents(new ActionRowBuilder().addComponents(inviteInput));
            } else {
                await interaction.reply({ content: 'This rule type has no custom settings.', ephemeral: true });
                return true;
            }

            const customResponseInput = new TextInputBuilder()
                .setCustomId(MODAL_AUTOMOD_CUSTOM_RESPONSE_INPUT_ID)
                .setLabel('Custom Response (optional)')
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setValue(String(draft.customResponse || '').slice(0, 4000));

            modal.addComponents(
                new ActionRowBuilder().addComponents(customResponseInput)
            );

            await interaction.showModal(modal);
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_FIELD_ID) {
            const draft = getDraft();
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            if (draft.type === 'forum_automod') {
                const input = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_TRIGGER_INPUT_ID)
                    .setLabel('Blocked whole words (comma separated)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true)
                    .setMaxLength(1024)
                    .setValue(draft.trigger.slice(0, 1024));
                await interaction.showModal(new ModalBuilder()
                    .setCustomId(`${MANAGE_AUTOMOD_MODAL_PREFIX}${draft.id}`)
                    .setTitle('Forum Automod Words')
                    .addComponents(new ActionRowBuilder().addComponents(input)));
                return true;
            }

            if (draft.type === 'blacklisted_emojis') {
                const modal = new ModalBuilder()
                    .setCustomId(`${MANAGE_AUTOMOD_MODAL_PREFIX}${draft.id}`)
                    .setTitle(`Automod Field: ${draft.name.slice(0, 30)}`);

                const nameInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_NAME_INPUT_ID)
                    .setLabel('Rule Name')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setValue(String(draft.name || '').slice(0, 4000));

                const rawEmojiValue = Array.isArray(draft.custom?.blacklistedEmojis)
                    ? draft.custom.blacklistedEmojis.join('\n').slice(0, 4000)
                    : '';

                const emojisInput = new TextInputBuilder()
                    .setCustomId(MODAL_AUTOMOD_TRIGGER_INPUT_ID)
                    .setLabel('Blacklisted Reactions (comma/newline)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true);

                if (rawEmojiValue) {
                    emojisInput.setValue(rawEmojiValue);
                }

                modal.addComponents(
                    new ActionRowBuilder().addComponents(nameInput),
                    new ActionRowBuilder().addComponents(emojisInput)
                );

                await interaction.showModal(modal);
                return true;
            }

            const modal = new ModalBuilder()
                .setCustomId(`${MANAGE_AUTOMOD_MODAL_PREFIX}${draft.id}`)
                .setTitle(`Automod Field: ${draft.name.slice(0, 30)}`);

            const nameInput = new TextInputBuilder()
                .setCustomId(MODAL_AUTOMOD_NAME_INPUT_ID)
                .setLabel('Rule Name')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(draft.name || '').slice(0, 4000));

            const triggerInput = new TextInputBuilder()
                .setCustomId(MODAL_AUTOMOD_TRIGGER_INPUT_ID)
                .setLabel('Trigger / Pattern (leave blank if not needed)')
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setValue(String(draft.trigger || '').slice(0, 4000));

            const actionInput = new TextInputBuilder()
                .setCustomId(MODAL_AUTOMOD_ACTION_INPUT_ID)
                .setLabel('Actions (comma: delete,timeout,ban)')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(normalizeAutomodActions(draft.actions).join(', ').slice(0, 4000));

            const timeoutInput = new TextInputBuilder()
                .setCustomId(MODAL_AUTOMOD_TIMEOUT_INPUT_ID)
                .setLabel('Timeout duration (used for timeout action)')
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setValue(String(draft.timeoutDuration || '10m').slice(0, 4000));

            modal.addComponents(
                new ActionRowBuilder().addComponents(nameInput),
                new ActionRowBuilder().addComponents(triggerInput),
                new ActionRowBuilder().addComponents(actionInput),
                new ActionRowBuilder().addComponents(timeoutInput)
            );

            await interaction.showModal(modal);
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_TYPE_ID
            || interaction.customId === MANAGE_AUTOMOD_DRAFT_ACTION_ID
            || interaction.customId === MANAGE_AUTOMOD_DRAFT_MATCH_ID
            || interaction.customId === MANAGE_AUTOMOD_DRAFT_IGNORE_ADMINS_ID
            || interaction.customId === MANAGE_AUTOMOD_DRAFT_ENABLED_ID) {
            const draft = getDraft();
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            if (interaction.customId === MANAGE_AUTOMOD_DRAFT_TYPE_ID) {
                const types = AUTOMOD_TYPE_ORDER.filter(type => type !== 'forum_automod');
                const idx = types.indexOf(draft.type);
                const nextType = types[(idx + 1) % types.length];
                draft.type = nextType;
                if (!draft.name || AUTOMOD_TYPE_LABELS[draft.name] === draft.name) {
                    draft.name = AUTOMOD_TYPE_LABELS[nextType] || nextType;
                }
                draft.custom = sanitizeCustomByType(nextType, draft.custom);
            } else if (interaction.customId === MANAGE_AUTOMOD_DRAFT_ACTION_ID) {
                const current = normalizeAutomodActions(draft.actions);
                const currentKey = current.join('|');
                const presetIndex = AUTOMOD_ACTION_PRESETS.findIndex(preset => preset.join('|') === currentKey);
                const nextPreset = AUTOMOD_ACTION_PRESETS[(presetIndex + 1) % AUTOMOD_ACTION_PRESETS.length] || ['delete'];
                draft.actions = [...nextPreset];
                draft.action = draft.actions[0];
            } else if (interaction.customId === MANAGE_AUTOMOD_DRAFT_MATCH_ID) {
                draft.matchType = draft.matchType === 'exact' ? 'contains' : 'exact';
            } else if (interaction.customId === MANAGE_AUTOMOD_DRAFT_IGNORE_ADMINS_ID) {
                draft.ignoreAdmins = !draft.ignoreAdmins;
            } else if (interaction.customId === MANAGE_AUTOMOD_DRAFT_ENABLED_ID) {
                draft.enabled = !draft.enabled;
            }

            saveDraft(draft);
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_AUTOMOD,
                automodDraft: draft,
                notice: 'Updated draft settings.'
            }));
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_SAVE_ID) {
            const draft = getDraft();
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            if (draft.type === 'keyword' && !String(draft.trigger || '').trim()) {
                await interaction.reply({ content: 'Keyword rules require a trigger phrase.', ephemeral: true });
                return true;
            }
            if (draft.type === 'forum_automod'
                && !String(draft.trigger || '').split(/[,\n]+/).every(word => /^[\p{L}\p{N}_]+$/u.test(word.trim()))) {
                await interaction.reply({ content: 'Forum Automod requires non-empty, comma-separated whole words.', ephemeral: true });
                return true;
            }
            if (draft.type === 'forum_automod'
                && client.getAutomodRules(interaction.guild.id).some(rule => rule.type === 'forum_automod' && rule.id !== draft.id)) {
                await interaction.reply({ content: 'A Forum Automod rule already exists. Select it to edit it.', ephemeral: true });
                return true;
            }

            const normalizedActions = normalizeAutomodActions(draft.actions, draft.action);
            if (normalizedActions.includes('timeout') && !parseDurationMs(String(draft.timeoutDuration || '').trim())) {
                await interaction.reply({ content: 'Timeout action requires a valid duration like 5m, 1h, 2d.', ephemeral: true });
                return true;
            }

            const payload = buildAutomodRulePayloadFromDraft(draft, interaction.user.id);

            if (typeof client.upsertAutomodRule !== 'function') {
                await interaction.reply({ content: 'Automod storage is not available in this build.', ephemeral: true });
                return true;
            }

            client.upsertAutomodRule(interaction.guild.id, payload);
            if (client.automodDrafts) client.automodDrafts.delete(automodDraftKey);

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_AUTOMOD,
                selectedAutomodRuleId: payload.id,
                notice: `Saved automod rule: ${payload.name}`
            }));
            return true;
        }

        // Modstats: Edit user stats
        if (interaction.customId.startsWith(MANAGE_MODSTATS_EDIT_PREFIX)) {
            const userId = interaction.customId.slice(MANAGE_MODSTATS_EDIT_PREFIX.length);
            
            const selectRow = new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(`${MANAGE_MODSTATS_EDIT_PERIOD_PREFIX}${userId}`)
                    .setPlaceholder('Select time period to edit')
                    .addOptions([
                        { label: 'Last 7 Days', value: '7d', description: 'Edit 7-day stats' },
                        { label: 'Last 30 Days', value: '30d', description: 'Edit 30-day stats' },
                        { label: 'All Time', value: 'all', description: 'Edit all-time stats' }
                    ])
            );

            await interaction.reply({
                content: `Select which time period to edit for <@${userId}>:`,
                components: [selectRow],
                ephemeral: true
            });
            return true;
        }

        // Modstats: Handle time period selection
        if (interaction.customId.startsWith(MANAGE_MODSTATS_EDIT_PERIOD_PREFIX)) {
            const userId = interaction.customId.slice(MANAGE_MODSTATS_EDIT_PERIOD_PREFIX.length);
            // This will be handled in handleStringSelect
            return false;
        }

        // Modstats: Reset single user
        if (interaction.customId.startsWith(MANAGE_MODSTATS_RESET_USER_PREFIX)) {
            const userId = interaction.customId.slice(MANAGE_MODSTATS_RESET_USER_PREFIX.length);
            
            if (!client.modStatsOverrides) {
                client.modStatsOverrides = new Map();
            }
            if (!client.modStatsOverrides.has(interaction.guild.id)) {
                client.modStatsOverrides.set(interaction.guild.id, new Map());
            }
            
            client.modStatsOverrides.get(interaction.guild.id).set(userId, createZeroModstatsOverride());
            client.saveDiscordModstats();

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_MODSTATS,
                selectedModstatsUserId: userId,
                notice: `Reset modstats for <@${userId}>.`
            }));
            return true;
        }

        // Modstats: Reset all
        if (interaction.customId === MANAGE_MODSTATS_RESET_ALL_ID) {
            if (!client.modStatsOverrides) {
                client.modStatsOverrides = new Map();
            }
            
            const resetOverrides = new Map();
            for (const moderatorId of getGuildModeratorIds(client, interaction.guild.id)) {
                resetOverrides.set(moderatorId, createZeroModstatsOverride());
            }
            client.modStatsOverrides.set(interaction.guild.id, resetOverrides);
            client.saveDiscordModstats();

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_MODSTATS,
                notice: 'Reset all modstats for the entire server.'
            }));
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_EDIT_PREFIX)) {
            const ruleKey = interaction.customId.slice(MANAGE_EDIT_PREFIX.length);
            const rules = client.getInfractionRules(interaction.guild.id);
            const rule = rules[ruleKey];
            if (!rule) {
                await interaction.reply({ content: 'Unknown infraction rule.', ephemeral: true });
                return true;
            }

            const modal = new ModalBuilder()
                .setCustomId(`${MANAGE_MODAL_PREFIX}${ruleKey}`)
                .setTitle(`Edit ${rule.label}`);

            const stepsInput = new TextInputBuilder()
                .setCustomId(MODAL_STEPS_INPUT_ID)
                .setLabel('Escalation steps (one per line)')
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(true)
                .setValue(ruleToModalText(rule));

            modal.addComponents(new ActionRowBuilder().addComponents(stepsInput));
            await interaction.showModal(modal);
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_REMOVE_PREFIX)) {
            const payload = interaction.customId.slice(MANAGE_REMOVE_PREFIX.length);
            const separatorIndex = payload.lastIndexOf(':');
            const userId = separatorIndex === -1 ? null : payload.slice(0, separatorIndex);
            const caseNumber = separatorIndex === -1 ? null : payload.slice(separatorIndex + 1);

            if (!userId || !caseNumber) {
                await interaction.reply({ content: 'That infraction removal request is invalid.', ephemeral: true });
                return true;
            }

            const removedLog = typeof client.removeModLogCase === 'function'
                ? client.removeModLogCase(interaction.guild.id, caseNumber, userId)
                : null;

            if (!removedLog) {
                await interaction.reply({ content: 'That case could not be found or no longer belongs to this user.', ephemeral: true });
                return true;
            }

            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_USER_INFRACTIONS,
                selectedUserId: userId,
                notice: `Removed Case ${removedLog.caseNumber ?? removedLog.caseId} for <@${userId}>.`
            }));
            return true;
        }

        const ruleKey = interaction.customId.slice(MANAGE_RESET_PREFIX.length);
        const reset = client.resetInfractionRule(interaction.guild.id, ruleKey);
        if (!reset) {
            await interaction.reply({ content: 'Unknown infraction rule.', ephemeral: true });
            return true;
        }

        await interaction.update(buildManagePayload(client, interaction.guild.id, {
            panel: MANAGE_PANEL_RULES,
            selectedRuleKey: ruleKey
        }));
        return true;
    },
    async handleUserSelect({ client, interaction }) {
        if (interaction.customId !== MANAGE_USER_SELECT_ID
            && interaction.customId !== MANAGE_MODSTATS_USER_SELECT_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_ALLOWED_USERS_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_IGNORED_USERS_ID) return false;
        if (!interaction.guild) {
            await interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_ALLOWED_USERS_ID || interaction.customId === MANAGE_AUTOMOD_DRAFT_IGNORED_USERS_ID) {
            const draftKey = getAutomodDraftKey(interaction.guild.id, interaction.user.id);
            const draft = client.automodDrafts?.get(draftKey);
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            if (interaction.customId === MANAGE_AUTOMOD_DRAFT_ALLOWED_USERS_ID) {
                draft.allowedUserIds = [...new Set(interaction.values.map(String))];
                draft.ignoredUserIds = draft.ignoredUserIds.filter(id => !draft.allowedUserIds.includes(id));
            } else {
                draft.ignoredUserIds = [...new Set(interaction.values.map(String))];
                draft.allowedUserIds = draft.allowedUserIds.filter(id => !draft.ignoredUserIds.includes(id));
            }

            client.automodDrafts.set(draftKey, draft);
            await interaction.update({
                content: 'Updated user filters.',
                ...buildAutomodUserFiltersPayload(draft)
            });
            return true;
        }

        const selectedUserId = interaction.values?.[0];
        
        if (interaction.customId === MANAGE_MODSTATS_USER_SELECT_ID) {
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_MODSTATS,
                selectedModstatsUserId: selectedUserId
            }));
        } else {
            await interaction.update(buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_USER_INFRACTIONS,
                selectedUserId
            }));
        }
        return true;
    },
    async handleChannelSelect({ client, interaction }) {
        if (interaction.customId !== MANAGE_AUTOMOD_DRAFT_ALLOWED_CHANNELS_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_IGNORED_CHANNELS_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_LOG_CHANNEL_ID) return false;

        if (!interaction.guild) {
            await interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            return true;
        }

        const draftKey = getAutomodDraftKey(interaction.guild.id, interaction.user.id);
        const draft = client.automodDrafts?.get(draftKey);
        if (!draft) {
            await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_ALLOWED_CHANNELS_ID) {
            draft.allowedChannelIds = [...new Set(interaction.values.map(String))];
            draft.ignoredChannelIds = draft.ignoredChannelIds.filter(id => !draft.allowedChannelIds.includes(id));
        } else if (interaction.customId === MANAGE_AUTOMOD_DRAFT_IGNORED_CHANNELS_ID) {
            draft.ignoredChannelIds = [...new Set(interaction.values.map(String))];
            draft.allowedChannelIds = draft.allowedChannelIds.filter(id => !draft.ignoredChannelIds.includes(id));
        } else {
            draft.logChannelId = String(interaction.values?.[0] || '').trim();
        }

        client.automodDrafts.set(draftKey, draft);
        await interaction.update(buildManagePayload(client, interaction.guild.id, {
            panel: MANAGE_PANEL_AUTOMOD,
            automodDraft: draft,
            notice: 'Updated channel filters.'
        }));
        return true;
    },
    async handleRoleSelect({ client, interaction }) {
        if (interaction.customId !== MANAGE_AUTOMOD_DRAFT_ALLOWED_ROLES_ID
            && interaction.customId !== MANAGE_AUTOMOD_DRAFT_IGNORED_ROLES_ID
            && !interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_ALLOWED_ROLES_PREFIX)
            && !interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_IGNORED_ROLES_PREFIX)) return false;

        if (!interaction.guild) {
            await interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_ALLOWED_ROLES_PREFIX)
            || interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_IGNORED_ROLES_PREFIX)) {
            const isAllowed = interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_ALLOWED_ROLES_PREFIX);
            const ruleId = interaction.customId.slice(
                isAllowed
                    ? MANAGE_BLACKLISTED_EMOJIS_ALLOWED_ROLES_PREFIX.length
                    : MANAGE_BLACKLISTED_EMOJIS_IGNORED_ROLES_PREFIX.length
            );

            const existingRule = client.getAutomodRules(interaction.guild.id)
                .find(rule => rule.id === ruleId && String(rule?.type || '').trim().toLowerCase() === 'blacklisted_emojis');
            if (!existingRule) {
                await interaction.reply({ content: 'That blacklist rule no longer exists.', ephemeral: true });
                return true;
            }

            if (typeof client.upsertAutomodRule !== 'function') {
                await interaction.reply({ content: 'Automod storage is not available in this build.', ephemeral: true });
                return true;
            }

            const nextAllowed = isAllowed
                ? [...new Set(interaction.values.map(String))]
                : [...new Set((existingRule.allowedRoleIds || []).map(String))];
            const nextIgnored = isAllowed
                ? [...new Set((existingRule.ignoredRoleIds || []).map(String))]
                : [...new Set(interaction.values.map(String))];

            const normalizedAllowed = nextAllowed.filter(id => !nextIgnored.includes(id));
            const normalizedIgnored = nextIgnored.filter(id => !normalizedAllowed.includes(id));

            const updatedRule = {
                ...existingRule,
                allowedRoleIds: normalizedAllowed,
                ignoredRoleIds: normalizedIgnored
            };
            client.upsertAutomodRule(interaction.guild.id, updatedRule);

            await interaction.update(buildBlacklistedEmojisRoleFiltersPayload(updatedRule, 'Updated role filters.'));
            return true;
        }

        const draftKey = getAutomodDraftKey(interaction.guild.id, interaction.user.id);
        const draft = client.automodDrafts?.get(draftKey);
        if (!draft) {
            await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
            return true;
        }

        if (interaction.customId === MANAGE_AUTOMOD_DRAFT_ALLOWED_ROLES_ID) {
            draft.allowedRoleIds = [...new Set(interaction.values.map(String))];
            draft.ignoredRoleIds = draft.ignoredRoleIds.filter(id => !draft.allowedRoleIds.includes(id));
        } else {
            draft.ignoredRoleIds = [...new Set(interaction.values.map(String))];
            draft.allowedRoleIds = draft.allowedRoleIds.filter(id => !draft.ignoredRoleIds.includes(id));
        }

        client.automodDrafts.set(draftKey, draft);

        const hasExistingRule = typeof client.getAutomodRules === 'function'
            ? client.getAutomodRules(interaction.guild.id).some(rule => rule.id === draft.id)
            : false;
        if (hasExistingRule && typeof client.upsertAutomodRule === 'function') {
            const payload = buildAutomodRulePayloadFromDraft(draft, interaction.user.id);
            client.upsertAutomodRule(interaction.guild.id, payload);
        }

        await interaction.update({
            content: hasExistingRule
                ? 'Updated role filters and saved them to this rule.'
                : 'Updated role filters.',
            ...buildAutomodRoleFiltersPayload(draft)
        });
        return true;
    },
    async handleModalSubmit({ client, interaction }) {
        if (!interaction.customId.startsWith(MANAGE_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_MODSTATS_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_AUTOMOD_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_AUTOMOD_CUSTOM_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_SECURITY_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_EMBEDS_MAIN_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_EMBEDS_IMAGE_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_EMBEDS_ADVANCED_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_EMBEDS_FIELDS_MODAL_PREFIX)
            && !interaction.customId.startsWith(MANAGE_USER_INFRACTIONS_AUTO_RESET_MODAL_PREFIX)) return false;
        if (!interaction.guild) {
            await interaction.reply({ content: 'This action must be used in a server channel.', ephemeral: true });
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_USER_INFRACTIONS_AUTO_RESET_MODAL_PREFIX)) {
            const intervalMonths = Number(interaction.fields.getTextInputValue(MODAL_INFRACTION_RESET_INTERVAL_INPUT_ID).trim());
            const startDate = interaction.fields.getTextInputValue(MODAL_INFRACTION_RESET_START_DATE_INPUT_ID).trim();
            const startTime = interaction.fields.getTextInputValue(MODAL_INFRACTION_RESET_START_TIME_INPUT_ID).trim();
            const timezone = interaction.fields.getTextInputValue(MODAL_INFRACTION_RESET_TIMEZONE_INPUT_ID).trim() || 'EST';

            if (!Number.isInteger(intervalMonths) || intervalMonths < 1 || intervalMonths > 24) {
                await interaction.reply({ content: 'Please enter a valid interval between 1 and 24 months.', ephemeral: true });
                return true;
            }

            if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
                await interaction.reply({ content: 'Please use a valid date format: YYYY-MM-DD.', ephemeral: true });
                return true;
            }

            if (!/^\d{1,2}:\d{2}$/.test(startTime)) {
                await interaction.reply({ content: 'Please use a valid time format: HH:MM.', ephemeral: true });
                return true;
            }

            const schedule = typeof client.setInfractionResetSchedule === 'function'
                ? client.setInfractionResetSchedule(interaction.guild.id, {
                    enabled: true,
                    intervalMonths,
                    startDate,
                    startTime,
                    timezone
                })
                : null;

            if (!schedule) {
                await interaction.reply({ content: 'The auto-reset scheduler is not available in this build.', ephemeral: true });
                return true;
            }

            if (typeof client.scheduleInfractionResetForGuild === 'function') {
                client.scheduleInfractionResetForGuild(interaction.guild.id);
            }

            const nextRunLabel = schedule.nextRunAt ? new Date(schedule.nextRunAt).toISOString().replace('T', ' ').replace('Z', ' UTC') : 'Not scheduled yet';
            await interaction.reply({
                ...buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_USER_INFRACTIONS,
                    notice: `Automatic infraction resets are enabled every ${intervalMonths} month(s), starting ${startDate} ${startTime} ${timezone}. Next reset: ${nextRunLabel}.`
                }),
                ephemeral: true
            });
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_SECURITY_MODAL_PREFIX)) {
            try {
                if (!hasSecurityBackend(client)) {
                    await interaction.reply({
                        content: 'Security backend is not loaded yet. Pull latest changes and restart the bot.',
                        ephemeral: true
                    });
                    return true;
                }

                const modalType = interaction.customId.slice(MANAGE_SECURITY_MODAL_PREFIX.length);
                const settings = client.getSecuritySettings(interaction.guild.id);

                if (modalType === 'account_age') {
                    const rawDays = interaction.fields.getTextInputValue(MODAL_SECURITY_ACCOUNT_AGE_DAYS_INPUT_ID).trim();
                    const minAgeDays = Number(rawDays);
                    if (!Number.isInteger(minAgeDays) || minAgeDays < 0 || minAgeDays > 3650) {
                        await interaction.reply({ content: 'Please provide a whole number of days between 0 and 3650.', ephemeral: true });
                        return true;
                    }

                    client.updateSecuritySettings(interaction.guild.id, {
                        accountAge: {
                            ...settings.accountAge,
                            minAgeDays
                        }
                    });

                    await interaction.reply({
                        ...buildManagePayload(client, interaction.guild.id, {
                            panel: MANAGE_PANEL_SECURITY,
                            selectedSecuritySection: MANAGE_SECURITY_SECTION_ACCOUNT_AGE,
                            notice: `Updated minimum account age to ${minAgeDays} day(s).`
                        }),
                        ephemeral: true
                    });
                    return true;
                }

                if (modalType === 'whitelist') {
                    const rawWhitelist = interaction.fields.getTextInputValue(MODAL_SECURITY_WHITELIST_INPUT_ID).trim();
                    const whitelistedUserIds = parseSecurityUserIds(rawWhitelist);

                    client.updateSecuritySettings(interaction.guild.id, {
                        accountAge: {
                            ...settings.accountAge,
                            whitelistedUserIds
                        }
                    });

                    await interaction.reply({
                        ...buildManagePayload(client, interaction.guild.id, {
                            panel: MANAGE_PANEL_SECURITY,
                            selectedSecuritySection: MANAGE_SECURITY_SECTION_ACCOUNT_AGE,
                            notice: `Updated whitelist with ${whitelistedUserIds.length} user ID(s).`
                        }),
                        ephemeral: true
                    });
                    return true;
                }

                if (modalType === 'join_filter_keywords') {
                    const rawKeywords = interaction.fields.getTextInputValue(MODAL_SECURITY_JOIN_FILTER_KEYWORDS_INPUT_ID).trim();
                    const keywords = parseJoinFilterKeywords(rawKeywords);
                    const joinFilter = settings.joinFilter && typeof settings.joinFilter === 'object'
                        ? settings.joinFilter
                        : { enabled: true, keywordBlacklist: [] };

                    client.updateSecuritySettings(interaction.guild.id, {
                        joinFilter: {
                            ...joinFilter,
                            keywordBlacklist: keywords
                        }
                    });

                    await interaction.reply({
                        ...buildManagePayload(client, interaction.guild.id, {
                            panel: MANAGE_PANEL_SECURITY,
                            selectedSecuritySection: MANAGE_SECURITY_SECTION_JOIN_FILTER,
                            notice: `Updated join filter with ${keywords.length} keyword(s).`
                        }),
                        ephemeral: true
                    });
                    return true;
                }
            } catch (err) {
                console.error('[Manage Security] Modal submit failed:', err);
                if (interaction.replied || interaction.deferred) {
                    await interaction.followUp({ content: `Security modal failed: ${err.message || 'Unknown error'}`, ephemeral: true }).catch(() => null);
                } else {
                    await interaction.reply({ content: `Security modal failed: ${err.message || 'Unknown error'}`, ephemeral: true }).catch(() => null);
                }
                return true;
            }
        }

        if (interaction.customId.startsWith(MANAGE_BLACKLISTED_EMOJIS_MODAL_PREFIX)) {
            try {
                const draftId = interaction.customId.slice(MANAGE_BLACKLISTED_EMOJIS_MODAL_PREFIX.length);
                const name = interaction.fields.getTextInputValue(MODAL_BLACKLISTED_EMOJIS_NAME_INPUT_ID).trim();
                const emojiList = parseBlacklistedEmojiList(interaction.fields.getTextInputValue(MODAL_BLACKLISTED_EMOJIS_LIST_INPUT_ID));

                if (!emojiList.length) {
                    await interaction.reply({ content: 'Add at least one emoji to blacklist.', ephemeral: true });
                    return true;
                }

                const unsupportedShortcodes = findUnsupportedEmojiShortcodes(emojiList);
                if (unsupportedShortcodes.length) {
                    await interaction.reply({
                        content: `Unsupported emoji format: ${unsupportedShortcodes.join(', ')}. Use the actual emoji character (example: 🍆) or a custom emoji like <:name:id>.`,
                        ephemeral: true
                    });
                    return true;
                }

                const existingRule = draftId && draftId !== 'new'
                    ? client.getAutomodRules(interaction.guild.id).find(rule => rule.id === draftId)
                    : null;

                if (typeof client.upsertAutomodRule !== 'function') {
                    await interaction.reply({ content: 'Automod storage is not available in this build.', ephemeral: true });
                    return true;
                }

                const generatedId = `am_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
                const payload = buildAutomodRulePayloadFromDraft({
                    id: existingRule?.id || (draftId && draftId !== 'new' ? draftId : generatedId),
                    name: name || 'Blacklisted Reactions',
                    type: 'blacklisted_emojis',
                    trigger: '',
                    matchType: 'contains',
                    actions: ['delete'],
                    action: 'delete',
                    timeoutDuration: '10m',
                    enabled: existingRule ? existingRule.enabled !== false : true,
                    ignoreAdmins: existingRule ? existingRule.ignoreAdmins !== false : true,
                    allowedChannelIds: existingRule?.allowedChannelIds || [],
                    ignoredChannelIds: existingRule?.ignoredChannelIds || [],
                    allowedRoleIds: existingRule?.allowedRoleIds || [],
                    ignoredRoleIds: existingRule?.ignoredRoleIds || [],
                    allowedUserIds: existingRule?.allowedUserIds || [],
                    ignoredUserIds: existingRule?.ignoredUserIds || [],
                    custom: {
                        ...(sanitizeCustomByType('blacklisted_emojis', existingRule?.custom) || {}),
                        blacklistedEmojis: emojiList
                    },
                    logChannelId: String(existingRule?.logChannelId || '').trim(),
                    customResponse: String(existingRule?.customResponse || '').trim(),
                    createdBy: String(existingRule?.createdBy || interaction.user.id),
                    createdAt: String(existingRule?.createdAt || new Date().toISOString())
                }, interaction.user.id);

                client.upsertAutomodRule(interaction.guild.id, payload);

                await interaction.reply({
                    ...buildManagePayload(client, interaction.guild.id, {
                        panel: MANAGE_PANEL_BLACKLISTED_EMOJIS,
                        selectedAutomodRuleId: payload.id,
                        notice: existingRule ? 'Updated the selected emoji blacklist.' : 'Created a new emoji blacklist.'
                    }),
                    ephemeral: true
                });
                return true;
            } catch (err) {
                console.error('[Manage Blacklisted Emojis] Modal submit failed:', err);
                if (interaction.replied || interaction.deferred) {
                    await interaction.followUp({ content: `Blacklisted reactions save failed: ${err.message || 'Unknown error'}`, ephemeral: true }).catch(() => null);
                } else {
                    await interaction.reply({ content: `Blacklisted reactions save failed: ${err.message || 'Unknown error'}`, ephemeral: true }).catch(() => null);
                }
                return true;
            }
        }

        if (interaction.customId.startsWith(MANAGE_EMBEDS_IMAGE_MODAL_PREFIX)) {
            const draftId = interaction.customId.slice(MANAGE_EMBEDS_IMAGE_MODAL_PREFIX.length);
            const draft = getEmbedDraft(interaction.guild.id, interaction.user.id);
            if (!draft || draft.id !== draftId) {
                await interaction.reply({ content: 'This embed draft has expired. Select the embed again.', ephemeral: true });
                return true;
            }
            const imageUrl = interaction.fields.getTextInputValue(MODAL_EMBED_IMAGE_INPUT_ID).trim();
            if (imageUrl) {
                try {
                    const parsed = new URL(imageUrl);
                    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid image protocol');
                } catch {
                    await interaction.reply({ content: 'Enter a valid HTTP or HTTPS image link, or leave it blank to remove the image.', ephemeral: true });
                    return true;
                }
            }
            draft.imageUrl = imageUrl;
            draft.extra = { ...draft.extra };
            delete draft.extra.image;
            delete draft.extra.imageUrl;
            draft.updatedAt = new Date().toISOString();
            setEmbedDraft(interaction.guild.id, interaction.user.id, draft);
            setEmbedSelectedId(interaction.guild.id, interaction.user.id, draft.id);
            await interaction.reply({
                ...buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_EMBEDS,
                    selectedEmbedId: draft.id,
                    embedDraft: draft,
                    notice: 'Updated embed image. Press Save / Sync when ready.'
                }),
                ephemeral: true
            });
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_EMBEDS_MAIN_MODAL_PREFIX)) {
            const draftId = interaction.customId.slice(MANAGE_EMBEDS_MAIN_MODAL_PREFIX.length);
            const draft = getEmbedDraft(interaction.guild.id, interaction.user.id) || createDefaultEmbedDraft(interaction.user.id);
            if (draft.id !== draftId) {
                draft.id = draftId;
            }

            draft.guildId = interaction.guild.id;
            draft.name = interaction.fields.getTextInputValue(MODAL_EMBED_NAME_INPUT_ID).trim();
            draft.channelId = parseEmbedChannelId(interaction.fields.getTextInputValue(MODAL_EMBED_CHANNEL_INPUT_ID));
            draft.title = interaction.fields.getTextInputValue(MODAL_EMBED_TITLE_INPUT_ID).trim();
            draft.description = interaction.fields.getTextInputValue(MODAL_EMBED_DESCRIPTION_INPUT_ID).trim();
            draft.color = interaction.fields.getTextInputValue(MODAL_EMBED_COLOR_INPUT_ID).trim() || draft.color || '#57F287';
            draft.updatedAt = new Date().toISOString();
            setEmbedDraft(interaction.guild.id, interaction.user.id, draft);
            setEmbedSelectedId(interaction.guild.id, interaction.user.id, draft.id);

            await interaction.reply({
                ...buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_EMBEDS,
                    selectedEmbedId: draft.id,
                    embedDraft: draft,
                    notice: 'Updated embed draft fields. Press Save / Sync when ready.'
                }),
                ephemeral: true
            });
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_EMBEDS_ADVANCED_MODAL_PREFIX)) {
            const draftId = interaction.customId.slice(MANAGE_EMBEDS_ADVANCED_MODAL_PREFIX.length);
            const draft = getEmbedDraft(interaction.guild.id, interaction.user.id) || createDefaultEmbedDraft(interaction.user.id);
            if (draft.id !== draftId) {
                draft.id = draftId;
            }

            draft.extra = loadEmbedAdvanced(interaction.fields.getTextInputValue(MODAL_EMBED_ADVANCED_JSON_INPUT_ID));
            draft.updatedAt = new Date().toISOString();
            setEmbedDraft(interaction.guild.id, interaction.user.id, draft);
            setEmbedSelectedId(interaction.guild.id, interaction.user.id, draft.id);

            await interaction.reply({
                ...buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_EMBEDS,
                    selectedEmbedId: draft.id,
                    embedDraft: draft,
                    notice: 'Updated advanced embed JSON. Press Save / Sync when ready.'
                }),
                ephemeral: true
            });
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_EMBEDS_FIELDS_MODAL_PREFIX)) {
            const draftId = interaction.customId.slice(MANAGE_EMBEDS_FIELDS_MODAL_PREFIX.length);
            const draft = getEmbedDraft(interaction.guild.id, interaction.user.id) || createDefaultEmbedDraft(interaction.user.id);
            if (draft.id !== draftId) {
                draft.id = draftId;
            }

            try {
                draft.fields = parseEmbedFieldsJson(interaction.fields.getTextInputValue(MODAL_EMBED_FIELDS_JSON_INPUT_ID));
            } catch (err) {
                await interaction.reply({ content: err.message || 'Invalid fields JSON.', ephemeral: true });
                return true;
            }

            draft.updatedAt = new Date().toISOString();
            setEmbedDraft(interaction.guild.id, interaction.user.id, draft);
            setEmbedSelectedId(interaction.guild.id, interaction.user.id, draft.id);

            await interaction.reply({
                ...buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_EMBEDS,
                    selectedEmbedId: draft.id,
                    embedDraft: draft,
                    notice: 'Updated embed fields JSON. Press Save / Sync when ready.'
                }),
                ephemeral: true
            });
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_AUTOMOD_CUSTOM_MODAL_PREFIX)) {
            const draftKey = getAutomodDraftKey(interaction.guild.id, interaction.user.id);
            const draft = client.automodDrafts?.get(draftKey);
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            const customA = interaction.fields.getTextInputValue(MODAL_AUTOMOD_CUSTOM_A_ID).trim();
            let customB = '';
            try {
                customB = interaction.fields.getTextInputValue(MODAL_AUTOMOD_CUSTOM_B_ID).trim();
            } catch (_) {
                customB = '';
            }
            let customResponse = '';
            try {
                customResponse = interaction.fields.getTextInputValue(MODAL_AUTOMOD_CUSTOM_RESPONSE_INPUT_ID).trim();
            } catch (_) {
                customResponse = '';
            }
            let customC = '';
            try {
                customC = interaction.fields.getTextInputValue(MODAL_AUTOMOD_CUSTOM_C_ID).trim();
            } catch (_) {
                customC = '';
            }

            const nextCustom = { ...(draft.custom || {}) };
            const errors = [];

            if (draft.type === 'mentions_cooldown') {
                const maxMentions = parsePositiveIntInput(customA, 'Max Mentions', 1);
                const windowSeconds = parsePositiveIntInput(customB, 'Window Seconds', 1);
                if (maxMentions.error) errors.push(maxMentions.error);
                if (windowSeconds.error) errors.push(windowSeconds.error);
                if (!errors.length) {
                    nextCustom.maxMentions = maxMentions.value;
                    nextCustom.windowSeconds = windowSeconds.value;
                }
            } else if (draft.type === 'reaction_cooldown') {
                const maxDifferentMessages = parsePositiveIntInput(customA, 'Max Different Messages', 1);
                const windowSeconds = parsePositiveIntInput(customB, 'Window Seconds', 1);
                const cooldownSeconds = parsePositiveIntInput(customC, 'Cooldown Seconds', 1);
                if (maxDifferentMessages.error) errors.push(maxDifferentMessages.error);
                if (windowSeconds.error) errors.push(windowSeconds.error);
                if (cooldownSeconds.error) errors.push(cooldownSeconds.error);
                if (!errors.length) {
                    nextCustom.maxDifferentMessages = maxDifferentMessages.value;
                    nextCustom.windowSeconds = windowSeconds.value;
                    nextCustom.cooldownSeconds = cooldownSeconds.value;
                }
            } else if (draft.type === 'fast_message_spam') {
                const maxMessages = parsePositiveIntInput(customA, 'Max Messages', 2);
                const windowSeconds = parsePositiveIntInput(customB, 'Window Seconds', 1);
                if (maxMessages.error) errors.push(maxMessages.error);
                if (windowSeconds.error) errors.push(windowSeconds.error);
                if (!errors.length) {
                    nextCustom.maxMessages = maxMessages.value;
                    nextCustom.windowSeconds = windowSeconds.value;
                }
            } else if (draft.type === 'anti_newline') {
                const maxNewlines = parsePositiveIntInput(customA, 'Max Newlines', 1);
                if (maxNewlines.error) errors.push(maxNewlines.error);
                else nextCustom.maxNewlines = maxNewlines.value;
            } else if (draft.type === 'character_count') {
                const maxCharacters = parsePositiveIntInput(customA, 'Max Characters', 25);
                if (maxCharacters.error) errors.push(maxCharacters.error);
                else nextCustom.maxCharacters = maxCharacters.value;
            } else if (draft.type === 'emoji_spam') {
                const maxEmojis = parsePositiveIntInput(customA, 'Max Emojis', 1);
                if (maxEmojis.error) errors.push(maxEmojis.error);
                else nextCustom.maxEmojis = maxEmojis.value;
            } else if (draft.type === 'word_blacklist') {
                nextCustom.bannedWordsWildcard = customA
                    ? customA.split(',').map(v => v.trim()).filter(Boolean)
                    : [];
                nextCustom.bannedWordsExact = customB
                    ? customB.split(',').map(v => v.trim()).filter(Boolean)
                    : [];
            } else if (draft.type === 'anti_links') {
                const deleteAllLinks = ['true', '1', 'yes', 'on'].includes(customA.toLowerCase());
                nextCustom.deleteAllLinks = deleteAllLinks;
                nextCustom.allowedLinks = customB
                    ? customB.split(',').map(v => v.trim()).filter(Boolean)
                    : [];
            } else if (draft.type === 'invite_links') {
                nextCustom.allowedInvites = customA
                    ? customA.split(',').map(v => v.trim()).filter(Boolean)
                    : [];
            }

            if (errors.length) {
                await interaction.reply({ content: `Could not save custom settings:\n${errors.map(error => `- ${error}`).join('\n')}`, ephemeral: true });
                return true;
            }

            draft.custom = sanitizeCustomByType(draft.type, nextCustom);
            draft.customResponse = customResponse.slice(0, 200);
            client.automodDrafts.set(draftKey, draft);

            await interaction.reply({
                ...buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_AUTOMOD,
                    automodDraft: draft,
                    notice: 'Updated custom settings.'
                }),
                ephemeral: true
            });
            return true;
        }

        if (interaction.customId.startsWith(MANAGE_AUTOMOD_MODAL_PREFIX)) {
            const draftKey = getAutomodDraftKey(interaction.guild.id, interaction.user.id);
            const draft = client.automodDrafts?.get(draftKey);
            if (!draft) {
                await interaction.reply({ content: 'No active automod draft found. Open Automod panel and create/edit a rule first.', ephemeral: true });
                return true;
            }

            if (draft.type === 'forum_automod') {
                const words = interaction.fields.getTextInputValue(MODAL_AUTOMOD_TRIGGER_INPUT_ID).trim();
                if (!words.split(/[,\n]+/).every(word => /^[\p{L}\p{N}_]+$/u.test(word.trim()))) {
                    await interaction.reply({ content: 'Enter non-empty, comma-separated whole words.', ephemeral: true });
                    return true;
                }
                draft.trigger = words;
                client.automodDrafts.set(draftKey, draft);
                await interaction.reply({
                    ...buildManagePayload(client, interaction.guild.id, {
                        panel: MANAGE_PANEL_AUTOMOD, automodDraft: draft, notice: 'Updated Forum Automod words.'
                    }),
                    ephemeral: true
                });
                return true;
            }

            const nameField = interaction.fields.getTextInputValue(MODAL_AUTOMOD_NAME_INPUT_ID).trim();
            const triggerField = interaction.fields.getTextInputValue(MODAL_AUTOMOD_TRIGGER_INPUT_ID).trim();
            const actionField = interaction.fields.getTextInputValue(MODAL_AUTOMOD_ACTION_INPUT_ID).trim().toLowerCase();
            const timeoutField = (interaction.fields.getTextInputValue(MODAL_AUTOMOD_TIMEOUT_INPUT_ID) || '').trim();

            const name = nameField || draft.name;
            const type = draft.type;
            const trigger = triggerField;

            if (type === 'blacklisted_emojis') {
                const blacklistedEmojis = parseBlacklistedEmojiList(trigger);
                if (!blacklistedEmojis.length) {
                    await interaction.reply({ content: 'Blacklisted reaction rules require at least one emoji.', ephemeral: true });
                    return true;
                }

                const unsupportedShortcodes = findUnsupportedEmojiShortcodes(blacklistedEmojis);
                if (unsupportedShortcodes.length) {
                    await interaction.reply({
                        content: `Unsupported emoji format: ${unsupportedShortcodes.join(', ')}. Use the actual emoji character (example: 🍆) or a custom emoji like <:name:id>.`,
                        ephemeral: true
                    });
                    return true;
                }

                draft.name = name;
                draft.type = type;
                draft.trigger = '';
                draft.actions = ['delete'];
                draft.action = 'delete';
                draft.timeoutDuration = '10m';
                draft.custom = sanitizeCustomByType(type, {
                    ...(draft.custom || {}),
                    blacklistedEmojis
                });
                client.automodDrafts.set(draftKey, draft);

                await interaction.reply({
                    ...buildManagePayload(client, interaction.guild.id, {
                        panel: MANAGE_PANEL_AUTOMOD,
                        automodDraft: draft,
                        notice: 'Updated blacklisted reaction rule fields.'
                    }),
                    ephemeral: true
                });
                return true;
            }

            const parsed = parseAutomodActionsInput(actionField);
            if (parsed.invalid.length) {
                await interaction.reply({
                    content: `Unknown actions: ${parsed.invalid.join(', ')}. Valid actions: ${AUTOMOD_ACTION_ORDER.join(', ')}`,
                    ephemeral: true
                });
                return true;
            }
            const parsedActions = parsed.actions;

            if (type === 'keyword' && !trigger) {
                await interaction.reply({ content: 'Keyword rules require a trigger phrase.', ephemeral: true });
                return true;
            }

            const timeoutDuration = timeoutField || draft.timeoutDuration || '10m';
            if (parsedActions.includes('timeout') && !parseDurationMs(timeoutDuration)) {
                await interaction.reply({ content: 'Timeout action requires a valid duration like 5m, 1h, 2d.', ephemeral: true });
                return true;
            }

            const effectiveActions = type === 'reaction_cooldown' ? ['delete'] : parsedActions;

            draft.name = name;
            draft.type = type;
            draft.trigger = trigger;
            draft.actions = effectiveActions;
            draft.action = effectiveActions[0];
            draft.timeoutDuration = timeoutDuration;
            draft.custom = sanitizeCustomByType(draft.type, draft.custom);
            client.automodDrafts.set(draftKey, draft);

            await interaction.reply({
                ...buildManagePayload(client, interaction.guild.id, {
                    panel: MANAGE_PANEL_AUTOMOD,
                    automodDraft: draft,
                    notice: 'Updated automod draft fields.'
                }),
                ephemeral: true
            });
            return true;
        }

        // Modstats: Save edited stats
        if (interaction.customId.startsWith(MANAGE_MODSTATS_MODAL_PREFIX)) {
            const modalPayload = interaction.customId.slice(MANAGE_MODSTATS_MODAL_PREFIX.length);
            const parts = modalPayload.split(':');
            const userId = parts[0];
            const timePeriod = parts[1] || 'all';
            // parts[2] is the random number suffix, ignore it

            const mutesStr = interaction.fields.getTextInputValue(MODAL_MODSTATS_MUTES_INPUT_ID).trim();
            const bansStr = interaction.fields.getTextInputValue(MODAL_MODSTATS_BANS_INPUT_ID).trim();
            const kicksStr = interaction.fields.getTextInputValue(MODAL_MODSTATS_KICKS_INPUT_ID).trim();
            const warnsStr = interaction.fields.getTextInputValue(MODAL_MODSTATS_WARNS_INPUT_ID).trim();

            const mutes = Math.max(0, parseInt(mutesStr, 10) || 0);
            const bans = Math.max(0, parseInt(bansStr, 10) || 0);
            const kicks = Math.max(0, parseInt(kicksStr, 10) || 0);
            const warns = Math.max(0, parseInt(warnsStr, 10) || 0);

            if (!client.modStatsOverrides) {
                client.modStatsOverrides = new Map();
            }
            if (!client.modStatsOverrides.has(interaction.guild.id)) {
                client.modStatsOverrides.set(interaction.guild.id, new Map());
            }

            const userOverrides = client.modStatsOverrides.get(interaction.guild.id).get(userId) || {};
            userOverrides[timePeriod] = { mutes, bans, kicks, warns };
            client.modStatsOverrides.get(interaction.guild.id).set(userId, userOverrides);
            client.saveDiscordModstats();

            const periodLabel = timePeriod === '7d' ? 'Last 7 Days' : timePeriod === '30d' ? 'Last 30 Days' : 'All Time';
            const payload = buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_MODSTATS,
                selectedModstatsUserId: userId
            });
            await interaction.reply({
                ...payload,
                content: `Updated ${periodLabel} modstats for <@${userId}>: Mutes: ${mutes}, Bans: ${bans}, Kicks: ${kicks}, Warns: ${warns}`,
                ephemeral: true
            });
            return true;
        }

        const ruleKey = interaction.customId.slice(MANAGE_MODAL_PREFIX.length);
        const rules = client.getInfractionRules(interaction.guild.id);
        const existingRule = rules[ruleKey];
        if (!existingRule) {
            await interaction.reply({ content: 'Unknown infraction rule.', ephemeral: true });
            return true;
        }

        const stepsRaw = interaction.fields.getTextInputValue(MODAL_STEPS_INPUT_ID);
        const { steps, errors } = parseModalSteps(stepsRaw);
        if (errors.length) {
            await interaction.reply({
                content: `Could not save rule:\n${errors.slice(0, 6).map(error => `- ${error}`).join('\n')}`,
                ephemeral: true
            });
            return true;
        }

        client.setInfractionRule(interaction.guild.id, ruleKey, {
            label: existingRule.label,
            steps
        });

        await interaction.reply({
            content: `Updated ${existingRule.label} with ${steps.length} step(s).`,
            ...buildManagePayload(client, interaction.guild.id, {
                panel: MANAGE_PANEL_RULES,
                selectedRuleKey: ruleKey
            }),
            ephemeral: true
        });
        return true;
    }
};
