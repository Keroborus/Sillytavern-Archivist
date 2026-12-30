// Archivist: the bar above the chat, the chats window and the reader for old chats. Replaces the Chat Top Bar extension and Yggdrasil's world band.
// The bar and its parts keep the element names the old one had (extensionTopBar and so on),
// because Yggdrasil's themes, Docker, the Dossier and Living World all look for them.
import { extensionNames, disableExtension } from '../../../extensions.js';
import { saveSettings } from '../../../../script.js';
import { ctx, cfg, save, esc, $id, isPhone, owner, shortName, chatRenamed } from './store.js';
import { renameChat, deleteChat } from './chats.js';
import { ChatList, refreshLists, touchChat, setReader } from './list.js';
import { open as openChats, close as closeChats } from './window.js';
import { read, close as closeReader, addToFullList, chatChanged, applyReader } from './reader.js';
import { buildWorld, updateWorld } from './world.js';
import { showMenu } from './menu.js';
import { mark, hits } from './marks.js';

const OLD = 'third-party/Extension-TopInfoBar', YGG = 'third-party/SillyTavern-Yggdrasil';

const on = name => extensionNames.includes(name) && !ctx().extensionSettings.disabledExtensions.includes(name);
const yggBand = () => ctx().extensionSettings.yggdrasil?.ui?.band;
const oldBar = () => on(OLD), bandOn = () => on(YGG) && ctx().extensionSettings.yggdrasil?.enabled !== false && !!yggBand()?.on;

const press = id => $id(id)?.click();
const BUTTONS = [
    { key: 'new', id: 'extensionTopBarNewChat', icon: 'fa-comments', title: 'New chat', run: () => press('option_start_new_chat') },
    { key: 'rename', id: 'extensionTopBarRenameChat', icon: 'fa-edit', title: 'Rename chat', run: () => { const o = owner(); if (o?.chat) renameChat(o, o.chat); }, chat: true },
    { key: 'delete', id: 'extensionTopBarDeleteChat', icon: 'fa-trash', title: 'Delete chat', run: async () => { const o = owner(); if (o?.chat && await deleteChat(o, o.chat)) refreshLists(); }, chat: true },
    { key: 'close', id: 'extensionTopBarCloseChat', icon: 'fa-times', title: 'Close chat', run: () => press('option_close_chat') },
    { key: 'files', id: 'extensionTopBarChatManager', icon: 'fa-address-book', title: 'Full chat list', run: () => press('option_select_chat') },
];
// when the bar is short of room these go into ⋯ first
const FOLD = ['delete', 'rename', 'files', 'close', 'new'];

let bar, row, nameBtn, findBox, find, world, moreBtn, drop, dropList, wide;
const btns = {};
const inChat = () => !!ctx().getCurrentChatId?.() && !!owner();

function button(id, icon, title, run) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = `arv-btn right_menu_button fa-fw fa-solid ${icon}`;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.addEventListener('click', e => { if (!b.classList.contains('not-in-chat')) run(e); });
    return b;
}

function build() {
    const sheld = $id('sheld'), chat = $id('chat');
    bar = document.createElement('div');
    bar.id = 'extensionTopBar';
    bar.className = 'arv-bar';
    row = document.createElement('div');
    row.className = 'arv-row';
    bar.append(row);

    nameBtn = document.createElement('button');
    nameBtn.type = 'button';
    nameBtn.id = 'extensionTopBarChatName';
    nameBtn.setAttribute('aria-haspopup', 'dialog');
    nameBtn.addEventListener('click', () => toggleDrop());

    findBox = document.createElement('div');
    findBox.className = 'arv-find';
    findBox.innerHTML = `<input type="search" id="extensionTopBarSearchInput" class="text_pole" placeholder="Search" aria-label="Search this chat"><span class="arv-count" aria-live="polite"></span>
        <button type="button" class="arv-ic" data-d="-1" title="Earlier match (Enter)" aria-label="Earlier match"><i class="fa-solid fa-chevron-up"></i></button><button type="button" class="arv-ic" data-d="1" title="Later match (Shift+Enter)" aria-label="Later match"><i class="fa-solid fa-chevron-down"></i></button>
        <button type="button" class="arv-ic arv-findclose" data-close title="Close search" aria-label="Close search"><i class="fa-solid fa-xmark"></i></button>`;
    find = findBox.querySelector('input');
    const findBtn = button('arv-findopen', 'fa-magnifying-glass', 'Search this chat', () => { bar.classList.add('is-finding'); find.focus(); });
    findBtn.classList.add('arv-findopen');

    world = buildWorld();
    moreBtn = button('arv-more', 'fa-ellipsis', 'More', e => showMenu(e, BUTTONS.filter(b => b.inMore).map(b => ({ icon: b.icon, text: b.title, off: b.chat && !inChat(), run: b.run }))));
    moreBtn.setAttribute('aria-haspopup', 'menu');
    for (const b of BUTTONS) btns[b.key] = button(b.id, b.icon, b.title, b.run);
    row.append(nameBtn, world, findBox, findBtn, ...BUTTONS.map(b => btns[b.key]), moreBtn);
    sheld.insertBefore(bar, chat);

    // the strip behind the bar: the chat column cuts off anything wider than itself, so the strip is laid under it
    wide = document.createElement('div');
    wide.id = 'arv-wide';
    wide.hidden = true;
    document.body.append(wide);

    // the list under the chat name
    drop = document.createElement('div');
    drop.id = 'arv-drop';
    drop.hidden = true;
    drop.setAttribute('role', 'dialog');
    drop.setAttribute('aria-label', 'Chats');
    document.body.append(drop);
    dropList = new ChatList(drop, { after: () => toggleDrop(false), all: () => window.Archivist.chats.open('all') });

    wireFind();
}

// --------------------------------------------------------------- lists ---
function toggleDrop(open = drop.hidden) {
    if (open && !owner()) return;
    drop.hidden = !open;
    nameBtn.setAttribute('aria-expanded', String(open));
    if (!open) return dropList.hide();
    const r = bar.getBoundingClientRect(), n = nameBtn.getBoundingClientRect(), phone = isPhone();
    const w = phone ? innerWidth - 16 : Math.min(460, r.width);
    Object.assign(drop.style, { width: w + 'px', left: Math.max(8, Math.min(phone ? 8 : n.left, innerWidth - w - 8)) + 'px', top: r.bottom + 4 + 'px', maxHeight: Math.min(640, innerHeight - r.bottom - 16) + 'px' });
    dropList.show();
    if (!phone) drop.querySelector('.arv-list-find').focus();
}
// --------------------------------------------------------- full width ---
/** From the edge of Yggdrasil's rail (when it's down a side) to the other edge of the screen */
function placeWide() {
    const h = document.documentElement, full = cfg().width !== 'chat' && !isPhone();
    bar.classList.toggle('is-full', full);
    world.classList.toggle('is-full', full);
    const r = bar.getBoundingClientRect();
    wide.hidden = !full || !r.height || bar.classList.contains('is-empty');
    if (wide.hidden) return;
    const rail = h.classList.contains('lrt-menu-rail') && !h.classList.contains('lrt-rail-h') ? parseFloat(getComputedStyle(h).getPropertyValue('--lrt-rail-space')) || 0 : 0;
    const right = h.classList.contains('lrt-rail-right'), under = world.classList.contains('is-row') && !world.hidden ? world.getBoundingClientRect().height : 0;
    Object.assign(wide.style, { top: r.top + 'px', height: r.height + under + 'px', left: (right ? 0 : rail) + 'px', right: (right ? rail : 0) + 'px' });
}

// -------------------------------------------------------------- search ---
let found = [], at = -1, phrase = '';
function wireFind() {
    let t = 0;
    find.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => runFind(find.value.trim()), 250); });
    find.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? 1 : -1); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endFind(); }
    });
    find.addEventListener('blur', () => setTimeout(() => { if (!find.value && !findBox.contains(document.activeElement)) bar.classList.remove('is-finding'); }, 150));
    findBox.addEventListener('click', e => { if (e.target.closest('[data-close]')) return endFind(); const b = e.target.closest('[data-d]'); if (b) step(Number(b.dataset.d)); });
    // messages drawn later (scrolling back, a new reply) get their marks too
    let raf = 0;
    new MutationObserver(() => { if (phrase && !raf) raf = requestAnimationFrame(() => { raf = 0; paintFind(); }); }).observe($id('chat'), { childList: true, subtree: true });
}
function endFind() { find.value = ''; bar.classList.remove('is-finding'); runFind(''); find.blur(); }
const paintFind = () => mark('arv-find', document.querySelectorAll('#chat .mes_text'), phrase);
function runFind(q) {
    phrase = q;
    found = hits(ctx().chat ?? [], q);
    at = -1;
    findBox.classList.toggle('has-query', !!q);
    paintFind();
    countFind();
    fit();
}
function countFind() { findBox.querySelector('.arv-count').textContent = !phrase ? '' : !found.length ? 'None' : at < 0 ? String(found.length) : `${at + 1} of ${found.length}`; }
async function step(d) {
    if (!found.length) return;
    at = at < 0 ? found.length - 1 : (at + d + found.length) % found.length;
    countFind();
    // SillyTavern's own jump: it loads older messages first when the match isn't on the page yet
    await ctx().executeSlashCommandsWithOptions(`/chat-jump ${found[at]}`);
}

// ----------------------------------------------------------------- fit ---
let fitting = 0;
/** Everything in one line, with the chat's name readable. Short of room: the search becomes an icon, then the mood
 *  steps aside, then the world part is a globe, then buttons go into ⋯ */
function fit() { cancelAnimationFrame(fitting); fitting = requestAnimationFrame(fitNow); }
function fitNow() {
    if (!bar?.isConnected) return;
    if (!row.clientWidth) return placeWide();
    const c = cfg(), over = () => row.scrollWidth > row.clientWidth + 1;
    const ownRow = c.world.place === 'row' && !isPhone();
    const cut = (el, least) => !!el && el.scrollWidth > el.clientWidth + 1 && el.clientWidth < least;
    const cramped = () => over() || cut(nameBtn, 190) || (!ownRow && !world.hidden && (cut(world.querySelector('.arv-w-line'), 1e4) || cut(world.querySelector('.arv-w-title'), 120)));
        // its own line sits under the bar; on phones it stays in the bar, which floats and hides as one piece
    if (ownRow ? world.parentElement === row : world.parentElement !== row) { if (ownRow) bar.after(world); else nameBtn.after(world); }
    world.classList.toggle('is-row', ownRow);
    bar.classList.remove('is-tight', 'is-tighter', 'no-mood');
    findBox.hidden = $id('arv-findopen').hidden = !c.search;
    const put = (b, where) => { b.inMore = where === 'more'; btns[b.key].hidden = where !== 'bar'; };
    for (const b of BUTTONS) put(b, c.buttons[b.key]);
    moreBtn.hidden = !BUTTONS.some(b => b.inMore);
    row.classList.toggle('no-search', !c.search);
    // while you're searching the search keeps its place: the world part gives way instead, or the search takes the bar
    const searching = !!phrase || document.activeElement === find;
    if (searching && cramped() && !ownRow && !world.hidden) bar.classList.add('is-tight');
    if (isPhone() || (searching ? over() : cramped())) bar.classList.add('is-tighter');
    if (phrase && bar.classList.contains('is-tighter')) bar.classList.add('is-finding');
    if (cramped() && world.querySelector('.is-event')) bar.classList.add('no-mood');
    if (isPhone() || (cramped() && !ownRow && !world.hidden)) bar.classList.add('is-tight');
    for (const k of FOLD) {
        if (!over()) break;
        const b = BUTTONS.find(x => x.key === k);
        if (c.buttons[k] === 'bar') { put(b, 'more'); moreBtn.hidden = false; }
    }
    placeWide();
}

// ------------------------------------------------------------- refresh ---
function refresh() {
    const o = inChat() ? owner() : null;
    nameBtn.textContent = o ? shortName(o.chat, o.name) : '';
    nameBtn.title = o ? `${o.chat}\nClick for this character's chats` : '';
    nameBtn.disabled = !owner();
    for (const b of BUTTONS.filter(x => x.chat).map(x => btns[x.key])) {
        b.classList.toggle('not-in-chat', !o);
        b.setAttribute('aria-disabled', String(!o));
    }
    // no chat (the library, the welcome page): nothing to show. Yggdrasil's phone menu button may live in here, and stays
    bar.classList.toggle('is-empty', !o);
    updateWorld(!!o);
    fit();
    placeWide();
}

function watch() {
    const { eventSource, event_types: E } = ctx();
    const listen = (keys, fn) => { for (const k of keys) if (E[k]) eventSource.on(E[k], fn); };
    const later = (fn, ms) => { let t = 0; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
    const lists = later(() => refreshLists(), 150), worldSoon = later(() => { if (updateWorld(inChat())) fit(); }, 120);
    listen(['CHAT_CHANGED'], () => {
        toggleDrop(false);
        if (phrase) endFind();
        refresh(); touchChat(false); chatChanged();
    });
    listen(['CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_CREATED', 'GROUP_CHAT_CREATED'], lists);
    if (E.CHAT_RENAMED) eventSource.on(E.CHAT_RENAMED, d => { chatRenamed(d?.groupId || d?.avatarId, d?.oldFileName, d?.newFileName); refresh(); lists(); });
    listen(['MESSAGE_RECEIVED', 'MESSAGE_EDITED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'MESSAGE_UPDATED', 'GENERATION_ENDED'], worldSoon);
    document.addEventListener('livingworld:changed', worldSoon);
    document.addEventListener('scribe-state', worldSoon);
    // counts and times in an open list, once a reply is in and saved
    listen(['MESSAGE_RECEIVED', 'MESSAGE_SENT', 'MESSAGE_DELETED'], later(() => touchChat(true), 1200));
    let width = 0;
    new ResizeObserver(() => { if (bar.clientWidth !== width) { width = bar.clientWidth; fit(); if (!drop.hidden) toggleDrop(false); } }).observe(bar);
    // Yggdrasil's menu button moves into the bar on phones, and takes room
    new MutationObserver(fit).observe(bar, { childList: true });
    // switching theme or moving the rail moves the strip
    let shift = 0;
    new MutationObserver(() => { clearTimeout(shift); shift = setTimeout(fit, 200); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    addEventListener('resize', fit);
    document.fonts?.ready.then(fit);
    document.addEventListener('pointerdown', e => { if (!drop.hidden && !e.target.closest('#arv-drop, #extensionTopBarChatName, .arv-menu, dialog')) toggleDrop(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !drop.hidden) { toggleDrop(false); nameBtn.focus(); } });
}

// ----------------------------------------------- the bars it replaces ---
/** Both can't run at once: they use the same element names. This turns the other ones off, and reloads. */
async function replaceOld() {
    if (yggBand()) yggBand().on = false;
    if (oldBar()) await disableExtension(OLD, false); else await saveSettings();
    location.reload();
}
const clash = () => [oldBar() && 'the Chat Top Bar extension', bandOn() && "Yggdrasil's world band"].filter(Boolean).join(' and ');

// ------------------------------------------------------------ settings ---
function settingsPanel(waiting) {
    const c = cfg(), box = document.createElement('div');
    box.id = 'arv-settings';
    const tick = (path, text) => `<label class="checkbox_label"><input type="checkbox" data-set="${path}"><span>${text}</span></label>`;
    const choose = (path, text, opts) => `<label class="arv-set-row"><span>${text}</span><select class="text_pole" data-set="${path}">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`;
    const names = { new: 'New chat', rename: 'Rename chat', delete: 'Delete chat', close: 'Close chat', files: 'Full chat list' };
    box.innerHTML = `<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>Archivist</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content">
        ${waiting ? `<p>Archivist is waiting: it replaces ${esc(clash())}, and both can't run at once.</p><button type="button" class="menu_button menu_button_icon" data-do="replace">Turn that off and reload</button>` : `
        <button type="button" class="menu_button menu_button_icon" data-do="chats">Open the chats window</button>
        <h4>Bar</h4>${choose('width', 'Width', [['full', 'The whole screen'], ['chat', 'As wide as the chat']])}
        <h4>Buttons</h4>${Object.entries(names).map(([k, t]) => choose(`buttons.${k}`, t, [['bar', 'On the bar'], ['more', 'In the ⋯ menu'], ['off', 'Hidden']])).join('')}
        ${tick('search', 'Search box')}${tick('listPreview', 'Last message under each chat in the list')}
        <h4>World</h4>${choose('world.place', 'Where', [['bar', 'In the bar'], ['row', 'On its own line'], ['off', 'Off']])}
        ${tick('world.mood', 'World mood')}${tick('world.events', 'Off-screen events')}
        <small>From Scribe, which already shows them in its own panel:</small>
        ${tick('world.time', 'Time')}${tick('world.location', 'Place')}${tick('world.weather', 'Weather')}${tick('world.scene', 'The scene, in the panel that opens')}
        ${choose('world.ticker', "Living World's own ticker", [['hide', 'Hide while events show here'], ['keep', 'Keep']])}
        <h4>Reading old chats</h4>${choose('reader.view', 'Show in', [['window', 'A window'], ['side', 'The right side']])}
        ${choose('reader.start', 'First time, start at', [['end', 'The last message'], ['start', 'The first message']])}
        ${tick('reader.scene', 'Mark where the scene moves (from Scribe)')}
`}</div></div>`;
    const at = p => { const k = p.split('.'), last = k.pop(); return [k.reduce((o, x) => o[x], c), last]; };
    for (const i of box.querySelectorAll('[data-set]')) { const [o, k] = at(i.dataset.set); if (i.type === 'checkbox') i.checked = !!o[k]; else i.value = o[k]; }
    box.addEventListener('change', e => {
        if (!e.target.dataset.set) return;
        const [o, k] = at(e.target.dataset.set);
        o[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
        save(); applyReader(); refresh(); refreshLists({ keep: true });
    });
    box.addEventListener('click', e => { const d = e.target.closest('[data-do]')?.dataset.do; if (d === 'replace') replaceOld(); if (d === 'chats') window.Archivist.chats.open(); });
    $id('extensions_settings2').append(box);
}

// --------------------------------------------------------------- start ---
function whenReady(fn) {
    const { eventSource, event_types } = ctx();
    let done = false;
    const once = () => { if (!done) { done = true; fn(); } };
    eventSource.on(event_types.APP_READY, once);
}
if (clash()) {
    whenReady(() => {
        settingsPanel(true);
        toastr.warning(`It can't run together with ${clash()}. Extensions → Archivist turns that off for you.`, 'Archivist is waiting', { timeOut: 10000 });
    });
} else {
    // for Docker and other extensions. Its own buttons go through these too: Docker brings a docked one to the front from here
    window.Archivist = {
        chats: { open: openChats, close: closeChats },
        reader: { open: read, close: closeReader },
        /** Read a chat of the open card by its name */
        read: chat => window.Archivist.reader.open(owner(), chat),
    };
    build();
    setReader((who, id) => window.Archivist.reader.open(who, id));
    refresh();
    watch();
    whenReady(() => {
        settingsPanel(false);
        addToFullList();
        refresh();
    });
}
