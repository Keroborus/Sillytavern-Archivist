// The small pop-up menu, for ⋯ on the bar and ⋮ in the lists.
import { esc } from './store.js';
let el = null, items = [], from = null;

export function hideMenu(focus = false) { if (!el) return; el.remove(); el = null; if (focus) from?.focus?.(); }
/** at: the click (or an element) it opens beside */
export function showMenu(at, list) {
    hideMenu();
    from = at.target?.closest?.('button, [tabindex]') ?? at;
    items = list.filter(Boolean);
    el = document.createElement('div');
    el.className = 'arv-menu';
    el.setAttribute('role', 'menu');
    el.innerHTML = items.map((it, i) => it.head ? `<div class="arv-menu-h">${esc(it.head)}</div>`
        : it.colors ? `<div class="arv-menu-c" role="group" aria-label="Colour"><button type="button" role="menuitem" data-i="${i}" data-c="default" title="No colour"><i class="fa-solid fa-ban"></i></button>${Object.entries(it.colors).map(([k, v]) => `<button type="button" role="menuitem" data-i="${i}" data-c="${k}" title="${k}" class="${it.now === k ? 'is-on' : ''}" style="background:${v}"></button>`).join('')}</div>`
            : `<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? 'is-danger' : ''}"${it.off ? ' disabled' : ''}><i class="fa-solid fa-fw ${it.icon}"></i><span>${esc(it.text)}</span></button>`).join('');
    document.body.append(el);
    const r = from.getBoundingClientRect(), m = el.getBoundingClientRect();
    const byPointer = at.type === 'contextmenu';
    const x = byPointer ? at.clientX : r.right - m.width, y = byPointer ? at.clientY : r.bottom + 4;
    el.style.left = Math.max(8, Math.min(x, innerWidth - m.width - 8)) + 'px';
    el.style.top = Math.max(8, y + m.height > innerHeight - 8 ? (byPointer ? innerHeight - m.height - 8 : Math.max(8, r.top - m.height - 4)) : y) + 'px';
    el.addEventListener('click', e => {
        e.stopPropagation();
        const b = e.target.closest('button[data-i]');
        if (!b) return;
        const it = items[b.dataset.i];
        hideMenu();
        it.run(b.dataset.c);
    });
    el.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}
export const menuOpen = () => !!el;
document.addEventListener('pointerdown', e => { if (el && !el.contains(e.target)) hideMenu(); }, true);
document.addEventListener('keydown', e => {
    if (!el) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); return hideMenu(true); }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...el.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement);
    all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
}, true);
