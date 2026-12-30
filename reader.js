// The reader: an old chat, read from its file, in a window over (or beside) the one you're in.
// It never loads the chat into SillyTavern, so the open chat, its metadata and the other extensions don't notice.
// Messages are drawn a stretch at a time around where you are, so a very long chat opens as fast as a short one.
import { ctx, cfg, save, esc, $id, isPhone, owner, whoIs, shortName, norm, remember, recall } from './store.js';
import { readChat, openChat, downloadChat } from './chats.js';
import { ChatList } from './list.js';
import { showMenu } from './menu.js';
import { mark, hits } from './marks.js';

const STEP = 30, POS = 'arvReaderPlaces', LAST = 'arvReaderLast';
{ const old = recall('tcbReaderPlaces'); if (old) { if (!recall(POS)) remember(POS, old); try { localStorage.removeItem('tcbReaderPlaces'); } catch { /* private window */ } } }   // from before it was called Archivist
let el = null, scroll = null, list = null;
let who = null, id = null, msgs = [], from = 0, to = 0, found = [], at = -1, run = 0, moving = false;

function build() {
    if (el) return;
    el = document.createElement('div');
    el.id = 'arv-reader';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Read an old chat');
    el.innerHTML = `<header class="arv-r-head arv-win-head">
        <button type="button" class="arv-ic" data-do="chats" title="Show or hide the chat list" aria-label="Show or hide the chat list"><i class="fa-solid fa-list-ul"></i></button>
        <div class="arv-r-title"><b></b><small></small></div>
        <button type="button" class="arv-ic arv-r-switch" data-do="switch" title="Switch to this chat" aria-label="Switch to this chat"><i class="fa-solid fa-arrow-right-to-bracket"></i></button>
        <button type="button" class="arv-ic" data-do="more" title="Text size, side or window, download" aria-label="Reader options"><i class="fa-solid fa-ellipsis"></i></button>
        <button type="button" class="arv-ic" data-do="close" title="Close (Esc)" aria-label="Close the reader"><i class="fa-solid fa-xmark"></i></button></header>
      <div class="arv-r-main"><aside class="arv-r-list"></aside><div class="arv-r-pane">
        <div class="arv-r-tools"><input type="search" class="text_pole" placeholder="Search this chat" aria-label="Search this chat"><span class="arv-count" aria-live="polite"></span>
          <button type="button" class="arv-ic" data-do="prev" title="Earlier match" aria-label="Earlier match"><i class="fa-solid fa-chevron-up"></i></button>
          <button type="button" class="arv-ic" data-do="next" title="Later match" aria-label="Later match"><i class="fa-solid fa-chevron-down"></i></button>
          <span class="arv-gap"></span>
          <button type="button" class="arv-ic" data-do="first" title="First message" aria-label="First message"><i class="fa-solid fa-angles-up"></i></button>
          <button type="button" class="arv-ic" data-do="last" title="Last message" aria-label="Last message"><i class="fa-solid fa-angles-down"></i></button></div>
        <div class="arv-r-scroll" tabindex="0"></div></div></div>`;
    document.body.append(el);
    scroll = el.querySelector('.arv-r-scroll');
    list = new ChatList(el.querySelector('.arv-r-list'), { pick: 'read', who: () => who ?? owner(), after: () => { if (narrow()) showList(false); } });
    const find = el.querySelector('.arv-r-tools input');
    let t = 0;
    find.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => search(find.value.trim()), 200); });
    find.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? 1 : -1); } });
    el.addEventListener('click', click);
    // docked, it goes narrow a moment after it opened
    let was = 0;
    new ResizeObserver(() => { const w = el.clientWidth; if (w && w < 700 && (!was || was >= 700) && id) showList(false); if (w) was = w; }).observe(el);
    let raf = 0;
    scroll.addEventListener('scroll', () => { if (!raf && !moving) raf = requestAnimationFrame(() => { raf = 0; grow(); place(); }); }, { passive: true });
    // keys typed in the reader stay in the reader: SillyTavern has shortcuts on the page (arrows swipe, Ctrl+Up edits)
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } if (!e.defaultPrevented || e.key === 'Escape') e.stopPropagation(); });
}
const showList = on => { el.classList.toggle('has-list', on); if (on) list.show(); else list.hide(); };
/** On a phone or in a docked column the list and the chat take turns */
const narrow = () => el.clientWidth < 700;
export const isOpen = () => !!el && !el.hidden;

export function applyReader() {
    if (!el) return;
    const c = cfg().reader;
    el.classList.toggle('is-side', c.view === 'side');
    el.style.setProperty('--arv-r-size', c.size / 100);
}
/** Open a chat in the reader. With no chat: the one it had last, or its list */
export async function read(whose, chat) {
    build();
    applyReader();
    const wasHidden = el.hidden;
    el.hidden = false;
    if (!chat) {
        if (id) { if (wasHidden && el.classList.contains('has-list')) list.show(); return; }
        const last = recall(LAST);
        whose = last && whoIs(last.key);
        chat = whose && last.id;
        if (!chat) { who = owner(); showList(true); return blank('Pick a chat from the list to read it. The one you have open stays open.'); }
    }
    who = whose ?? owner();
    if (!who) return blank('Open a character or group first.');
    if (narrow()) showList(false); else if (wasHidden) showList(true);
    id = norm(chat);
    remember(LAST, { key: who.key, id });
    const mine = ++run;
    list.reading = id;
    if (el.classList.contains('has-list')) list.draw();
    head('Loading…');
    msgs = []; found = []; at = -1;
    el.querySelector('.arv-r-tools input').value = '';
    search('');
    scroll.innerHTML = '<p class="arv-none">Loading…</p>';
    let got;
    try { got = await readChat(who, id); } catch (err) { if (mine === run) { head(''); blank(`Couldn't read this chat. ${err.message}`); } return; }
    if (mine !== run) return;
    msgs = got;
    const when = msgs.length ? [msgs[0], msgs.at(-1)].map(m => ctx().timestampToMoment(m.send_date)).filter(m => m?.isValid?.()).map(m => m.format('ll')) : [];
    head([who.name, `${msgs.length} message${msgs.length === 1 ? '' : 's'}`, [...new Set(when)].join(' to ')].filter(Boolean).join(' · '));
    if (!msgs.length) return blank('This chat has no messages.');
    const saved = recall(POS)?.[`${who.key}::${id}`];
    if (Number.isInteger(saved) && saved < msgs.length) go(saved); else go(cfg().reader.start === 'start' ? 0 : msgs.length - 1, cfg().reader.start === 'start' ? 'start' : 'end');
    scroll.focus({ preventScroll: true });
}
export function close() {
    if (!isOpen()) return;
    el.hidden = true;
    run++;
    list.hide();
    mark('arv-read', [], '');
}
function head(sub) {
    el.querySelector('.arv-r-title b').textContent = id ? shortName(id, who.name) : 'Old chats';
    el.querySelector('.arv-r-title b').title = id ?? '';
    el.querySelector('.arv-r-title small').textContent = sub;
    const o = owner();
    el.querySelector('.arv-r-switch').hidden = !id || (o?.key === who.key && o.chat === id && !!ctx().getCurrentChatId());
}
function blank(text) { if (!id) head(''); scroll.innerHTML = `<p class="arv-none">${esc(text)}</p>`; }

// ------------------------------------------------------------ messages ---
function face(m) {
    if (m.force_avatar && /^(\/|User Avatars|characters|img\/|thumbnail)/.test(m.force_avatar)) return m.force_avatar;
    if (m.is_user) return '';
    const file = m.original_avatar || who.avatar;
    return file ? ctx().getThumbnailUrl('avatar', file) : '';
}
const flat = v => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim();
function scene(i) {
    if (!cfg().reader.scene) return '';
    const get = m => { try { const t = globalThis.Scribe?.trackerOf ? globalThis.Scribe.trackerOf(m) : m?.tracker; return t && typeof t === 'object' ? t : null; } catch { return null; } };
    const t = get(msgs[i]), place = flat(t?.Location ?? t?.location);
    if (!place) return '';
    for (let j = i - 1; j >= 0; j--) { const p = flat(get(msgs[j])?.Location ?? get(msgs[j])?.location); if (p) { if (p === place) return ''; break; } }
    return `<div class="arv-m-scene">${esc([place, flat(t.Time ?? t.time)].filter(Boolean).join(' · '))}</div>`;
}
function pictures(m) {
    const all = [m.extra?.image, ...(Array.isArray(m.extra?.media) ? m.extra.media.filter(x => !x.type || x.type === 'image').map(x => x.url) : [])];
    return [...new Set(all.filter(u => typeof u === 'string' && /^(\/?user\/|\/?img\/|data:image\/|https?:)/.test(u)))].map(u => `<img class="arv-m-pic" loading="lazy" alt="" src="${esc(u)}">`).join('');
}
function html(i) {
    const m = msgs[i], f = ctx().messageFormatting, when = ctx().timestampToMoment(m.send_date), pic = face(m);
    // -1: "not a message of the open chat", so SillyTavern doesn't match it to one
    const body = f(m.extra?.display_text ?? m.mes, m.name, !!m.is_system, !!m.is_user, -1);
    const think = m.extra?.reasoning ? `<details class="arv-m-think"><summary>Thinking</summary><div class="mes_text">${f(String(m.extra.reasoning), '', false, false, -1, {}, true)}</div></details>` : '';
    return `${scene(i)}<article class="arv-m${m.is_user ? ' is-user' : ''}${m.is_system ? ' is-hidden' : ''}" data-i="${i}">
        <div class="arv-m-h">${pic ? `<img class="arv-m-face" alt="" loading="lazy" src="${esc(pic)}">` : ''}<b>${esc(m.name)}</b><small>${when?.isValid?.() ? esc(when.format('lll')) : ''}${m.is_system ? ' · hidden from the AI' : ''}</small><small class="arv-m-n">#${i}</small>
        <button type="button" class="arv-ic" data-do="copy" title="Copy this message" aria-label="Copy this message"><i class="fa-regular fa-copy"></i></button></div>
        ${think}<div class="mes_text">${body}</div>${pictures(m)}</article>`;
}
const stretch = (a, b) => { let s = ''; for (let i = a; i < b; i++) s += html(i); return s; };
const node = i => scroll.querySelector(`.arv-m[data-i="${i}"]`);

/** Show message i, drawing a stretch around it if it isn't on the page */
function go(i, block = 'start') {
    moving = true;
    if (!node(i)) {
        from = Math.max(0, i - STEP / 2); to = Math.min(msgs.length, i + STEP / 2 + 1);
        scroll.innerHTML = stretch(from, to);
        paint();
    }
    const n = node(i);
    const top = n.offsetTop;   // the scroller is positioned, so this is already measured from it
    scroll.scrollTop = block === 'end' ? scroll.scrollHeight : Math.max(0, top - 8);
    requestAnimationFrame(() => { moving = false; grow(); place(); });
}
/** Near an end of what's drawn: draw the next stretch, and keep what you're reading where it is */
function grow() {
    if (!msgs.length || el.hidden) return;
    const near = Math.max(400, scroll.clientHeight);
    if (from > 0 && scroll.scrollTop < near) {
        const a = Math.max(0, from - STEP), anchor = scroll.querySelector('.arv-m'), was = anchor?.getBoundingClientRect().top ?? 0;
        scroll.insertAdjacentHTML('afterbegin', stretch(a, from));
        from = a;
        if (anchor) scroll.scrollTop += anchor.getBoundingClientRect().top - was;
        paint();
    }
    if (to < msgs.length && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < near) {
        const b = Math.min(msgs.length, to + STEP);
        scroll.insertAdjacentHTML('beforeend', stretch(to, b));
        to = b;
        paint();
    }
}
let placeT = 0;
/** Remember where you stopped, for next time (the newest 200 chats) */
function place() {
    clearTimeout(placeT);
    const key = `${who.key}::${id}`;
    placeT = setTimeout(() => {
        if (el.hidden || !msgs.length || key !== `${who.key}::${id}`) return;
        const top = scroll.getBoundingClientRect().top;
        const first = [...scroll.querySelectorAll('.arv-m')].find(n => n.getBoundingClientRect().bottom > top + 40);
        const all = Object.entries(recall(POS) ?? {}).filter(([k]) => k !== key).slice(-199);
        const atEnd = to === msgs.length && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 40;
        if (first && !atEnd) all.push([key, Number(first.dataset.i)]);
        remember(POS, Object.fromEntries(all));
    }, 400);
}

// -------------------------------------------------------------- search ---
let phrase = '';
const paint = () => mark('arv-read', scroll.querySelectorAll('.arv-m > .mes_text'), phrase);
function search(q) {
    phrase = q;
    found = hits(msgs, q); at = -1;
    count();
    paint();
    if (found.length) step(-1);
}
function count() {
    el.querySelector('.arv-count').textContent = !phrase ? '' : found.length ? `${at + 1} of ${found.length}` : 'No match';
    for (const b of el.querySelectorAll('[data-do="prev"], [data-do="next"]')) b.disabled = !found.length;
}
function step(d) {
    if (!found.length) return;
    at = at < 0 ? found.length - 1 : (at + d + found.length) % found.length;
    count();
    go(found[at]);
    for (const n of scroll.querySelectorAll('.is-hit')) n.classList.remove('is-hit');
    node(found[at])?.classList.add('is-hit');
}

async function click(e) {
    const b = e.target.closest('[data-do]');
    if (!b || !el.contains(b) || b.closest('.arv-r-list')) return;
    const c = cfg().reader;
    switch (b.dataset.do) {
        case 'close': return close();
        case 'chats': return showList(!el.classList.contains('has-list'));
        case 'prev': return step(-1);
        case 'next': return step(1);
        case 'first': return msgs.length && go(0);
        case 'last': return msgs.length && go(msgs.length - 1, 'end');
        case 'switch': if (await openChat(who, id) && getComputedStyle(el).zIndex !== '31') close(); return;   // 31: docked, where it isn't in the way
        case 'copy': {
            const m = msgs[b.closest('.arv-m').dataset.i];
            try { await navigator.clipboard.writeText(m.mes); toastr.success('Copied'); } catch { toastr.error("The browser didn't allow copying. Select the text instead."); }
            return;
        }
        case 'more': {
            const size = d => () => { c.size = Math.max(80, Math.min(150, c.size + d)); save(); applyReader(); };
            return showMenu(e, [
                { icon: 'fa-magnifying-glass-plus', text: 'Larger text', off: c.size >= 150, run: size(10) },
                { icon: 'fa-magnifying-glass-minus', text: 'Smaller text', off: c.size <= 80, run: size(-10) },
                !isPhone() && { icon: c.view === 'side' ? 'fa-window-maximize' : 'fa-table-columns', text: c.view === 'side' ? 'Show in a window' : 'Dock to the right side', run: () => { c.view = c.view === 'side' ? 'window' : 'side'; save(); applyReader(); showList(!narrow()); } },
                { icon: 'fa-map-location-dot', text: c.scene ? 'Hide scene changes' : 'Show scene changes', run: () => { c.scene = !c.scene; save(); const i = Number(scroll.querySelector('.arv-m')?.dataset.i ?? -1); if (i >= 0) { const top = scroll.scrollTop; scroll.innerHTML = stretch(from, to); scroll.scrollTop = top; paint(); } } },
                id && { icon: 'fa-file-lines', text: 'Download as text', run: () => downloadChat(who, id, 'txt') },
                id && { icon: 'fa-file-export', text: 'Download as JSONL', run: () => downloadChat(who, id, 'jsonl') },
            ]);
        }
    }
}
/** The open chat changed: the Switch button may no longer apply */
export function chatChanged() { if (isOpen() && id) head(el.querySelector('.arv-r-title small').textContent); }

// ------------------------------------------- SillyTavern's own full list ---
/** A Read button on every chat in the full list (and in Too Many Chats' copy of it) */
export function addToFullList() {
    const pop = $id('shadow_select_chat_popup');
    if (!pop) return;
    let raf = 0;
    const add = () => {
        raf = 0;
        for (const b of pop.querySelectorAll('.select_chat_block[file_name]')) {
            if (b.querySelector('.arv-read')) continue;
            const btn = document.createElement('div');
            btn.className = 'arv-read opacity50p hoverglow fa-solid fa-book-open';
            btn.title = 'Read without switching';
            btn.tabIndex = 0;
            btn.setAttribute('role', 'button');
            b.querySelector('.select_chat_actions')?.prepend(btn);
        }
    };
    new MutationObserver(() => { raf ||= requestAnimationFrame(add); }).observe(pop, { childList: true, subtree: true });
    const press = e => {
        const btn = e.target.closest?.('.arv-read');
        if (!btn || (e.type === 'keydown' && e.key !== 'Enter')) return;
        e.preventDefault(); e.stopImmediatePropagation();
        const o = owner(), name = btn.closest('.select_chat_block')?.getAttribute('file_name');
        if (o && name) window.Archivist.reader.open(o, name);
    };
    // first in line, so the row under it doesn't open the chat
    window.addEventListener('click', press, true);
    window.addEventListener('keydown', press, true);
    add();
}
