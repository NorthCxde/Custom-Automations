const fs = require('fs');
const path = require('path');
const { DateTime, IANAZone } = require('luxon');

class TimeInputError extends Error {}

const STYLES = [
    ['Short time', 't'], ['Long time', 'T'], ['Short date', 'd'],
    ['Long date', 'D'], ['Short date and time', 'f'], ['Long date and time', 'F'],
    ['Relative', 'R']
];

function isValidTimezone(zone) {
    return typeof zone === 'string' && (zone === 'UTC' || IANAZone.isValidZone(zone));
}

function createTimezoneStore(file) {
    let entries = {};
    if (fs.existsSync(file)) {
        entries = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (!entries || typeof entries !== 'object' || Array.isArray(entries)
            || Object.entries(entries).some(([id, zone]) => !/^\d+$/.test(id) || !isValidTimezone(zone))) {
            throw new Error('Invalid timezone preferences file');
        }
    }
    return {
        get: id => entries[String(id)] || null,
        set(id, zone) {
            id = String(id);
            if (!/^\d+$/.test(id) || !isValidTimezone(zone)) throw new Error('Invalid timezone preference');
            const next = { ...entries, [id]: zone };
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const temporary = `${file}.tmp`;
            fs.writeFileSync(temporary, JSON.stringify(next, null, 2), 'utf8');
            fs.renameSync(temporary, file);
            entries = next;
        }
    };
}

function parseDuration(input) {
    const text = input.trim().replace(/^in\s+/i, '');
    const regex = /(\d+)\s*(weeks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)/gi;
    let position = 0;
    let total = 0;
    let match;
    while ((match = regex.exec(text))) {
        if (text.slice(position, match.index).trim()) return null;
        const unit = match[2].toLowerCase()[0];
        const multiplier = { w: 604800, d: 86400, h: 3600, m: 60, s: 1 }[unit];
        total += Number(match[1]) * multiplier;
        position = regex.lastIndex;
    }
    if (!position || text.slice(position).trim()) return null;
    if (!Number.isSafeInteger(total) || total <= 0) throw new TimeInputError('Duration must be a positive, valid amount of time.');
    return total;
}

function resolveTime(input, timezone, now = Date.now()) {
    const text = String(input).trim();
    const duration = parseDuration(text);
    if (duration !== null) {
        const timestamp = Math.floor(now / 1000) + duration;
        if (!Number.isSafeInteger(timestamp) || !DateTime.fromSeconds(timestamp).isValid) throw new TimeInputError('That duration is too large.');
        return timestamp;
    }
    const datePattern = '(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})';
    const clockPattern = '(\\d{1,2})(?::(\\d{2})(?::(\\d{2}))?)?\\s*(AM|PM)?';
    const dateFirst = new RegExp(`^${datePattern}(?:\\s+${clockPattern})?$`, 'i').exec(text);
    const timeFirst = new RegExp(`^${clockPattern}\\s+${datePattern}$`, 'i').exec(text);
    const timeOnly = new RegExp(`^${clockPattern}$`, 'i').exec(text);
    if (!dateFirst && !timeFirst && !timeOnly) {
        throw new TimeInputError('Use a duration (e.g. 9h or 2h 30m), time (9:00 PM), or date (MM/DD/YYYY), optionally with a time.');
    }
    if (!timezone) throw new TimeInputError('Set your timezone with /timezone before using a clock time or date.');
    if (!isValidTimezone(timezone)) throw new TimeInputError('Your saved timezone is invalid. Set it again with /timezone.');

    const current = DateTime.fromMillis(now, { zone: timezone });
    const date = dateFirst ? dateFirst.slice(1, 4) : timeFirst ? timeFirst.slice(5, 8) : null;
    const clock = dateFirst ? dateFirst.slice(4, 8) : (timeFirst || timeOnly).slice(1, 5);
    let hour = clock[0] === undefined ? 0 : Number(clock[0]);
    const minute = Number(clock[1] || 0);
    const second = Number(clock[2] || 0);
    const meridiem = clock[3]?.toUpperCase();
    if ((meridiem && (hour < 1 || hour > 12)) || (!meridiem && hour > 23) || minute > 59 || second > 59) {
        throw new TimeInputError('Invalid clock time.');
    }
    if (meridiem) hour = hour % 12 + (meridiem === 'PM' ? 12 : 0);
    let day = date ? { month: Number(date[0]), day: Number(date[1]), year: Number(date[2]) }
        : { year: current.year, month: current.month, day: current.day };
    function toDateTime(parts) {
        const result = DateTime.fromObject({ ...parts, hour, minute, second, millisecond: 0 }, { zone: timezone });
        if (!result.isValid) throw new TimeInputError('Invalid calendar date or time.');
        if (result.year !== parts.year || result.month !== parts.month || result.day !== parts.day
            || result.hour !== hour || result.minute !== minute || result.second !== second) {
            throw new TimeInputError('That local time does not exist due to a timezone clock change.');
        }
        if (result.getPossibleOffsets().length > 1) throw new TimeInputError('That local time occurs twice due to a timezone clock change. Choose a different time.');
        return result;
    }
    let result = toDateTime(day);
    if (!date && result.toMillis() <= now) {
        const tomorrow = current.plus({ days: 1 });
        day = { year: tomorrow.year, month: tomorrow.month, day: tomorrow.day };
        result = toDateTime(day);
    }
    return Math.floor(result.toSeconds());
}

function formatTimestamps(timestamp) {
    return STYLES.map(([label, style]) => {
        const syntax = `<t:${timestamp}:${style}>`;
        return `**${label}**: ${syntax}\n\`\`\`\n${syntax}\n\`\`\``;
    }).join('\n\n');
}

module.exports = { TimeInputError, createTimezoneStore, isValidTimezone, resolveTime, formatTimestamps };
