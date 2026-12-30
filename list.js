// The chat list: groups, pins and branches, with a button on every chat to read it without switching.
// The same list is used under the chat name, in the reader and in the chats window; allchats.js builds on it.
import { ctx, cfg, save, esc, owner, shortName, groupsStore, chatKey, foldersOf, newFolder, changeFolder, dropFolder, moveTo, isPinned, togglePin, COLORS } from './store.js';
import { listChats, searchChats, openChat, renameChat, deleteChat, downloadChat } from './chats.js';
import { showMenu } from './menu.js';

const cache = new Map();      // card or group -> { chats, promise }: shared by every list, so a card's folder is read once
const views = new Set();
let reader = null;
export const setReader = fn => { reader = fn; };

export function loadChats(who) {
    const have = cache.get(who.key);
    if (have) return have.promise;
    const mine = { chats: null };
    cache.set(who.key, mine);
    mine.promise = listChats(who).then(c => { mine.chats = c; return c; }, err => { if (cache.get(who.key) === mine) cache.delete(who.key); throw err; });
    return mine.promise;
}
export const loaded = key => cache.get(key)?.chats ?? null;
/** The open card's chats changed on disk: read them again, and redraw the lists on screen. keep: only redraw */
export function refreshLists({ keep = false, all = false } = {}) {
    const o = owner();
    if (all) cache.clear(); else if (!keep && o) cache.delete(o.key);
    for (const v of views) { if (!keep) v.stale?.(); v.draw(); }
}
/** The open chat got a message, or was just opened. What's known of it is put right from the chat itself: with a long
 *  list docked beside the chat, reading the files again after every reply would be a lot of work for one line. */
export function touchChat(talked) {
    const o = owner(), chat = ctx().chat;
    if (!o?.chat || !ctx().getCurrentChatId()) return refreshLists({ keep: true });
    const last = chat.findLast?.(m => typeof m?.mes === 'string');
    const now = c => Object.assign(c, { count: chat.length, text: last?.mes ?? c.text }, talked ? { at: Date.now() } : {});
    const mine = loaded(o.key), it = mine?.find(c => c.id === o.chat);
    if (it) now(it); else if (mine) cache.delete(o.key);      // one it hasn't seen: a new chat or a branch
    for (const v of views) v.touch?.(o, now);
    refreshLists({ keep: true });
}

const parentOf = id => id.match(/^(.*) - Branch #\d+$/)?.[1] ?? id.match(/^Branch #\d+ - (.*)$/)?.[1] ?? null;
function rootOf(id) { for (let i = 0, p; i < 10 && (p = parentOf(id)); i++) id = p; return id; }
const day = at => { if (!at) return ''; const m = ctx().timestampToMoment(at); return m.isSame(Date.now(), 'day') ? m.format('LT') : m.format('ll'); };

export const faceOf = who => (who.avatar ? `<img class="arv-face" alt="" loading="lazy" src="${esc(ctx().getThumbnailUrl('avatar', who.avatar))}">` : '<span class="arv-face"><i class="fa-solid fa-users"></i></span>');

export class ChatList {
    /** pick: 'open' (a click switches chat) or 'read' (a click reads it). after(): called once one is picked */
    constructor(host, { pick = 'open', who = owner, after = () => {}, all = null } = {}) {
        Object.assign(this, { host, pick, who, after, all, query: '', hits: null, run: 0 });
        host.classList.add('arv-list');
        host.innerHTML = this.frame();
        this.wire();
    }
    frame() {
        return `<div class="arv-list-head">
            <input type="search" class="text_pole arv-list-find" placeholder="Find a chat" aria-label="Find a chat by name or by what was said">
            <button type="button" class="arv-ic" data-do="folder" title="New group"><i class="fa-solid fa-folder-plus"></i></button>
            <button type="button" class="arv-ic" data-do="nest" title="Keep branches together"><i class="fa-solid fa-code-branch"></i></button>
            ${this.all ? '<button type="button" class="arv-text" data-do="all" title="Open the window with every card\'s chats">All chats</button>' : ''}
        </div><div class="arv-list-body"></div>`;
    }
    wire() {
        const { host } = this;
        this.body = host.querySelector('.arv-list-body');
        const find = host.querySelector('.arv-list-find');
        let t = 0;
        find.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => this.find(find.value.trim()), 300); });
        host.addEventListener('click', e => this.click(e));
        host.addEventListener('contextmenu', e => { const it = e.target.closest('.arv-item'); if (it) { e.preventDefault(); this.chatMenu(this.whoAt(it), it.dataset.id, e); } });
        host.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.arv-item, .arv-group-h')) { e.preventDefault(); e.target.click(); } });
    }
    /** Whose chat an element of the list stands for */
    whoAt() { return this.who(); }
    show() { views.add(this); return this.draw(true); }
    hide() { views.delete(this); }

    async find(q) {
        this.query = q; this.hits = null;
        const run = ++this.run, who = this.who();
        if (q && who) {
            this.body.classList.add('is-busy');
            try { const hits = await searchChats(who, q); if (run === this.run) this.hits = hits; } catch { /* names only */ }
        }
        if (run !== this.run) return;
        this.body.classList.remove('is-busy');
        this.draw();
    }

    async draw(toCurrent = false) {
        const who = this.who();
        if (!who) { this.body.innerHTML = '<p class="arv-none">Open a character or group to see its chats.</p>'; return; }
        if (!loaded(who.key)) if (!this.body.querySelector('.arv-item')) this.body.innerHTML = '<p class="arv-none">Loading chats…</p>';
        let chats;
        try { chats = await loadChats(who); } catch (err) { this.body.innerHTML = `<p class="arv-none">Couldn't load the chats. ${esc(err.message)}</p>`; return; }
        if (this.who()?.key !== who.key) return;
        const top = this.body.scrollTop;
        this.body.innerHTML = this.html(who, chats);
        this.body.scrollTop = top;
        const nest = this.host.querySelector('[data-do="nest"]');
        nest.classList.toggle('active', !!groupsStore().familyView);
        nest.setAttribute('aria-pressed', String(!!groupsStore().familyView));
        if (toCurrent) this.body.querySelector('.is-current')?.scrollIntoView({ block: 'nearest' });
    }

    html(who, chats) {
        const s = groupsStore(), q = this.query.toLowerCase();
        const live = c => Math.max(c.at, s.lastActive[chatKey(who, c.id)] || 0);
        let list = chats.slice();
        if (q) list = list.filter(c => c.id.toLowerCase().includes(q) || this.hits?.has(c.id));
        list.sort((a, b) => isPinned(who, b.id) - isPinned(who, a.id) || live(b) - live(a) || a.id.localeCompare(b.id));
        const taken = new Set(), folders = foldersOf(who);
        let out = '';
        for (const f of folders) {
            const inside = list.filter(c => f.chats.includes(c.id) && !taken.has(c.id));
            inside.forEach(c => taken.add(c.id));
            if (q && !inside.length) continue;
            const shut = f.collapsed && !q, color = COLORS[f.color] ?? (/^#[\da-f]{3,8}$/i.test(f.color ?? '') ? f.color : '');
            out += `<section class="arv-group${shut ? ' is-shut' : ''}" data-folder="${esc(f.id)}"${color ? ` style="--arv-group:${color}"` : ''}>
                <div class="arv-group-h" role="button" tabindex="0" aria-expanded="${!shut}"><i class="fa-solid fa-chevron-down arv-chev"></i><i class="fa-solid fa-folder"></i><span class="arv-group-n">${esc(f.name)}</span><small>${inside.length}</small>
                <button type="button" class="arv-ic" data-do="folder-menu" title="Rename, colour or remove this group"><i class="fa-solid fa-ellipsis-vertical"></i></button></div>
                <div class="arv-group-b">${inside.length ? this.rows(who, inside) : '<p class="arv-none">Nothing here yet. Use ⋮ on a chat to move it in.</p>'}</div></section>`;
        }
        const rest = list.filter(c => !taken.has(c.id));
        if (rest.length) out += (folders.length && taken.size ? '<div class="arv-rest">Other chats</div>' : '') + this.rows(who, rest);
        return out || `<p class="arv-none">${q ? 'No chat matches that.' : 'No chats yet.'}</p>`;
    }
    rows(who, list) {
        const s = groupsStore();
        if (!s.familyView || this.query) return list.map(c => this.row(who, c)).join('');
        const fam = new Map();
        for (const c of list) { const r = rootOf(c.id); fam.set(r, [...(fam.get(r) ?? []), c]); }
        return [...fam].map(([root, all]) => {
            if (all.length === 1) return this.row(who, all[0]);
            const shut = !!s.familyCollapsed[chatKey(who, root)];
            return `<section class="arv-family${shut ? ' is-shut' : ''}" data-root="${esc(root)}"><div class="arv-group-h" role="button" tabindex="0" aria-expanded="${!shut}"><i class="fa-solid fa-chevron-down arv-chev"></i><i class="fa-solid fa-code-branch"></i><span class="arv-group-n" title="${esc(root)}">${esc(shortName(root, who.name))}</span><small>${all.length}</small></div>
                <div class="arv-group-b">${all.map(c => this.row(who, c, root)).join('')}</div></section>`;
        }).join('');
    }
    row(who, c, root = null, card = false) {
        const name = c.id === root ? 'Original' : root && c.id.startsWith(root + ' - ') ? c.id.slice(root.length + 3) : shortName(c.id, who.name);
        const here = owner(), current = here?.key === who.key && here.chat === c.id;
        const text = this.query && this.hits?.get(c.id) || c.text;
        return `<div class="arv-item${current ? ' is-current' : ''}${this.reading === c.id ? ' is-reading' : ''}" role="button" tabindex="0" data-id="${esc(c.id)}"${card ? ` data-card="${esc(who.key)}"` : ''} title="${esc(c.id)}">
            ${card ? faceOf(who) : ''}<div class="arv-item-t"><div class="arv-item-n">${isPinned(who, c.id) ? '<i class="fa-solid fa-thumbtack"></i> ' : ''}${esc(name)}</div>
            <div class="arv-item-s">${[current && '<b>Open now</b>', card && `<span class="arv-item-c">${esc(who.name)}</span>`, esc(day(c.at)), c.count === undefined ? '' : `${c.count} message${c.count === 1 ? '' : 's'}`, card ? '' : esc(c.size)].filter(Boolean).join(' · ')}</div>
            ${cfg().listPreview && text ? `<div class="arv-item-m">${esc(String(text).slice(0, 240))}</div>` : ''}</div>
            ${this.pick === 'open' ? '<button type="button" class="arv-ic" data-do="read" title="Read without switching" aria-label="Read without switching"><i class="fa-solid fa-book-open"></i></button>' : ''}
            <button type="button" class="arv-ic" data-do="menu" title="More" aria-label="More for this chat"><i class="fa-solid fa-ellipsis-vertical"></i></button></div>`;
    }

    async click(e) {
        const who = this.whoAt(e.target), what = e.target.closest('[data-do]')?.dataset.do;
        if (what === 'all') { this.after(); return this.all(); }
        if (!who) return;
        const item = e.target.closest('.arv-item');
        if (what === 'nest') { const s = groupsStore(); s.familyView = !s.familyView; save(); return refreshLists({ keep: true }); }
        if (what === 'folder') return this.addFolder(who);
        if (what === 'folder-menu') { e.stopPropagation(); return this.folderMenu(who, e.target.closest('[data-folder]').dataset.folder, e); }
        if (item) {
            const id = item.dataset.id;
            if (what === 'menu') { e.stopPropagation(); return this.chatMenu(who, id, e); }
            if (what === 'read' || this.pick === 'read') { this.after(); return reader?.(who, id); }
            if (await openChat(who, id)) this.after();
            return;
        }
        const head = e.target.closest('.arv-group-h');
        if (!head) return;
        const box = head.parentElement;
        if (box.dataset.folder) changeFolder(box.dataset.folder, { collapsed: !box.classList.contains('is-shut') });
        else { groupsStore().familyCollapsed[chatKey(who, box.dataset.root)] = !box.classList.contains('is-shut'); save(); }
        refreshLists({ keep: true });
    }
    async addFolder(who, chat = null) {
        const name = await ctx().Popup.show.input('New group', 'For chats of this character only.', '');
        if (!name || !String(name).trim()) return;
        const id = newFolder(who, String(name));
        if (chat) moveTo(who, chat, id);
        refreshLists({ keep: true });
    }
    folderMenu(who, id, e) {
        const f = foldersOf(who).find(x => x.id === id);
        if (!f) return;
        showMenu(e, [
            { icon: 'fa-pen', text: 'Rename group', run: async () => { const n = await ctx().Popup.show.input('Rename group', null, f.name); if (n && String(n).trim()) { changeFolder(id, { name: String(n).trim() }); refreshLists({ keep: true }); } } },
            { colors: COLORS, now: f.color, run: c => { changeFolder(id, { color: c }); refreshLists({ keep: true }); } },
            { icon: 'fa-folder-minus', text: 'Remove group, keep its chats', run: () => { dropFolder(who, id); refreshLists({ keep: true }); } },
        ]);
    }
    chatMenu(who, id, e) {
        const folders = foldersOf(who), inside = folders.find(f => f.chats.includes(id));
        const here = this.edits !== false && owner()?.key === who.key, again = () => refreshLists({ keep: true });
        showMenu(e, [
            { icon: 'fa-book-open', text: 'Read without switching', run: () => { this.after(); reader?.(who, id); } },
            { icon: 'fa-arrow-right-to-bracket', text: 'Switch to this chat', run: async () => { if (await openChat(who, id)) this.after(); } },
            { icon: 'fa-thumbtack', text: isPinned(who, id) ? 'Unpin' : 'Pin to the top', run: () => { togglePin(who, id); again(); } },
            { head: 'Group' },
            ...folders.map(f => ({ icon: f === inside ? 'fa-check' : 'fa-folder', text: f.name, run: () => { moveTo(who, id, f.id); again(); } })),
            inside && { icon: 'fa-folder-minus', text: 'Out of its group', run: () => { moveTo(who, id, null); again(); } },
            { icon: 'fa-folder-plus', text: 'New group…', run: () => this.addFolder(who, id) },
            { head: 'File' },
            { icon: 'fa-file-lines', text: 'Download as text', run: () => downloadChat(who, id, 'txt') },
            { icon: 'fa-file-export', text: 'Download as JSONL', run: () => downloadChat(who, id, 'jsonl') },
            here && { icon: 'fa-pen', text: 'Rename', run: () => renameChat(who, id) },
            here && { icon: 'fa-trash', text: 'Delete', danger: true, run: async () => { if (await deleteChat(who, id)) refreshLists(); } },
        ]);
    }
}
