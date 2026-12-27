/* =========================================================================
   Spawn Mobs form — the actor editor's Spawn Mobs section

   One card per row of the actor's `spawn_mobs` attribute, built from the
   #spawn-mob-card template in actor-editor.html. docs/ACTORS.md describes the
   settings, and engine/dungeon-engine/spawn-mobs.js applies them.

   Anything in a row this form has no field for is kept and saved back.

       SpawnMobsForm.init({ list, onChange });
       SpawnMobsForm.add({ actor: 'rat', every: [20, 40] });
       SpawnMobsForm.read();   // the `spawn_mobs` list, or undefined
   ========================================================================= */
const SpawnMobsForm = (() => {
    let list = null;
    let onChange = () => {};

    const field = (card, name) => card.querySelector(`[data-mob="${name}"]`);
    const valueOf = (card, name) => field(card, name).value.trim();
    const setRange = (card, name, range) => {
        const [min, max] = Array.isArray(range) ? range : [range, range];
        field(card, name + '-min').value = min ?? '';
        field(card, name + '-max').value = max ?? '';
    };
    /** [min, max], lowest first. One blank box takes the other's number; both blank give undefined. */
    const readRange = (card, name) => {
        const ends = ['-min', '-max'].map(end => parseInt(valueOf(card, name + end))).filter(n => !isNaN(n));
        return ends.length ? [Math.min(...ends), Math.max(...ends)] : undefined;
    };

    function init(options) {
        ({ list, onChange } = options);
        const changed = (e) => {
            showFields(e.target.closest('.sub-section'));
            onChange();
        };
        list.addEventListener('input', changed);
        list.addEventListener('change', changed);
    }

    function clear() { list.innerHTML = ''; }

    /** Only actors can leave and come back, and only what's chosen shows. */
    function showFields(card) {
        const isItem = valueOf(card, 'kind') === 'item';
        const show = (name, visible) => field(card, name).classList.toggle('hidden', !visible);
        show('actor-row', !isItem);
        show('item-row', isItem);
        show('returns-toggle', !isItem);
        show('returns-fields', !isItem && field(card, 'returns').checked);
    }

    function add(row = {}) {
        const { actor, item, radius, max, every, first, away, return_chance, returns_with, ...unknown } = row;
        const card = document.getElementById('spawn-mob-card').content.firstElementChild.cloneNode(true);
        // A list of items has no field; it's kept unless one is typed over it.
        if (Array.isArray(returns_with) && returns_with.length > 1) card.returnsWithList = returns_with;
        card.unknownSettings = unknown;

        field(card, 'kind').value = item !== undefined ? 'item' : 'actor';
        field(card, 'actor').value = actor || '';
        field(card, 'item').value = item || '';
        field(card, 'radius').value = radius || '';
        field(card, 'max').value = max ?? '';
        setRange(card, 'every', every);
        setRange(card, 'first', first);
        field(card, 'returns').checked = away !== undefined;
        setRange(card, 'away', away ?? [100, 250]);
        field(card, 'return_chance').value = Math.round((return_chance ?? (away === undefined ? 0.5 : 0)) * 100);
        field(card, 'returns_with').value = card.returnsWithList ? '' : [returns_with].flat()[0] || '';

        field(card, 'remove').addEventListener('click', () => { card.remove(); onChange(); });
        list.appendChild(card);
        for (const source of ['actor', 'item']) RefFields.attach(field(card, source), source);
        RefFields.attach(field(card, 'returns_with'), 'item');
        if (card.returnsWithList) field(card, 'returns_with').placeholder = card.returnsWithList.join(', ');
        showFields(card);
    }

    function readCard(card) {
        const kind = valueOf(card, 'kind');
        if (!valueOf(card, kind)) return null;
        const row = { [kind]: valueOf(card, kind) };
        for (const key of ['radius', 'max']) {
            const n = parseInt(valueOf(card, key));
            if (n > 0) row[key] = n;
        }
        for (const key of ['every', 'first']) {
            const range = readRange(card, key);
            if (range) row[key] = range;
        }
        if (kind === 'actor' && field(card, 'returns').checked) {
            row.away = readRange(card, 'away') || [100, 250];
            row.return_chance = Math.max(0, Math.min(100, parseFloat(valueOf(card, 'return_chance')) || 0)) / 100;
            const carried = valueOf(card, 'returns_with') || card.returnsWithList;
            if (carried) row.returns_with = carried;
        }
        return { ...row, ...card.unknownSettings };
    }

    function read() {
        const rows = [...list.children].map(readCard).filter(Boolean);
        return rows.length ? rows : undefined;
    }

    return { init, clear, add, read };
})();
