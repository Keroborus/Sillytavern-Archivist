// All chats: every chat of every card and group. Newest first, or a card at a time with that card's own groups.
// With a large collection reading them all takes a while (SillyTavern reads each file to count its messages), so:
// the newest come a stretch at a time, a card's chats are read when you open the card, typing looks through names only,
// and looking inside the messages waits until you ask for it.
import { cfg, save, esc, everyone, whoIs, owner, ctx } from './store.js';
import { recentChats, chatNames, searchEverything } from './chats.js';
import { ChatList, loadChats, loaded, faceOf } from './list.js';

const STEPS = [100, 300, 1000, 1e6], SHOWN = 200;

export class AllList extends ChatList {
    edits = false;       // no rename or delete here: too easy to hit the wrong card's chat
    recent = null; full = false; step = 0; loading = false; names = null; found = null; error = '';
    openCards = new Set();

    frame() {
        return `<div class="arv-list-head">
            <input type="search" class="text_pole arv-list-find" placeholder="Find a card or chat" aria-label="Find a card or chat by name">
            <select class="text_pole arv-sort" aria-label="Order"><option value="newest">Newest</option><option value="card">By card</option></select>
            <button type="button" class="arv-ic" data-do="again" title="Read the list again" aria-label="Read the list again"><i class="fa-solid fa-rotate-right"></i></button>
        </div><div class="arv-list-body"></div>`;
    }
    wire() {
        super.wire();
        const sort = this.host.querySelector('.arv-sort');
        sort.value = cfg().chats.sort;
        sort.addEventListener('change', () => { cfg().chats.sort = sort.value; save(); this.body.scrollTop = 0; this.draw(); });
        this.host.querySelector('.arv-list-find').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.deep(); } });
        this.body.addEventListener('scroll', () => { if (this.body.scrollHeight - this.body.scrollTop - this.body.clientHeight < 600) this.more(); }, { passive: true });
    }
    whoAt(t) { const k = t.closest?.('[data-card]')?.dataset.card; return k ? whoIs(k) : null; }
    stale() { this.old = true; this.names = null; }
    touch(o, now) {
        const it = this.recent?.find(c => c.key === o.key && c.id === o.chat);
        if (it) now(it); else if (this.recent) this.old = true;
    }

    async more(again = false) {
        if (this.loading || (!again && (this.full || this.query || cfg().chats.sort !== 'newest'))) return;
        if (this.recent && !again) this.step = Math.min(this.step + 1, STEPS.length - 1);
        const max = STEPS[this.step];
        this.loading = true; this.old = false; this.error = '';
        this.foot();
        try { this.recent = await recentChats(max); this.full = this.recent.length < max; } catch (err) { this.error = err.message; }
        this.loading = false;
        this.draw();
    }
    foot() { const f = this.body.querySelector('.arv-foot'); if (f) f.textContent = this.loading ? 'Loading more chats…' : ''; }

    /** Typing: the names of cards and chats */
    async find(q) {
        this.query = q; this.found = null;
        const run = ++this.run;
        if (q && !this.names) {
            this.body.classList.add('is-busy');
            const all = everyone(), names = [];
            let i = 0;
            await Promise.all(Array.from({ length: 8 }, async () => { while (i < all.length) { const who = all[i++]; try { for (const id of await chatNames(who)) names.push({ key: who.key, id, at: who.at, name: `${who.name} ${id}`.toLowerCase() }); } catch { /* that card is left out */ } } }));
            this.names = names;
        }
        if (run !== this.run) return;
        this.body.classList.remove('is-busy');
        this.body.scrollTop = 0;
        this.draw();
    }
    /** Enter: inside the messages, of every chat there is */
    async deep() {
        const q = this.host.querySelector('.arv-list-find').value.trim();
        if (!q) return;
        if (q !== this.query) await this.find(q);
        const run = ++this.run;
        this.found = 'busy';
        this.draw();
        let got;
        try { got = await searchEverything(q, SHOWN); } catch (err) { got = null; this.error = err.message; }
        if (run !== this.run) return;
        this.found = got;
        this.draw();
    }

    async draw() {
        const c = cfg().chats, top = this.body.scrollTop;
        let html;
        if (this.query) html = this.searchHtml();
        else if (c.sort === 'card') html = this.cardsHtml();
        else {
            if (!this.recent || this.old) { if (!this.loading) this.more(true); }
            html = this.recent ? this.recent.slice().sort((a, b) => b.at - a.at).map(x => this.one(x)).join('') || '<p class="arv-none">No chats yet.</p>'
                : `<p class="arv-none">${this.error ? `Couldn't load the chats. ${esc(this.error)}` : 'Loading your newest chats…'}</p>`;
            html += `<p class="arv-none arv-foot">${this.loading && this.recent ? 'Loading more chats…' : this.recent && !this.full && !this.loading ? '' : ''}</p>`;
        }
        this.body.innerHTML = html;
        this.body.scrollTop = top;
        // a tall window can hold more than the first stretch
        if (this.recent && !this.full && !this.loading && !this.error && this.body.clientHeight && this.body.scrollHeight <= this.body.clientHeight + 40) this.more();
    }
    one(x) { const who = whoIs(x.key); return who ? this.row(who, x, null, true) : ''; }

    cardsHtml() {
        const here = owner()?.key;
        return everyone().map(who => {
            const open = this.openCards.has(who.key), chats = open && loaded(who.key);
            if (open && !chats) loadChats(who).then(() => this.draw(), () => { this.openCards.delete(who.key); this.draw(); toastr.error(`Couldn't load ${who.name}'s chats.`); });
            return `<section class="arv-card${open ? '' : ' is-shut'}" data-card="${esc(who.key)}"><div class="arv-group-h arv-card-h${here === who.key ? ' is-current' : ''}" role="button" tabindex="0" aria-expanded="${open}"><i class="fa-solid fa-chevron-down arv-chev"></i>${faceOf(who)}<span class="arv-group-n">${esc(who.name)}</span><small>${chats ? chats.length : ''}</small></div>
                <div class="arv-group-b">${!open ? '' : chats ? this.html(who, chats) : '<p class="arv-none">Loading chats…</p>'}</div></section>`;
        }).join('') || '<p class="arv-none">No chats yet.</p>';
    }
    searchHtml() {
        const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
        if (Array.isArray(this.found)) {
            return `<div class="arv-rest">${this.found.length ? `Found in ${this.found.length >= SHOWN ? `the ${SHOWN} newest matching` : this.found.length} chat${this.found.length === 1 ? '' : 's'}` : 'No chat says that.'}</div>${this.found.map(x => this.one(x)).join('')}`;
        }
        const known = new Map((this.recent ?? []).map(c => [`${c.key}::${c.id}`, c]));
        const all = (this.names ?? []).filter(n => words.every(w => n.name.includes(w)))
            .map(n => known.get(`${n.key}::${n.id}`) ?? loaded(n.key)?.find(c => c.id === n.id && Object.assign(c, { key: n.key })) ?? { key: n.key, id: n.id, at: 0, card: n.at })
            .sort((a, b) => (b.at || b.card) - (a.at || a.card));
        return `${this.found === 'busy' ? '<p class="arv-none">Reading every chat. With a lot of chats this can take a minute…</p>' : `<button type="button" class="arv-deep" data-do="deep"><i class="fa-solid fa-magnifying-glass"></i><span>Search inside every message for “${esc(this.query)}”</span></button>`}
            ${all.slice(0, SHOWN).map(x => this.one(x)).join('') || '<p class="arv-none">No card or chat has that name.</p>'}
            ${all.length > SHOWN ? `<p class="arv-none">${all.length - SHOWN} more. Type a little more to narrow it down.</p>` : ''}`;
    }

    async click(e) {
        const what = e.target.closest('[data-do]')?.dataset.do;
        if (what === 'deep') return this.deep();
        if (what === 'again') {
            const { refreshLists } = await import('./list.js');
            await ctx().getCharacters?.();
            return refreshLists({ all: true });
        }
        const head = e.target.closest('.arv-card-h');
        if (head) {
            const key = head.parentElement.dataset.card;
            if (!this.openCards.delete(key)) this.openCards.add(key);
            return this.draw();
        }
        return super.click(e);
    }
}
