// Settings, small helpers, and the chat folders.
// The folders, pins and branch nesting are Too Many Chats' own (extension_settings.chat_folders), read and
// written in its format, so a group made in one shows in the other. Nothing here needs it to be installed.

export const KEY = 'archivist', WAS = 'topChatBar';   // WAS: its settings under the old name
export const DEFAULTS = {
    v: 2,
    // where each button sits: bar | more (the ⋯ menu) | off
    buttons: { new: 'bar', close: 'bar', files: 'bar', rename: 'more', delete: 'more' },
    width: 'full',   // full: a strip across the screen | chat
    search: true,
    world: { place: 'bar', mood: true, events: true, time: false, location: false, weather: false, scene: false, ticker: 'hide' },
    reader: { view: 'window', start: 'end', size: 100, scene: true },
    listPreview: true,
    chats: { mode: 'all', sort: 'newest', x: null, y: null, w: 520, h: 680 },   // the chats window
};

export const ctx = () => SillyTavern.getContext();
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $id = id => document.getElementById(id);
export const isPhone = () => innerWidth <= 1000;
export const norm = name => String(name ?? '').replace(/\.jsonl$/i, '');

function fill(into, from) {
    for (const [k, v] of Object.entries(from)) {
        if (v && typeof v === 'object') into[k] = fill(into[k] && typeof into[k] === 'object' ? into[k] : {}, v);
        else if (into[k] === undefined) into[k] = v;
    }
    return into;
}
export function cfg() {
    const all = ctx().extensionSettings;
    if (all[WAS]) {
        const old = all[WAS];
        delete all[WAS];
        if (!all[KEY]) {
            if (old.buttons && !old.v) old.buttons = { new: old.buttons.new, close: old.buttons.close, files: old.buttons.files };
            delete old.was; delete old.asked;
            all[KEY] = { ...old, v: 2 };
        }
    }
    return (all[KEY] = fill(all[KEY] ?? {}, DEFAULTS));
}
export const save = () => ctx().saveSettingsDebounced();

export function remember(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } }
export function recall(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }

// --------------------------------------------------------- whose chats ---
/** The card or group that's open: { key, name, avatar, group, chat } or null */
export function owner() {
    const c = ctx();
    if (c.groupId) {
        const g = c.groups.find(x => x.id == c.groupId);
        return g ? { key: g.id, name: g.name, avatar: null, group: g.id, chat: norm(g.chat_id) } : null;
    }
    const ch = c.characterId !== undefined ? c.characters[c.characterId] : null;
    return ch ? { key: ch.avatar, name: ch.name, avatar: ch.avatar, group: null, chat: norm(ch.chat) } : null;
}
/** Every card and group that has chats, the latest used first */
export function everyone() {
    const c = ctx();
    return [
        ...c.characters.filter(x => x?.avatar && x.chat_size > 0).map(x => ({ key: x.avatar, name: x.name, avatar: x.avatar, group: null, at: Number(x.date_last_chat) || 0 })),
        ...c.groups.filter(g => g.chats?.length).map(g => ({ key: g.id, name: g.name, avatar: null, group: g.id, at: Number(g.date_last_chat) || 0 })),
    ].sort((a, b) => b.at - a.at);
}
export function whoIs(key) {
    const c = ctx(), g = c.groups.find(x => x.id === key), ch = g ? null : c.characters.find(x => x.avatar === key);
    return g ? { key, name: g.name, avatar: null, group: g.id } : ch ? { key, name: ch.name, avatar: ch.avatar, group: null } : null;
}
/** A chat's name without the card's name in front, when something is left */
export function shortName(id, who = owner()?.name) {
    const s = norm(id);
    const rest = who && s.startsWith(who + ' - ') ? s.slice(who.length + 3).trim() : '';
    return rest || s;
}

// ------------------------------------------------------------- folders ---
export const COLORS = { red: '#ff6b6b', orange: '#ffa94d', yellow: '#ffec99', green: '#69db7c', blue: '#4dabf7', purple: '#b197fc', pink: '#fcc2d7' };
export function groupsStore() {
    const all = ctx().extensionSettings;
    const s = (all.chat_folders ??= {});
    for (const k of ['folders', 'characterFolders', 'pinned', 'lastActive', 'familyCollapsed']) s[k] ??= {};
    return s;
}
export const chatKey = (who, id) => `${who.key}::${norm(id)}`;
export function foldersOf(who) {
    const s = groupsStore();
    return (s.characterFolders[who.key] ?? []).filter(f => s.folders[f]).map(f => ({ id: f, ...s.folders[f], chats: (s.folders[f].chats ?? []).map(norm) }));
}
export function newFolder(who, name) {
    const s = groupsStore(), id = `folder_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    const list = (s.characterFolders[who.key] ??= []);
    s.folders[id] = { name: name.trim(), chats: [], collapsed: false, order: list.length };
    list.push(id);
    save();
    return id;
}
export function changeFolder(id, change) { const f = groupsStore().folders[id]; if (f) { Object.assign(f, change); save(); } }
/** Removes the folder only: its chats go back to the main list */
export function dropFolder(who, id) {
    const s = groupsStore();
    s.characterFolders[who.key] = (s.characterFolders[who.key] ?? []).filter(x => x !== id);
    delete s.folders[id];
    save();
}
export function moveTo(who, chat, folder) {
    const s = groupsStore(), id = norm(chat);
    for (const f of s.characterFolders[who.key] ?? []) if (s.folders[f]) s.folders[f].chats = (s.folders[f].chats ?? []).filter(c => norm(c) !== id);
    if (folder && s.folders[folder]) s.folders[folder].chats.push(id);
    save();
}
export function isPinned(who, id) { const p = groupsStore().pinned; return !!(p[chatKey(who, id)] || p[norm(id)] || p[norm(id) + '.jsonl']); }
export function togglePin(who, id) {
    const p = groupsStore().pinned, was = isPinned(who, id);
    for (const k of [chatKey(who, id), norm(id), norm(id) + '.jsonl']) delete p[k];
    if (!was) p[chatKey(who, id)] = true;
    save();
}
/** After a rename: the chat keeps its folder, pin and place. Safe if Too Many Chats has done it already. */
export function chatRenamed(key, from, to) {
    from = norm(from); to = norm(to);
    if (!key || !from || !to || from === to) return;
    const s = groupsStore();
    for (const f of s.characterFolders[key] ?? []) {
        const F = s.folders[f];
        if (F?.chats?.some(c => norm(c) === from)) F.chats = [...new Set(F.chats.map(c => (norm(c) === from ? to : norm(c))))];
    }
    for (const map of [s.pinned, s.lastActive, s.familyCollapsed]) {
        const a = `${key}::${from}`, b = `${key}::${to}`;
        if (Object.hasOwn(map, a)) { map[b] = typeof map[a] === 'number' ? Math.max(map[a], map[b] ?? 0) : map[a]; delete map[a]; }
    }
    save();
}
export function chatDeleted(who, id) {
    const s = groupsStore();
    moveTo(who, id, null);
    delete s.pinned[chatKey(who, id)];
    delete s.lastActive[chatKey(who, id)];
    save();
}
