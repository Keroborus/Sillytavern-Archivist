// The chats window: this card's chats, or everyone's. It floats, or sits in a column when Docker docks it.
import { cfg, save, $id, isPhone, owner } from './store.js';
import { ChatList } from './list.js';
import { AllList } from './allchats.js';

let el = null, card = null, all = null;

function build() {
    if (el) return;
    el = document.createElement('div');
    el.id = 'arv-chats';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Chats');
    el.innerHTML = `<header class="arv-win-head"><div class="arv-modes" role="group" aria-label="Whose chats"><button type="button" data-mode="card">This card</button><button type="button" data-mode="all">All chats</button></div><span class="arv-gap"></span>
        <button type="button" class="arv-ic" data-do="close" title="Close" aria-label="Close the chats window"><i class="fa-solid fa-xmark"></i></button></header><div class="arv-win-card"></div><div class="arv-win-all"></div>`;
    document.body.append(el);
    // on a phone it covers the chat, so it goes once a chat is opened
    const after = () => { if (isPhone()) setTimeout(() => { if ($id('arv-reader')?.hidden !== false) close(); }, 0); };
    card = new ChatList(el.querySelector('.arv-win-card'), { after });
    all = new AllList(el.querySelector('.arv-win-all'), { after });
    const head = el.querySelector('header');
    head.addEventListener('click', e => {
        const mode = e.target.closest('[data-mode]')?.dataset.mode;
        if (mode) { cfg().chats.mode = mode; save(); show(); }
        if (e.target.closest('[data-do="close"]')) close();
    });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); });
    move(head);
    let t = 0;
    new ResizeObserver(() => {
        if (el.hidden || docked()) return;
        clearTimeout(t);
        t = setTimeout(() => { if (el.hidden || docked()) return; const c = cfg().chats; if (c.w !== el.offsetWidth || c.h !== el.offsetHeight) { c.w = el.offsetWidth; c.h = el.offsetHeight; save(); } }, 400);
    }).observe(el);
    addEventListener('resize', place);
}
/** Docker (and the phone layout) take the corner handle away, and the size with it */
const docked = () => getComputedStyle(el).resize === 'none';
function move(head) {
    let from = null;
    head.addEventListener('pointerdown', e => {
        if (e.button || e.target.closest('button') || docked()) return;
        const r = el.getBoundingClientRect();
        from = [e.clientX - r.left, e.clientY - r.top];
        head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', e => { if (!from) return; const c = cfg().chats; c.x = e.clientX - from[0]; c.y = e.clientY - from[1]; place(); });
    const drop = () => { if (from) { from = null; save(); } };
    head.addEventListener('pointerup', drop);
    head.addEventListener('pointercancel', drop);
}
function place() {
    if (!el || el.hidden) return;
    const c = cfg().chats, w = Math.min(c.w, innerWidth - 16), h = Math.min(c.h, innerHeight - 16);
    const x = c.x ?? (innerWidth - w) / 2, y = c.y ?? Math.max(60, (innerHeight - h) / 2);
    Object.assign(el.style, { width: w + 'px', height: h + 'px', left: Math.max(0, Math.min(x, innerWidth - w)) + 'px', top: Math.max(0, Math.min(y, innerHeight - 48)) + 'px' });
}
function show() {
    const mode = cfg().chats.mode;
    for (const b of el.querySelectorAll('[data-mode]')) { b.classList.toggle('is-on', b.dataset.mode === mode); b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); }
    el.querySelector('.arv-win-card').hidden = mode !== 'card';
    el.querySelector('.arv-win-all').hidden = mode !== 'all';
    (mode === 'card' ? all : card).hide();
    (mode === 'card' ? card : all).show();
}
/** mode: 'all' | 'card', or the one it was on last */
export function open(mode) {
    build();
    if (mode) { cfg().chats.mode = mode; save(); }
    el.hidden = false;
    place();
    show();
}
export function close() {
    if (!el || el.hidden) return;
    el.hidden = true;
    card.hide(); all.hide();
}
