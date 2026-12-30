/* =========================================================================
   machine-form.js — the machine editor's form (editors/machine-editor.html)
   -------------------------------------------------------------------------
   The form edits state.machine, a copy of one entry of machines.json, in place.
   Settings it has no field for stay as they are.

   Settings that can't go together can't be chosen together: every part is one
   dropdown that shows its own fields only, and a choice another part rules out
   is disabled. The rules are the engine's (_unknownMachinePart and
   _unknownPuzzlePart in engine/entity-manager/, _unknownAreaPart in
   machine-areas.js). Fields taken out by a choice come back if it's undone
   before the tab is left.

   Classic script sharing the page's global scope. Load after machine-widgets.js.
   ========================================================================= */
"use strict";

/* ---- Kinds of parts. Each lists the fields that belong to it alone. ---- */

const ENTRANCE_KINDS = [
    { value: 'key', label: 'colored lock, its key elsewhere', fields: ['key_held_by', 'carried_by'] },
    { value: 'lever', label: 'gate and a lever elsewhere', fields: ['hidden'] },
    { value: 'plate', label: 'gate and a stone to push onto a plate', fields: ['turns'] },
    { value: 'two_plates', label: 'the same, but moving the stone shuts a case', fields: ['turns'] },
    { value: 'throw_plate', label: 'gate and a plate in a pit, to throw something on', fields: [] },
    { value: 'kill', label: 'gate, opened by killing a creature elsewhere', fields: ['actor'] },
    { value: 'burn', label: 'timber to burn', fields: ['provides'] },
    { value: 'shatter', label: 'statue to shatter', fields: ['provides'] },
    { value: 'ambush', label: 'statue that turns into a creature', fields: ['actor'] },
    { value: 'secret', label: 'hidden door', fields: [] },
    { value: 'push', label: 'piece of wall to push in', fields: [] },
];

const OBSTACLE_KINDS = [
    { value: 'moat', label: 'moat around the prize', fields: ['actor', 'bridged', 'raised_by'], needsPrize: true, once: true },
    { value: 'pits', label: 'weak floor over a drop', fields: ['cover'] },
    { value: 'barricade', label: 'timber around the prize', fields: [], needsPrize: true, once: true },
    { value: 'traps', label: 'traps', fields: ['vent', 'count', 'near', 'hidden'] },
    { value: 'pools', label: 'pools', fields: ['actor', 'count', 'size', 'creature'] },
];

const EFFECT_KINDS = [
    { value: 'release', label: 'release creatures', fields: ['actor', 'count', 'from', 'delay'] },
    { value: 'vent', label: 'open a hidden vent', fields: ['actor', 'count', 'near', 'delay'] },
    { value: 'collapse', label: 'collapse the floor', fields: [], needsPrize: true },
    { value: 'flood', label: 'flood the room', fields: ['actor'] },
    { value: 'seal', label: 'shut the way in', fields: ['provides', 'delay'], needsOpenDoorway: true },
    { value: 'bridge', label: 'make a way back over the moat', fields: [], needsMoat: true },
];

const HOLDERS = [
    { value: 'floor', label: 'the floor', fields: [] },
    { value: 'pedestal', label: 'a pedestal', fields: [] },
    { value: 'chest', label: 'a chest', fields: [] },
    { value: 'locked_chest', label: 'a locked chest', fields: [] },
    { value: 'creature', label: 'a creature', fields: ['creature'] },
    { value: 'thief', label: 'a pedestal, until a thief sees the player', fields: ['creature'] },
    { value: 'cage', label: 'a shut case', fields: ['release'] },
];

/** Everything that belongs to a room or an area alone. Prizes and guardians follow different rules in each. */
const PLACES = {
    room: ['room', 'entrance', 'take_one', 'obstacle', 'on_take', 'on_step', 'prizes', 'guardians'],
    area: ['area', 'patches', 'prizes', 'guardians'],
};

const NEEDS_PRIZE = 'needs a prize';

/** What a prize that holds no key falls back on (DEFAULT_PRIZE in engine/entity-manager/machines.js). */
const USUAL_PRIZE = ['staff', 'ring', 'weapon', 'armor'];

/** Turns when there's no `turns` (DEFAULT_PUSH_TURNS in the same file). */
const PUSH_TURNS = { plate: 3, two_plates: 2 };

/* ---- Reading the machine ---- */

const isArea = (def) => !!def.area;
const obstaclesOf = (def) => [].concat(def.obstacle ?? []);
const effectsOf = (def) => [...(def.on_take ?? []), ...(def.on_step ?? [])];
const hasSeal = (def) => effectsOf(def).some(effect => effect.do === 'seal');
/** A moat with no way across, which is what `bridge` is for. */
const hasOpenMoat = (def) => obstaclesOf(def).some(o => o.kind === 'moat' && !o.bridged);
const patchName = (patch) => patch.actor ?? patch.entity;
/** A machine that can hold another's key. */
const canHoldKey = (def) => !isArea(def) && (def.prizes ?? []).some(prize => prize.holds === 'held_key');

/** The part of a machine that can't do without its prize, or null. */
function partNeedingPrize(def) {
    const obstacle = obstaclesOf(def).find(o => o.kind === 'moat' || o.kind === 'barricade');
    if (obstacle) return obstacle.kind;
    if (obstaclesOf(def).some(o => o.near === 'prize')) return 'the traps';
    if (def.on_take?.length) return 'what happens when it’s taken';
    if ((def.on_step ?? []).some(effect => effect.do === 'collapse' || effect.near === 'prize')) return 'an effect';
    return !isArea(def) && (def.guardians ?? []).some(row => row.near === 'prize') ? 'a guardian' : null;
}

/* ---- Changing kinds ---- */

const keptFields = new WeakMap();   // part -> { kind: the fields it had }

/** Give a part another kind: its old kind's own fields go, the new one's come back. */
function changeKind(part, key, kinds, value) {
    const fieldsOf = (kind) => kinds.find(k => k.value === kind)?.fields ?? [];
    const kept = keptFields.get(part) ?? {};
    const old = part[key];
    kept[old] = {};
    for (const field of fieldsOf(old)) {
        if (field in part) kept[old][field] = part[field];
        delete part[field];
    }
    keptFields.set(part, kept);
    setOrDelete(part, key, value);
    Object.assign(part, kept[value]);
}

const keptPlaces = new WeakMap();   // machine -> { room: {...}, area: {...} }

function changePlace(def, place) {
    const old = isArea(def) ? 'area' : 'room';
    if (old === place) return;
    const kept = keptPlaces.get(def) ?? {};
    kept[old] = {};
    for (const key of PLACES[old]) {
        if (key in def) kept[old][key] = def[key];
        delete def[key];
    }
    keptPlaces.set(def, kept);
    Object.assign(def, kept[place] ?? (place === 'area' ? { area: { size: [30, 60] }, patches: [] } : { room: { size: [20, 150] } }));
}

/* ---- Small builders ---- */

/** Commit and draw the form again, for a change that other parts depend on. */
function redrawForm() { commit(); render(); }

/** A dropdown of kinds. `why(kind)` says why one can't be picked now, or nothing. */
function kindSelect(kinds, current, onPick, { blank, why = () => null } = {}) {
    const select = el('select', {});
    if (blank) select.appendChild(el('option', { value: '' }, blank));
    for (const kind of kinds) {
        const reason = kind.value === current ? null : why(kind);
        const option = el('option', { value: kind.value }, reason ? `${kind.label} (${reason})` : kind.label);
        option.disabled = !!reason;
        select.appendChild(option);
    }
    if (current && !kinds.some(kind => kind.value === current)) select.appendChild(el('option', { value: current }, `${current} (unknown)`));
    select.value = current ?? '';
    select.addEventListener('change', () => { onPick(select.value); redrawForm(); });
    return select;
}

const labelled = (label, control, tip) => el('div', { class: 'field-row' }, labelEl(label, tip), control);

/** A name from one RefFields source. */
const refRow = (label, obj, key, ref, tip, placeholder) => {
    const row = fieldRow(label, obj, key, { ref, tip });
    if (placeholder) row.querySelector('input').placeholder = placeholder;
    return row;
};

/** A checkbox whose setting is left out when it's off. */
function flagRow(label, obj, key, tip, { rerender = false } = {}) {
    return el('div', { class: 'field-row' }, el('label', {}, ''), toggleLine(label, obj[key], (on) => {
        if (on) obj[key] = true; else delete obj[key];
        commit();
        if (rerender) render();
    }, tip));
}

/** A card per entry of a list, each with a remove button (`keepWhy(entry)`: why it can't go). */
function cardList(entries, build, { onRemove, keepWhy = () => null, addLabel, onAdd, addWhy }) {
    const list = el('div', {});
    entries.forEach((entry, i) => {
        const [head, ...rows] = build(entry, i);
        const why = keepWhy(entry);
        const remove = removeButton(() => { onRemove(i); redrawForm(); }, why ? `Can’t be removed: it’s needed by ${why}` : 'Remove');
        remove.disabled = !!why;
        list.appendChild(el('div', { class: 'pattern-box' }, el('div', { class: 'depth-row-head' }, head, remove), ...rows.filter(Boolean)));
    });
    const add = el('button', { type: 'button', class: 'add-btn', onclick: () => { onAdd(); redrawForm(); } }, addLabel);
    add.disabled = !!addWhy;
    if (addWhy) add.title = addWhy;
    list.appendChild(add);
    return list;
}

/** cardList over def[key], which goes away when its last entry does. */
function partList(def, key, build, { fresh, ...opts }) {
    return cardList(def[key] ?? [], build, {
        ...opts,
        onAdd: () => { (def[key] ??= []).push(fresh()); },
        onRemove: (i) => { def[key].splice(i, 1); setOrDelete(def, key, def[key]); },
    });
}

/* Dropdowns that list the patches. Redrawn one by one when a patch is renamed, since
   drawing the whole form again would take the focus from the next field. */
let patchLists = [];

function patchListRow(build) {
    const holder = el('div', {});
    const draw = () => holder.replaceChildren(...[build()].filter(Boolean));
    draw();
    patchLists.push(draw);
    return holder;
}

/** An actor or a floor entity, by name: one or the other. */
function thingPicker(part, onRename = () => {}) {
    const select = el('select', { title: 'An actor does something or can be bumped into. An entity is a mark on the floor.' },
        el('option', { value: 'entity' }, 'floor entity'), el('option', { value: 'actor' }, 'actor'));
    select.value = part.actor !== undefined ? 'actor' : 'entity';
    const key = select.value;
    const input = el('input', { type: 'text', value: part[key] });
    let settled = part[key];
    input.addEventListener('input', () => { part[key] = input.value.trim(); commit(); });
    // Not at every letter: a name half typed belongs to nothing.
    input.addEventListener('change', () => { onRename(settled, part[key]); settled = part[key]; commit(); });
    select.addEventListener('change', () => {
        changeKeyInPlace(part, key, select.value);
        part[select.value] = '';
        onRename(settled, '');
        if (select.value === 'entity') switchOff(part, 'attributes'); else switchOn(part, {}, 'attributes');
        redrawForm();
    });
    const holder = el('span', { class: 'thing-picker' }, select, input);
    RefFields.attach(input, key);
    return holder;
}

/** Rename a key without moving it to the end. */
function changeKeyInPlace(obj, from, to) {
    const entries = Object.entries(obj);
    for (const key of Object.keys(obj)) delete obj[key];
    for (const [key, value] of entries) obj[key === from ? to : key] = value;
}

/** `attributes` set on an actor, one per row. */
function attributesRow(part) {
    const rows = Object.entries(part.attributes ?? {});
    const list = el('div', { class: 'dynamic-list' });
    const parse = (text) => { try { return JSON.parse(text); } catch { return text; } };
    const write = () => {
        const kept = rows.filter(([name]) => name);
        if (kept.length) part.attributes = Object.fromEntries(kept); else delete part.attributes;
        commit();
    };
    const redraw = () => list.replaceChildren(...rows.map((row, i) => {
        const name = el('input', { type: 'text', value: row[0], placeholder: 'attribute' });
        const value = el('input', { type: 'text', value: typeof row[1] === 'string' ? row[1] : JSON.stringify(row[1]), placeholder: 'value' });
        name.addEventListener('input', () => { row[0] = name.value.trim(); write(); });
        value.addEventListener('input', () => { row[1] = parse(value.value.trim()); write(); });
        return el('div', { class: 'list-item' }, name, value, removeButton(() => { rows.splice(i, 1); write(); redraw(); }));
    }), el('button', { type: 'button', class: 'add-btn', onclick: () => { rows.push(['', '']); redraw(); } }, '+ Add Attribute'));
    redraw();
    return el('div', { class: 'field-row names-row' }, labelEl('Attributes', 'Set on each one placed, over the actor’s own.'), list);
}

/* ---- Sections ---- */

/** Every section for the machine, in order. */
function machineSections(def) {
    patchLists = [];
    return isArea(def)
        ? [placeSection(def), patchesSection(def), prizesSection(def), guardiansSection(def), dressingSection(def)]
        : [placeSection(def), entranceSection(def), prizesSection(def), obstaclesSection(def),
            def.prizes?.length ? effectsSection(def, 'on_take', 'When the prize is taken', '+ Add Effect') : null,
            effectsSection(def, 'on_step', 'When a plate is stepped on', '+ Add Effect'),
            guardiansSection(def), dressingSection(def)].filter(Boolean);
}

function placeSection(def) {
    const { det, body } = section('Place', { open: true });
    const place = isArea(def) ? 'area' : 'room';
    const choice = (value, text) => {
        const input = el('input', { type: 'radio', name: 'machine-place', value });
        input.checked = value === place;
        input.addEventListener('change', () => { changePlace(def, value); redrawForm(); });
        return el('label', { class: 'label-auto' }, input, ` ${text}`);
    };
    body.appendChild(labelled('Built in', el('span', { class: 'checkbox-row' },
        choice('room', 'a room of its own'), choice('area', 'an area of open floor'))));
    // A machine with no `room` takes any; the object appears once something is filled in.
    const where = def[place] ?? {};
    const attach = () => { if (Object.keys(where).length) def[place] = where; else if (place === 'room') delete def.room; };
    const size = countRow('Size', where, 'size', { min: 1, always: true, fallback: 'any', tip: 'Floor tiles, fewest and most.' });
    size.addEventListener('input', () => { attach(); commit(); });
    body.appendChild(size);
    if (place === 'room') {
        const wall = refRow('Walls', where, 'wall', 'actor', 'What the walls become, such as metal_wall to keep diggers out.', 'as they are');
        wall.addEventListener('input', () => { attach(); commit(); });
        body.appendChild(wall);
    }
    const floors = el('div', { class: 'field-row' }, labelEl('Floors', 'The first and last it suits. A level can still pick it on others by giving floors of its own.'));
    for (const [field, placeholder] of [['min', 'first'], ['max', 'last']]) {
        const input = el('input', { type: 'number', class: 'width-small', min: 1, value: def[field], placeholder });
        input.addEventListener('input', () => { setOrDelete(def, field, numberOf(input)); commit(); });
        if (field === 'max') floors.appendChild(el('span', {}, 'to'));
        floors.appendChild(input);
    }
    body.appendChild(floors);
    return det;
}

function entranceSection(def) {
    const { det, body } = section('Way in', { open: true });
    const entrance = def.entrance;
    body.appendChild(labelled('Doorway', kindSelect(ENTRANCE_KINDS, entrance?.kind, (kind) => {
        if (!kind) { switchOff(def, 'entrance'); return; }
        if (!def.entrance) switchOn(def, { entrance: {} });
        changeKind(def.entrance, 'kind', ENTRANCE_KINDS, kind);
        if (kind === 'key' && !def.entrance.key_held_by && !def.entrance.carried_by) def.entrance.key_held_by = 'any';
    }, {
        blank: 'open',
        why: () => (hasSeal(def) ? 'an effect shuts the open doorway' : null),
    })));
    if (!entrance) return det;
    const { kind } = entrance;
    if (kind === 'key') {
        body.appendChild(pickRows('Key held by', entrance, 'key_held_by', 'key_machine', { always: true, addText: 'add a machine…',
            any: { label: 'any machine that can hold one', only: 'only these machines', addText: 'change the odds of one of them…' },
            tip: 'One of them is built on the same floor, with the key as its prize.' }));
        body.appendChild(pickRows('Or carried by', entrance, 'carried_by', 'actor', { always: true, addText: 'add a creature…',
            tip: 'A creature somewhere on the floor that has the key when no machine does. None: the key lies on the floor.' }));
    } else if (kind === 'lever') {
        body.appendChild(flagRow('The lever looks like a wall', entrance, 'hidden'));
    } else if (kind === 'plate' || kind === 'two_plates') {
        body.appendChild(sliderRow('Turns', entrance, 'turns', { min: 0, max: 6, def: PUSH_TURNS[kind],
            tip: 'How many times the stone has to change direction, at the least. Pits and columns are put in the way until it does, or as near as there’s room for.' }));
        if (kind === 'two_plates') {
            body.appendChild(el('p', { class: 'hint' }, 'The case holds the key to a prize in a locked chest. With no locked chest, it holds a staff, ring, weapon or armor.'));
        }
    } else if (kind === 'burn' || kind === 'shatter') {
        body.appendChild(namesRow('Left out', entrance, 'provides', 'item', {
            tip: `One of these is left elsewhere on the floor. None: ${kind === 'burn' ? 'an incendiary dart or potion of incineration' : 'a scroll of shattering'}.` }));
    } else if (kind === 'kill' || kind === 'ambush') {
        body.appendChild(pickRows('Creature', entrance, 'actor', 'actor'));
    }
    return det;
}

function prizesSection(def) {
    const { det, body } = section('Prizes', { open: true });
    const area = isArea(def);
    if (!area && (def.prizes?.length || def.take_one)) {
        const row = flagRow('The player can keep only one', def, 'take_one',
            'Taking one shuts the cases over the rest, and putting it back opens them.');
        // Each prize gets a case of its own, in place of whatever held it.
        row.addEventListener('change', () => {
            for (const prize of def.prizes ?? []) {
                if (def.take_one) switchOff(prize, 'held_by', 'creature', 'release');
                else switchOn(prize, {}, 'held_by', 'creature', 'release');
            }
            redrawForm();
        });
        body.appendChild(row);
    }
    const needed = partNeedingPrize(def);
    body.appendChild(partList(def, 'prizes', prize => prizeCard(def, prize, area), {
        fresh: () => ({ holds: ['potion', 'scroll'] }),
        keepWhy: () => (def.prizes.length === 1 ? needed : null),
        addLabel: '+ Add Prize',
    }));
    return det;
}

function prizeCard(def, prize, area) {
    const isKey = prize.holds === 'held_key';
    const kinds = [{ value: 'items', label: 'one of these' }, { value: 'key', label: 'another machine’s key' }];
    const head = area ? el('span', { class: 'mini-label' }, 'One of these, on the floor')
        : kindSelect(kinds, isKey ? 'key' : 'items', (value) => {
            // The same list means "holds" or "when there's no key to hold".
            if (value === 'key') {
                switchOff(prize, 'count');
                setOrDelete(prize, 'otherwise', String(prize.holds) === String(USUAL_PRIZE) ? undefined : prize.holds);
                prize.holds = 'held_key';
            }
            else {
                switchOn(prize, {}, 'count');
                prize.holds = prize.otherwise ?? [...USUAL_PRIZE];
                delete prize.otherwise;
            }
        }, { why: kind => (kind.value === 'key' && canHoldKey(def) ? 'another prize has it' : null) });
    const rows = [
        namesRow(isKey ? 'With no key' : 'Items', prize, isKey ? 'otherwise' : 'holds', 'item',
            { tip: isKey ? 'What it holds when the machine isn’t guarding a key. None: a staff, ring, weapon or armor.' : 'Item ids or types. One is picked for each prize.' }),
        // One key can't be in several places.
        isKey && prize.count === undefined ? null : countRow('How many', prize, 'count', { min: 1 }),
        flagRow('Never cursed or plain', prize, 'good', 'Rolls again until the item isn’t cursed, and has an enchantment if it can.'),
    ];
    // Only-one rooms have cases of their own, and an area has nothing to hold a prize.
    if (!area && (!def.take_one || prize.held_by)) {
        rows.push(labelled('Held by', kindSelect(HOLDERS, prize.held_by, value => changeKind(prize, 'held_by', HOLDERS, value),
            { blank: def.on_take ? 'the usual (a pedestal)' : 'the usual (the floor)',
                why: kind => (kind.value === 'floor' && def.on_take ? 'taking it has an effect' : null) })));
        if (prize.held_by === 'creature' || prize.held_by === 'thief') rows.push(pickRows('Creature', prize, 'creature', 'actor'));
        if (prize.held_by === 'cage') {
            const releases = [{ value: 'lever', label: 'a lever elsewhere' }, { value: 'throw_plate', label: 'a plate in a pit, to throw something on' }, { value: 'kill', label: 'killing what guards it' }];
            rows.push(labelled('Opened by', kindSelect(releases, prize.release ?? 'lever',
                (value) => { prize.release = value; })));
        }
    }
    return [head, ...rows];
}

function obstaclesSection(def) {
    const { det, body } = section('In the way');
    const obstacles = obstaclesOf(def);
    const write = (list) => setOrDelete(def, 'obstacle', list.length === 1 && !Array.isArray(def.obstacle) ? list[0] : list);
    const why = (kind) => (kind.needsPrize && !def.prizes?.length ? NEEDS_PRIZE
        : kind.once && obstacles.some(o => o.kind === kind.value) ? 'already here' : null);
    body.appendChild(cardList(obstacles, obstacle => [
        kindSelect(OBSTACLE_KINDS, obstacle.kind, value => {
            changeKind(obstacle, 'kind', OBSTACLE_KINDS, value);
            if (value === 'moat') obstacle.actor ??= 'pit';
            if (value === 'traps') obstacle.vent ??= 'poison_gas_vent';
            followMoat(def);
        }, { why }),
        ...obstacleFields(def, obstacle),
        namesRow('Left out', obstacle, 'provides', 'item', { tip: 'One of these is left elsewhere on the floor. Use it if the obstacle can’t be passed without one.' }),
    ], {
        onAdd: () => write([...obstacles, { kind: 'pits' }]),
        onRemove: (i) => { write(obstacles.filter((_, n) => n !== i)); followMoat(def); },
        addLabel: '+ Add Obstacle',
    }));
    return det;
}

const keptBridges = new WeakMap();   // machine -> [key, position, effect] of the ones taken out

/** `bridge` goes when the moat it crosses does, or gets a way across of its own, and returns with it. */
function followMoat(def) {
    if (hasOpenMoat(def)) {
        for (const [key, i, effect] of keptBridges.get(def) ?? []) (def[key] ??= []).splice(i, 0, effect);
        keptBridges.delete(def);
        return;
    }
    const lost = ['on_take', 'on_step'].flatMap(key => (def[key] ?? [])
        .map((effect, i) => [key, i, effect]).filter(([, , effect]) => effect.do === 'bridge'));
    if (!lost.length) return;
    keptBridges.set(def, lost);
    for (const key of ['on_take', 'on_step']) {
        if (def[key]) setOrDelete(def, key, def[key].filter(effect => effect.do !== 'bridge'));
    }
}

function obstacleFields(def, obstacle) {
    switch (obstacle.kind) {
        case 'moat': {
            const isPit = obstacle.actor === 'pit';
            const fill = kindSelect([{ value: 'pit', label: 'a pit' }, { value: 'liquid', label: 'a liquid' }], isPit ? 'pit' : 'liquid',
                (value) => { obstacle.actor = value === 'pit' ? 'pit' : 'lava'; });
            const ways = [{ value: 'straight', label: isPit ? 'a rope bridge, the shortest way' : 'a causeway, the shortest way' },
                { value: 'winding', label: 'a winding strip of ground' }];
            const current = obstacle.bridged === 'winding' ? 'winding' : obstacle.bridged ? 'straight' : undefined;
            return [
                labelled('Filled with', fill),
                isPit ? null : refRow('Liquid', obstacle, 'actor', 'actor'),
                labelled('Way across', kindSelect(ways, current, (value) => {
                    setOrDelete(obstacle, 'bridged', value === 'straight' ? true : value);
                    if (!value) switchOff(obstacle, 'raised_by'); else if (!current) switchOn(obstacle, {}, 'raised_by');
                    followMoat(def);
                }, { blank: 'none' })),
                obstacle.bridged ? labelled('Raised by', kindSelect(
                    [{ value: 'lever', label: 'a lever outside, near the door' }, { value: 'hidden_lever', label: 'a lever hidden in the wall by the door' }],
                    obstacle.raised_by, value => setOrDelete(obstacle, 'raised_by', value), { blank: 'nothing: it’s there already' })) : null,
            ];
        }
        case 'pits':
            return [sliderRow('Covers', obstacle, 'cover', { min: 5, max: 80, def: 35, suffix: '%', tip: 'How much of the floor is weak. There is always a sound path.' })];
        case 'traps':
            return [namesRow('Vent', obstacle, 'vent', 'actor', { tip: 'What each trap lets out: one of these.' }), countRow('How many', obstacle, 'count', { min: 1 }),
                labelled('Vents', kindSelect([{ value: 'prize', label: 'close to the prize' }], obstacle.near,
                    value => setOrDelete(obstacle, 'near', value),
                    { blank: 'anywhere', why: () => (def.prizes?.length ? null : NEEDS_PRIZE) })),
                labelled('Plates', kindSelect([{ value: 'seen', label: 'in plain sight' }], obstacle.hidden === false ? 'seen' : undefined,
                    value => setOrDelete(obstacle, 'hidden', value ? false : undefined), { blank: 'hidden' }))];
        case 'pools':
            return [refRow('Liquid', obstacle, 'actor', 'actor', undefined, 'deep_water'),
                countRow('How many', obstacle, 'count', { min: 1 }), countRow('Tiles in each', obstacle, 'size', { min: 1, fallback: 5 }),
                pickRows('Creature', obstacle, 'creature', 'actor', { tip: 'One in each pool.' })];
        default:
            return [];
    }
}

function effectsSection(def, key, title, addLabel) {
    const { det, body } = section(title);
    const hasPrize = !!def.prizes?.length;
    const why = (kind) => (kind.needsPrize && !hasPrize ? NEEDS_PRIZE
        : kind.needsOpenDoorway && def.entrance ? 'needs an open doorway'
            : kind.needsOpenDoorway && hasSeal(def) ? 'already happens'
                : kind.needsMoat && !hasOpenMoat(def) ? 'needs a moat with no way across' : null);
    body.appendChild(partList(def, key, effect => [
        kindSelect(EFFECT_KINDS, effect.do, value => changeKind(effect, 'do', EFFECT_KINDS, value), { why }),
        ...effectFields(effect, hasPrize),
        fieldRow('Message', effect, 'message', { placeholder: 'the usual warning' }),
    ], { fresh: () => ({ do: 'release', actor: 'rat', count: [2, 3] }), addLabel,
        // Something has to notice the prize being taken.
        addWhy: key === 'on_take' && !def.take_one && def.prizes[0].held_by === 'floor' ? 'The first prize lies on the floor. Something has to hold it.' : null }));
    return det;
}

function effectFields(effect, hasPrize) {
    const delay = fieldRow('Delay', effect, 'delay', { type: 'number', min: 0, placeholder: 'turns (blank: at once)' });
    switch (effect.do) {
        case 'release':
            return [pickRows('Creature', effect, 'actor', 'actor'), countRow('How many', effect, 'count', { min: 1 }),
                labelled('Come out of', kindSelect([{ value: 'statue', label: 'statues' }, { value: 'grave', label: 'graves' }, { value: 'wall', label: 'the walls' }],
                    effect.from, value => setOrDelete(effect, 'from', value), { blank: 'nowhere' })), delay];
        case 'vent':
            return [refRow('Vent', effect, 'actor', 'actor'), countRow('How many', effect, 'count', { min: 1 }),
                labelled('Near', kindSelect([{ value: 'door', label: 'the door' }, { value: 'prize', label: 'the prize' }],
                    effect.near, value => setOrDelete(effect, 'near', value),
                    { blank: 'anywhere', why: kind => (kind.value === 'prize' && !hasPrize ? NEEDS_PRIZE : null) })), delay];
        case 'flood':
            return [refRow('Liquid', effect, 'actor', 'actor', undefined, 'water')];
        case 'seal':
            return [namesRow('Left inside', effect, 'provides', 'item', { tip: 'One of these is left in the room, as another way out. There is always a hidden lever.' }), delay];
        default:
            return [];
    }
}

function patchesSection(def) {
    const { det, body } = section('Patches', { open: true });
    body.appendChild(el('div', { class: 'hint' }, 'Grown in this order. Where two overlap, the later one is on top.'));
    const patches = def.patches ?? [];
    // Patches and guardians near one that's renamed or removed follow it, or start anywhere.
    const follow = (old, name) => {
        if (patches.some(patch => patchName(patch) === old)) return;
        for (const part of [...patches, ...(def.guardians ?? [])]) if (part.near === old) setOrDelete(part, 'near', name);
        for (const draw of patchLists) draw();
    };
    body.appendChild(cardList(patches, (patch, i) => {
        const earlier = () => [...new Set(patches.slice(0, i).map(patchName).filter(Boolean))].map(name => ({ value: name, label: `in the ${name}` }));
        return [
            thingPicker(patch, follow),
            i === 0 ? el('div', { class: 'hint' }, 'Starts in the middle of the area.')
                : patchListRow(() => labelled('Starts', kindSelect(earlier(), patch.near,
                    value => setOrDelete(patch, 'near', value), { blank: 'anywhere in the area' }))),
            sliderRow('Spreads', patch, 'start', { min: 0, max: 100, def: 0, suffix: '%', tip: 'Chance to spread to each neighboring tile. 0: a single tile.' }),
            fieldRow('Loses', patch, 'drop', { type: 'number', min: 1, max: 100, placeholder: '10', tip: 'How much that chance drops at each step. Lower spreads further.' }),
            countRow('How many', patch, 'count'),
            patch.actor !== undefined ? attributesRow(patch) : null,
        ];
    }, {
        onAdd: () => { (def.patches ??= []).push({ entity: 'moss', start: 70, drop: 15 }); },
        onRemove: (i) => { const [gone] = patches.splice(i, 1); follow(patchName(gone), undefined); dropEarlyNear(patches); },
        addLabel: '+ Add Patch',
    }));
    return det;
}

/** A patch can only start in one that comes before it. */
function dropEarlyNear(patches) {
    patches.forEach((patch, i) => {
        if (patch.near && !patches.slice(0, i).some(p => patchName(p) === patch.near)) delete patch.near;
    });
}

function guardiansSection(def) {
    const { det, body } = section('Guardians');
    const places = () => (isArea(def)
        ? [...new Set((def.patches ?? []).map(patchName).filter(Boolean))].map(name => ({ value: name, label: `the ${name}` }))
        : [{ value: 'prize', label: 'the prize' }]);
    // Only a case that opens when its guards are dead cares which ones count.
    const countsKills = (def.prizes ?? []).some(prize => prize.held_by === 'cage' && prize.release === 'kill');
    body.appendChild(partList(def, 'guardians', row => [
        el('span', { class: 'mini-label' }, 'Creature'),
        pickRows('One of', row, 'actor', 'actor'),
        countRow('How many', row, 'count'),
        patchListRow(() => (places().length || row.near) && labelled('Near', kindSelect(places(), row.near, value => setOrDelete(row, 'near', value), {
            blank: 'anywhere', why: kind => (kind.value === 'prize' && !isArea(def) && !def.prizes?.length ? NEEDS_PRIZE : null),
        }))),
        countsKills || row.bystander ? flagRow('The case opens without killing it', row, 'bystander') : null,
    ], { fresh: () => ({ actor: 'rat' }), addLabel: '+ Add Guardian' }));
    return det;
}

function dressingSection(def) {
    const { det, body } = section('Dressing');
    body.appendChild(partList(def, 'dressing', row => {
        const byCover = row.cover !== undefined;
        const amounts = [{ value: 'count', label: 'a number' }, { value: 'cover', label: 'a share of the floor' }];
        return [
            thingPicker(row),
            labelled('Amount', kindSelect(amounts, byCover ? 'cover' : 'count', (value) => {
                if (value === 'cover') { switchOff(row, 'count'); switchOn(row, { cover: 10 }); }
                else { switchOff(row, 'cover'); switchOn(row, {}, 'count'); }
            })),
            byCover ? sliderRow('Covers', row, 'cover', { min: 1, max: 100, suffix: '%' }) : countRow('How many', row, 'count'),
            def.prizes?.length || row.clear !== undefined
                ? fieldRow('Clear of prizes', row, 'clear', { type: 'number', min: 0, placeholder: 'tiles', tip: 'Keep this many tiles away from every prize.' }) : null,
            row.actor !== undefined ? attributesRow(row) : null,
        ];
    }, { fresh: () => ({ entity: 'moss', cover: 10 }), addLabel: '+ Add Dressing' }));
    return det;
}
