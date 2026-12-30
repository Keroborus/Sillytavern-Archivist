// Everything that touches chat files, through SillyTavern's own endpoints and functions.
import { deleteCharacterChatByName, renameGroupOrCharacterChat, selectCharacterById, setActiveCharacter, setActiveGroup } from '../../../../script.js';
import { getGroupPastChats, deleteGroupChatByName, openGroupById } from '../../../group-chats.js';
import { ctx, norm, owner, chatDeleted } from './store.js';

async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`The server answered ${r.status}`);
    return r.json();
}
const ms = v => { const m = ctx().timestampToMoment(v); return m?.isValid?.() ? m.valueOf() : 0; };

/** All chats of a card or group: [{ id, at, count, size, text }] */
export async function listChats(who) {
    const raw = who.group ? await getGroupPastChats(who.group) : await post('/api/characters/chats', { avatar_url: who.avatar });
    if (raw?.error) return [];
    return Object.values(raw).filter(c => c?.file_name)
        .map(c => ({ id: norm(c.file_name), at: ms(c.last_mes), count: c.chat_items ?? 0, size: c.file_size ?? '', text: c.mes ?? '' }));
}
/** The newest chats of every card and group: [{ key, id, at, count, size, text }]. SillyTavern reads each file to
 *  the end for this, so ask for no more than are shown. */
export async function recentChats(max) {
    const raw = await post('/api/chats/recent', { max });
    return raw.map(c => ({ key: c.group || c.avatar, id: norm(c.file_name), at: ms(c.last_mes), count: c.chat_items ?? 0, size: c.file_size ?? '', text: c.mes ?? '' })).filter(c => c.key);
}
/** Only the names of a card's chats: nothing is read, so this is quick */
export async function chatNames(who) {
    if (who.group) return (ctx().groups.find(g => g.id === who.group)?.chats ?? []).map(norm);
    const raw = await post('/api/characters/chats', { avatar_url: who.avatar, simple: true });
    return Array.isArray(raw) ? raw.map(c => norm(c.file_name)) : [];
}
/** Every card's chats whose name or messages hold every word. This reads every chat there is. */
export async function searchEverything(query, max) {
    const raw = await post('/api/chats/search', { query, all: true, max });
    return raw.map(c => ({ key: c.group || c.avatar, id: norm(c.file_name), at: ms(c.last_mes), count: c.message_count ?? 0, size: c.file_size ?? '', text: c.match_message || c.preview_message || '' })).filter(c => c.key);
}
/** Chats whose name or messages hold every word: Map of id -> excerpt */
export async function searchChats(who, query) {
    const raw = await post('/api/chats/search', { query, avatar_url: who.avatar, group_id: who.group });
    return new Map(raw.map(c => [norm(c.file_name), c.match_message || c.preview_message || '']));
}
/** A chat file's messages, read from disk. Nothing in SillyTavern changes. */
export async function readChat(who, id) {
    const raw = who.group ? await post('/api/chats/group/get', { id }) : await post('/api/chats/get', { avatar_url: who.avatar, file_name: id });
    return (Array.isArray(raw) ? raw : []).filter(m => m && typeof m.mes === 'string');
}
export async function downloadChat(who, id, format) {
    try {
        if (id === owner()?.chat) await ctx().saveChat();
        const name = `${id}.${format}`;
        const r = await post('/api/chats/export', { is_group: !!who.group, avatar_url: who.avatar, file: `${id}.jsonl`, exportfilename: name, format });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([r.result], { type: format === 'txt' ? 'text/plain' : 'application/octet-stream' }));
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (err) { toastr.error(err.message, "Couldn't download the chat"); }
}

const busy = () => { if (!ctx().isGenerating?.()) return false; toastr.info('Wait for the reply to finish, or stop it first.'); return true; };
const same = who => { const o = owner(); return o && o.key === who.key; };

/** Switch to a chat, opening its card or group first when another one is open */
export async function openChat(who, id) {
    if (same(who) && id === owner().chat && ctx().getCurrentChatId()) return true;
    if (busy()) return false;
    // SillyTavern makes an empty chat when the file isn't there: a list that's behind mustn't cause that
    const names = await chatNames(who).catch(() => null);
    if (names && !names.includes(id)) { toastr.warning('That chat was renamed or deleted since this list was read.', id); return false; }
    if (!same(who)) {
        if (who.group) { await openGroupById(who.group); setActiveGroup(who.group); }
        else {
            const i = ctx().characters.findIndex(c => c.avatar === who.avatar);
            if (i < 0) { toastr.error(`${who.name}'s card isn't there any more.`); return false; }
            await selectCharacterById(i);
            setActiveCharacter(who.avatar);
        }
        if (!same(who)) return false;      // SillyTavern was still saving, and has said so
        ctx().saveSettingsDebounced();
        if (id === owner().chat) return true;
    }
    if (who.group) await ctx().openGroupChat(who.group, id); else await ctx().openCharacterChat(id);
    return true;
}
export async function renameChat(who, id) {
    if (!same(who) || busy()) return;
    const name = await ctx().Popup.show.input('Rename chat', null, id);
    if (!name || !String(name).trim() || name === id || !same(who)) return;
    await renameGroupOrCharacterChat({ characterId: who.group ? undefined : ctx().characterId, groupId: who.group ?? undefined, oldFileName: id, newFileName: String(name).trim(), loader: true });
}
export async function deleteChat(who, id) {
    if (!same(who) || busy()) return false;
    const box = document.createElement('div');
    box.innerHTML = '<p></p><p>This deletes the chat file. It can\'t be undone from here.</p>';
    box.firstChild.textContent = id;
    if (!await ctx().Popup.show.confirm('Delete this chat?', box.innerHTML)) return false;
    if (!same(who)) return false;
    // the open chat goes through SillyTavern's own command, which also loads another one in its place
    if (id === owner().chat) await ctx().executeSlashCommandsWithOptions('/delchat');
    else if (who.group) await deleteGroupChatByName(who.group, id);
    else await deleteCharacterChatByName(ctx().characterId, id);
    // SillyTavern reports a failed delete itself; the folders are only tidied once the file is really gone
    const left = await listChats(who).catch(() => null);
    if (left && !left.some(c => c.id === id)) chatDeleted(who, id);
    return true;
}
