const fs = require('fs');
const path = require('path');
const MAX_NOTE_LENGTH = 800;

async function markWatchlistedTicket(thread, entry, automatic) {
    if (!entry || !automatic) return;
    const suffix = ' \u{1F6A8}';
    if (thread.name.endsWith('\u{1F6A8}')) return;
    const name = `${thread.name}${suffix}`;
    if (name.length > 100) throw new Error('Cannot append watchlist marker without exceeding the ticket name limit');
    await thread.setName(name, 'Reported Roblox user is on the watchlist');
}

function createWatchlist(file) {
    let entries = {};
    if (fs.existsSync(file)) {
        entries = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
            throw new Error('Invalid watchlist file');
        }
        for (const [id, entry] of Object.entries(entries)) {
            if (!/^\d+$/.test(id) || !entry || !/^[A-Za-z0-9_]{1,20}$/.test(entry.username)
                || !Number.isFinite(Date.parse(entry.addedAt))
                || (entry.note !== undefined && (typeof entry.note !== 'string' || entry.note.length > MAX_NOTE_LENGTH))) {
                throw new Error(`Invalid watchlist entry for ${id}`);
            }
        }
    }

    function save(next) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const temporary = `${file}.tmp`;
        fs.writeFileSync(temporary, JSON.stringify(next, null, 2), 'utf8');
        fs.renameSync(temporary, file);
        entries = next;
    }

    return {
        get: id => entries[String(id)] || null,
        list: () => Object.entries(entries).map(([id, entry]) => ({ id, ...entry }))
            .sort((a, b) => b.addedAt.localeCompare(a.addedAt) || a.id.localeCompare(b.id)),
        add(id, username) {
            id = String(id);
            if (!/^\d+$/.test(id) || !/^[A-Za-z0-9_]{1,20}$/.test(username)) throw new Error('Invalid Roblox user');
            if (entries[id]) return entries[id];
            const entry = { username, addedAt: new Date().toISOString() };
            save({ ...entries, [id]: entry });
            return entry;
        },
        remove(id) {
            id = String(id);
            if (!entries[id]) return false;
            const next = { ...entries };
            delete next[id];
            save(next);
            return true;
        },
        setNote(id, note) {
            id = String(id);
            if (!entries[id]) throw new Error('That user is no longer on the watchlist.');
            if (typeof note !== 'string' || note.length > MAX_NOTE_LENGTH) throw new Error(`Notes must be at most ${MAX_NOTE_LENGTH} characters.`);
            const entry = { ...entries[id], note: note.trim() };
            save({ ...entries, [id]: entry });
            return entry;
        }
    };
}

module.exports = { createWatchlist, MAX_NOTE_LENGTH, markWatchlistedTicket };
