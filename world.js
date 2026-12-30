// The world part: Living World's mood and off-screen events, moved here from Yggdrasil's world band.
// Time, place and weather are Scribe's, and Scribe shows them itself, so they start switched off.
// Reads only: Scribe.trackerOf() and window.LivingWorld. Nothing is written to either.
import { ctx, cfg, esc, $id, isPhone } from './store.js';

const flat = v => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim();
const pick = (t, ...keys) => { for (const k of keys) { const v = flat(t?.[k]); if (v) return v; } return ''; };
function tracker() {
    const chat = ctx().chat ?? [];
    for (let i = chat.length - 1; i >= 0; i--) {
        try {
            const t = globalThis.Scribe?.trackerOf ? globalThis.Scribe.trackerOf(chat[i]) : chat[i]?.tracker;
            if (t && typeof t === 'object' && Object.keys(t).length) return t;
        } catch { return null; }
    }
    return null;
}
function living() {
    const L = window.LivingWorld;
    try {
        if (!L?.state || L.settings?.()?.enabled === false) return null;
        const st = L.state();
        if (!st) return null;
        const p = L.progress?.(), on = L.generating?.();
        return {
            events: (st.active ?? []).filter(e => e?.title), pending: (st.pending ?? []).length,
            meters: (L.meters?.() ?? []).filter(m => Number.isFinite(m?.value)),
            writing: p?.done && p.done !== 'ok' ? { fail: p.done === 'stopped' ? 'Stopped' : "Couldn't write it", msg: String(p.msg ?? '') } : on || (p && !p.done) ? { label: String(p?.label ?? 'an event') } : null,
        };
    } catch { return null; }
}
const STAGE = { breaking: 'Breaking', developing: 'Developing', resolved: 'Over' };
const TIER = { news: 'News', rumor: 'Rumor', cast: 'Cast', world: 'World', cosmic: 'Cosmic' };
const stageText = ev => ev.text?.[ev.stage] ?? ev.text?.breaking ?? '';
const drift = m => Math.abs(m.value - (m.start ?? 50));

function gather() {
    const w = cfg().world, L = living(), needScene = w.time || w.location || w.weather || w.scene, t = needScene ? tracker() : null;
    const live = L?.events.filter(e => e.stage !== 'resolved') ?? [];
    return {
        time: pick(t, 'Time', 'time'), place: pick(t, 'Location', 'location'), weather: pick(t, 'Weather', 'weather'),
        present: flat(t?.CharactersPresent), L, lead: live.at(-1) ?? L?.events.at(-1) ?? null,
    };
}
function weatherIcon(s) {
    s = s.toLowerCase();
    return /thunder|storm|lightning/.test(s) ? 'fa-cloud-bolt' : /snow|sleet|blizzard/.test(s) ? 'fa-snowflake' : /rain|drizzle|shower/.test(s) ? 'fa-cloud-rain'
        : /fog|mist|haze/.test(s) ? 'fa-smog' : /wind|gust|breez/.test(s) ? 'fa-wind' : /cloud|overcast/.test(s) ? 'fa-cloud' : /clear|sun|bright|fair/.test(s) ? 'fa-sun' : 'fa-cloud-sun';
}
const clock = s => s.match(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?/i)?.[0].trim() ?? s;
const segs = v => Array.from({ length: 5 }, (_, i) => `<i class="${i < Math.round(v / 20) ? 'on' : ''}"></i>`).join('');

function line(d) {
    const w = cfg().world, out = [], item = (cls, icon, text, full = text) => out.push(`<span class="arv-w-it ${cls}" title="${esc(full)}"><i class="fa-solid ${icon}"></i><span>${esc(text)}</span></span>`);
    if (w.time && d.time) item('is-time', 'fa-clock', clock(d.time), d.time);
    if (w.location && d.place) item('is-place', 'fa-location-dot', d.place);
    if (w.weather && d.weather) item('is-weather', weatherIcon(d.weather), d.weather);
    const m = w.mood && d.L?.meters.slice().sort((a, b) => drift(b) - drift(a))[0];
    if (m) out.push(`<span class="arv-w-it is-mood" title="${esc(m.label)}: ${Math.round(m.value)} of 100"><span class="arv-mu">${esc(m.label)}</span><span class="arv-segs">${segs(m.value)}</span></span>`);
    if (w.events && d.L) {
        const ev = d.lead, more = d.L.events.length - 1, W = d.L.writing;
        if (ev) out.push(`<span class="arv-w-it is-event" title="${esc([TIER[ev.tier], STAGE[ev.stage]].filter(Boolean).join(' · '))}: ${esc(stageText(ev))}"><span class="arv-tag is-${esc(ev.stage)}">${esc(STAGE[ev.stage] ?? 'Breaking')}</span><span class="arv-w-title">${esc(ev.title)}</span>${more > 0 ? `<span class="arv-mu">+${more}</span>` : ''}</span>`);
        if (d.L.pending) out.push(`<span class="arv-w-it arv-wait" title="Waiting for your OK in Living World">${d.L.pending} waiting</span>`);
        if (W) out.push(`<span class="arv-w-it arv-wait${W.fail ? ' is-fail' : ''}" title="${esc(W.msg ?? '')}">${esc(W.fail ?? `Writing ${W.label}…`)}</span>`);
    }
    return out.join('');
}
function sheetHtml(d) {
    const w = cfg().world, L = d.L, parts = [];
    if (w.scene && (d.place || d.time)) parts.push(`<section><h3>The scene</h3><div class="arv-s-big">${esc(d.place)}</div><p class="arv-mu">${[d.time, d.weather, d.present && `With ${d.present}`].filter(Boolean).map(esc).join('<br>')}</p></section>`);
    if (L?.meters.length) parts.push(`<section><h3>World mood</h3>${L.meters.slice().sort((a, b) => drift(b) - drift(a)).map((m, i) => `<div class="arv-s-meter"><div><span>${esc(m.label)}</span><span>${m.low && m.high ? `${esc(m.low)} ↔ ${esc(m.high)}` : ''}</span></div><div class="arv-s-bar" role="img" aria-label="${esc(m.label)} ${Math.round(m.value)} of 100"><span class="${i ? '' : 'is-loud'}" style="width:${Math.max(2, Math.min(100, m.value))}%"></span></div></div>`).join('')}</section>`);
    if (L) parts.push(`<section><h3>Happening off-screen</h3>${L.events.length ? L.events.slice().reverse().map(ev => `<div class="arv-s-ev${ev.stage === 'resolved' ? ' is-over' : ''}"><small>${esc([TIER[ev.tier], STAGE[ev.stage], ev.pulled && 'in the story'].filter(Boolean).join(' · '))}</small><b>${esc(ev.title)}</b><span>${esc(stageText(ev))}</span></div>`).join('') : '<p class="arv-mu">Nothing happening right now.</p>'}
        ${L.pending ? `<p class="arv-mu">${L.pending} waiting for your OK.</p>` : ''}${window.LivingWorld?.open ? '<button type="button" class="arv-link">Open Living World</button>' : ''}</section>`);
    return parts.join('') || '<p class="arv-none">Nothing to show yet.</p>';
}

let btn = null, sheet = null, sig = '';
export function buildWorld() {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'arv-world';
    btn.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'The world: mood and off-screen events');
    btn.innerHTML = '<i class="fa-solid fa-earth-europe arv-w-globe"></i><span class="arv-w-line"></span>';
    btn.addEventListener('click', () => toggleSheet());
    sheet = document.createElement('div');
    sheet.id = 'arv-sheet';
    sheet.hidden = true;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'The world');
    sheet.addEventListener('click', e => { if (e.target.closest('.arv-link')) { toggleSheet(false); window.LivingWorld.open(); } });
    document.body.append(sheet);
    document.addEventListener('pointerdown', e => { if (!sheet.hidden && !sheet.contains(e.target) && !btn.contains(e.target)) toggleSheet(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) { toggleSheet(false); btn.focus(); } });
    addEventListener('resize', placeSheet);
    return btn;
}
export function toggleSheet(open = sheet.hidden) {
    if (open) sheet.innerHTML = sheetHtml(gather());
    sheet.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.classList.toggle('is-open', open);
    placeSheet();
}
function placeSheet() {
    if (!sheet || sheet.hidden) return;
    const bar = $id('extensionTopBar').getBoundingClientRect(), row = btn.getBoundingClientRect();
    const wide = isPhone() ? innerWidth : Math.max(320, bar.width - 24);
    Object.assign(sheet.style, { left: (isPhone() ? 0 : Math.round(bar.left + 12)) + 'px', width: Math.round(wide) + 'px', top: Math.round(Math.max(bar.bottom, row.bottom) + 2) + 'px' });
    sheet.style.maxHeight = Math.round(innerHeight - Math.max(bar.bottom, row.bottom) - 16) + 'px';
}
/** Returns true when what's on the bar changed, so the bar can re-fit */
export function updateWorld(inChat) {
    if (!btn) return false;
    const w = cfg().world, d = w.place !== 'off' && inChat ? gather() : null;
    const html = d ? line(d) : '';
    document.documentElement.classList.toggle('arv-noticker', !!html && w.events && w.ticker !== 'keep' && !!d?.L);
    if (!sheet.hidden) { if (html) { const s = sheetHtml(d); if (s !== sheet.dataset.sig) { sheet.innerHTML = s; sheet.dataset.sig = s; } } else toggleSheet(false); }
    if (html === sig) return false;
    sig = html;
    btn.hidden = !html;
    btn.querySelector('.arv-w-line').innerHTML = html;
    return true;
}
