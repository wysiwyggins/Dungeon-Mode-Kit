/* =========================================================================
   Stats form — the actor editor's Stats section

   One card per stat, built from the #stat-card, #stat-level and #stat-change
   templates in actor-editor.html. docs/ACTORS.md describes the settings, and
   engine/actor/combat.js (processPerTurnStats, checkStatLevels) applies them.

   Anything in a stat this form has no field for is kept and saved back.

       StatForm.init({ list, attributes, onChange });
       StatForm.add('health', 10);
       StatForm.read();      // the `stats` object, or undefined
       StatForm.refresh();   // after the actor's attributes change
   ========================================================================= */
const StatForm = (() => {
    // The rate a scaled stat has at this value, unless it says otherwise (getRateScale)
    const NORMAL_VALUE = 10;

    let list = null;
    let attributes = () => ({});
    let onChange = () => {};

    const field = (root, name) => root.querySelector(`[data-stat="${name}"]`);
    const valueOf = (root, name) => field(root, name).value.trim();
    const numberIn = (root, name) => parseFloat(field(root, name).value);
    const show = (el, visible) => el.classList.toggle('hidden', !visible);
    const cards = () => [...list.children];
    const nameOf = (card) => valueOf(card, 'name');
    const fromTemplate = (id) => document.getElementById(id).content.firstElementChild.cloneNode(true);

    function init(options) {
        ({ list, attributes, onChange } = options);
        list.addEventListener('input', onChange);
        list.addEventListener('change', onChange);
    }

    function clear() { list.innerHTML = ''; }

    function onClick(root, name, fn) {
        field(root, name).addEventListener('click', () => { fn(); onChange(); });
    }

    /* ---- Building a card ---- */

    /** Add a stat's card. `open` unfolds its settings. */
    function add(name, data, { open = false } = {}) {
        const stat = data && typeof data === 'object' ? data : { max: data || 0 };
        const { max, current, per_turn, rate_scaled_by, restore_from, fatal, death_message, show_as,
            thresholds, ...unknown } = stat;
        const scale = typeof rate_scaled_by === 'string' ? { of: rate_scaled_by } : rate_scaled_by || {};

        const card = fromTemplate('stat-card');
        card.unknownSettings = unknown;
        card.loadedFatal = fatal;
        card.linkedName = name || '';
        card.querySelector('details').open = open;

        field(card, 'name').value = name || '';
        field(card, 'max').value = max ?? 0;
        field(card, 'current').value = current ?? '';
        setSignedAmount(card, per_turn);
        setPicked(field(card, 'speed'), scale.of);
        field(card, 'normal').value = scale.normal ?? NORMAL_VALUE;
        field(card, 'inverse').value = scale.inverse ? 'slower' : 'faster';
        setPicked(field(card, 'restore_from'), restore_from);
        field(card, 'fatal').value = fatal === 'full' ? 'full' : fatal ? 'empty' : '';
        field(card, 'death_message').value = death_message || '';
        field(card, 'show_as').value = show_as || '';
        for (const level of thresholds || []) addLevel(card, level);

        field(card, 'name').addEventListener('change', () => followRename(card));
        for (const key of ['name', 'max', 'current', 'fatal']) {
            field(card, key).addEventListener('change', () => fitStart(card));
        }
        onClick(card, 'remove', () => card.remove());
        onClick(card, 'add-level', () => addLevel(card, { below: 0.25 }));
        list.appendChild(card);
    }

    function addLevel(card, level) {
        const { below, above, message, state, per_turn, ...unknown } = level;
        const row = fromTemplate('stat-level');
        row.unknownSettings = unknown;
        field(row, 'side').value = above !== undefined ? 'above' : 'below';
        field(row, 'percent').value = round((above ?? below ?? 0) * 100);
        field(row, 'message').value = message || '';
        field(row, 'state').value = state || '';
        for (const [name, amount] of Object.entries(per_turn || {})) addChange(row, name, amount);
        onClick(row, 'remove-level', () => row.remove());
        onClick(row, 'add-change', () => addChange(row, '', -1));
        field(card, 'levels').appendChild(row);
        RefFields.attach(field(row, 'state'), 'state');
    }

    function addChange(level, name, amount) {
        const row = fromTemplate('stat-change');
        setSignedAmount(row, amount);
        setPicked(field(row, 'target'), name);
        onClick(row, 'remove-change', () => row.remove());
        field(level, 'changes').appendChild(row);
    }

    /** "gains 2" / "loses 2" fields, for a signed amount. */
    function setSignedAmount(root, amount) {
        const direction = field(root, 'direction');
        direction.value = amount > 0 ? 'gains' : amount < 0 ? 'loses' : direction.options[0].value;
        field(root, 'amount').value = Math.abs(amount || 1);
    }

    function signedAmount(root) {
        const sign = { gains: 1, loses: -1 }[valueOf(root, 'direction')] || 0;
        return sign * Math.abs(numberIn(root, 'amount') || 0);
    }

    const round = (n) => Math.round(n * 1e4) / 1e4;

    /* ---- Pickers ---- */

    // A picker keeps a name that isn't on the actor (now, or yet) as an option of
    // its own, so loading never loses one.
    function setPicked(select, name) {
        if (name && ![...select.options].some(o => o.value === name)) select.add(new Option(name, name));
        select.value = name || '';
    }

    function fillPicker(select, blank, groups) {
        const picked = select.value;
        const known = groups.some(([, names]) => names.includes(picked));
        const signature = JSON.stringify([groups, known || picked]);
        if (select.dataset.options === signature) return;
        select.dataset.options = signature;
        select.innerHTML = '';
        select.add(new Option(blank, ''));
        if (picked && !known) select.add(new Option(`${picked} (not on this actor)`, picked));
        for (const [label, names] of groups) {
            if (!names.length) continue;
            const group = document.createElement('optgroup');
            group.label = label;
            for (const name of names) group.appendChild(new Option(name, name));
            select.appendChild(group);
        }
        select.value = picked;
    }

    /** A renamed stat takes everything that points to it along. */
    function followRename(card) {
        const from = card.linkedName;
        const to = nameOf(card);
        if (!to) return;   // cleared on the way to a new name
        card.linkedName = to;
        if (!from || from === to || cards().some(other => nameOf(other) === from)) return;
        for (const select of list.querySelectorAll('[data-picks="stat"]')) {
            if (select.value === from) setPicked(select, to);
        }
    }

    /* ---- Keeping settings in step ---- */

    const diesWhen = (card) => (nameOf(card) === 'health' ? 'empty' : valueOf(card, 'fatal'));

    /** Keep the starting value inside the stat, and off the end that kills. */
    function fitStart(card) {
        const start = field(card, 'current');
        const max = numberIn(card, 'max') || 0;
        const dies = diesWhen(card);
        const highest = dies === 'full' ? max - 1 : max;
        const value = parseFloat(start.value);
        if (isNaN(value)) {
            if (dies === 'full') start.value = 0;
        } else if (dies === 'full' && value > highest) start.value = Math.max(0, highest);
        else if (dies === 'empty' && value <= 0) start.value = '';
        else start.value = Math.max(0, Math.min(highest, value));
    }

    const startOf = (card) => {
        const start = numberIn(card, 'current');
        return isNaN(start) ? numberIn(card, 'max') || 0 : start;
    };

    /** Update pickers, which fields show, and the summaries. */
    function refresh() {
        const names = cards().map(nameOf);
        const numbers = attributes();
        for (const card of cards()) {
            const name = nameOf(card);
            const others = [...new Set(names)].filter(n => n && n !== name);
            // The engine reads a stat before an attribute of the same name
            const attributeNames = Object.keys(numbers).filter(n => !names.includes(n)).sort();
            fillPicker(field(card, 'speed'), 'nothing', [['Stats', others], ['Attributes', attributeNames]]);
            fillPicker(field(card, 'restore_from'), 'nothing (free)', [['Stats', others]]);
            for (const level of field(card, 'levels').children) {
                const targets = [...level.querySelectorAll('[data-stat="target"]')];
                for (const target of targets) {
                    // Each stat once per level
                    const taken = targets.filter(t => t !== target).map(t => t.value);
                    fillPicker(target, 'choose a stat…', [['Stats', others.filter(n => !taken.includes(n))]]);
                }
                show(field(level, 'add-change'), others.length > targets.length);
            }

            const perTurn = signedAmount(card);
            const speed = valueOf(card, 'speed');
            show(field(card, 'amount'), valueOf(card, 'direction') !== 'same');
            show(field(card, 'speed-row'), perTurn !== 0 || speed);
            show(field(card, 'speed-details'), speed);
            show(field(card, 'paid-row'), perTurn > 0);

            const fatal = field(card, 'fatal');
            if (name === 'health') fatal.value = 'empty';
            fatal.disabled = name === 'health';
            show(field(card, 'death-row'), fatal.value);

            const start = field(card, 'current');
            start.min = fatal.value === 'empty' ? 1 : 0;
            field(card, 'summary').textContent = names.filter(n => n && n === name).length > 1
                ? `Two stats are named ${name}: only the last one is saved.`
                : summarize(card, perTurn, numbers);
        }
    }

    /** What a stat does on its own, before equipment and other stats' levels. */
    function summarize(card, perTurn, numbers) {
        if (!perTurn) return 'Changes only when something changes it.';
        const speed = valueOf(card, 'speed');
        let rate = Math.abs(perTurn);
        let at = '';
        if (speed) {
            const source = cards().find(c => nameOf(c) === speed);
            const value = source ? startOf(source) : numbers[speed];
            if (typeof value === 'number') {
                const normal = numberIn(card, 'normal') || NORMAL_VALUE;
                rate *= valueOf(card, 'inverse') === 'slower'
                    ? normal / Math.max(1, value) : Math.max(0, value) / normal;
                at = ` at ${speed} ${value}`;
            }
        }
        const start = startOf(card);
        const distance = perTurn < 0 ? start : (numberIn(card, 'max') || 0) - start;
        const amount = Math.round(rate * 100) / 100;
        const source = perTurn > 0 && valueOf(card, 'restore_from');
        const text = `${perTurn < 0 ? 'Loses' : 'Gains'} ${amount} a turn${at}${source ? `, taken from ${source}` : ''}`;
        if (!(rate > 0) || distance <= 0) return `${text}.`;
        const turns = Math.ceil(distance / rate);
        return `${text}: ${perTurn < 0 ? 'empty' : 'full'} in about ${turns} turn${turns === 1 ? '' : 's'}.`;
    }

    /* ---- Reading it back ---- */

    function readLevel(row) {
        const percent = numberIn(row, 'percent');
        const level = { [valueOf(row, 'side')]: round(Math.max(0, Math.min(100, percent || 0)) / 100) };
        if (valueOf(row, 'message')) level.message = valueOf(row, 'message');
        if (valueOf(row, 'state')) level.state = valueOf(row, 'state');
        const changes = {};
        for (const change of field(row, 'changes').children) {
            const target = valueOf(change, 'target');
            const amount = signedAmount(change);
            if (target && amount) changes[target] = amount;
        }
        if (Object.keys(changes).length) level.per_turn = changes;
        return { ...level, ...row.unknownSettings };
    }

    function readCard(card) {
        const stat = { max: numberIn(card, 'max') || 0 };
        const start = numberIn(card, 'current');
        if (!isNaN(start) && start !== stat.max) stat.current = start;
        const perTurn = signedAmount(card);
        if (perTurn) stat.per_turn = perTurn;
        const speed = valueOf(card, 'speed');
        if (speed) {
            const normal = numberIn(card, 'normal') || NORMAL_VALUE;
            const inverse = valueOf(card, 'inverse') === 'slower';
            stat.rate_scaled_by = normal === NORMAL_VALUE && !inverse ? speed
                : { of: speed, normal, ...(inverse && { inverse }) };
        }
        if (perTurn > 0 && valueOf(card, 'restore_from')) stat.restore_from = valueOf(card, 'restore_from');
        // Health dies when empty without saying so
        const fatal = nameOf(card) === 'health' ? card.loadedFatal
            : { empty: true, full: 'full' }[valueOf(card, 'fatal')];
        if (fatal) stat.fatal = fatal;
        if (diesWhen(card) && valueOf(card, 'death_message')) stat.death_message = valueOf(card, 'death_message');
        if (valueOf(card, 'show_as')) stat.show_as = valueOf(card, 'show_as');
        const levels = [...field(card, 'levels').children].map(readLevel);
        if (levels.length) stat.thresholds = levels;
        Object.assign(stat, card.unknownSettings);
        // A stat that only has a maximum is written as that number
        return Object.keys(stat).length === 1 ? stat.max : stat;
    }

    function read() {
        const stats = {};
        for (const card of cards()) if (nameOf(card)) stats[nameOf(card)] = readCard(card);
        return Object.keys(stats).length ? stats : undefined;
    }

    return { init, clear, add, read, refresh };
})();
