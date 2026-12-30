// Marks found words with the browser's own highlighter, so no message is rewritten to show them.
const can = typeof Highlight === 'function' && !!CSS.highlights;
export function mark(name, roots, phrase) {
    if (!can) return;
    CSS.highlights.delete(name);
    const q = phrase.toLowerCase();
    if (!q) return;
    const ranges = [];
    for (const root of roots) {
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode());) {
            const s = n.data.toLowerCase();
            if (s.length !== n.data.length) continue;
            for (let i = s.indexOf(q); i > -1; i = s.indexOf(q, i + q.length)) {
                const r = new Range();
                r.setStart(n, i); r.setEnd(n, i + q.length);
                ranges.push(r);
            }
        }
    }
    if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
}
/** The messages that hold the phrase, as indexes */
export const hits = (messages, phrase) => {
    const q = phrase.toLowerCase();
    return q ? messages.flatMap((m, i) => (String(m?.extra?.display_text ?? m?.mes ?? '').toLowerCase().includes(q) ? [i] : [])) : [];
};
