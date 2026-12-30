/* =========================================================================
   machine-widgets.js — widgets for machines, and the section that picks them
   -------------------------------------------------------------------------
   Two groups, both used by the machine editor (scripts/machine-form.js):
   rows for a count, a list of names, or a weighted pick limited to some floors.
   sectionMachines() is the Machines section of the prototype and biome editors,
   which choose a level's machines (docs/MACHINES.md).

   Classic script sharing the page's global scope. Load after ref-fields.js and
   proto-widgets.js. Needs from the page: commit(), render(), the RefFields
   sources 'actor', 'item' and 'machine', and (for sectionMachines)
   state.mergedMachines.

   Nothing here writes to the model until the user changes something, so opening a
   record never alters it.
   ========================================================================= */
"use strict";

/** Set obj[key], or remove it when there's nothing to say. */
function setOrDelete(obj, key, value) {
    if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete obj[key];
    else obj[key] = value;
}

const numberOf = (input) => (input.value === '' ? undefined : Number(input.value));

function removeButton(onRemove, title = 'Remove') {
    return el('button', { type: 'button', class: 'remove-btn', title, onclick: onRemove }, '×');
}

/**
 * A count: one number, or a range to roll in. Stored as a number or [min, max].
 * opts: fallback (what blank means), min, tip, always (always store the pair)
 */
function countRow(label, obj, key, opts = {}) {
    const [from, to] = [].concat(obj[key] ?? []);
    const input = (value, title) => el('input', { type: 'number', class: 'width-small', min: opts.min ?? 0,
        value, title, placeholder: opts.fallback ?? 1 });
    const low = input(from, 'Fewest');
    const high = input(to ?? from, 'Most');
    const write = () => {
        const values = [numberOf(low), numberOf(high)].filter(n => n !== undefined);
        if (values.length === 0) delete obj[key];
        else {
            const pair = [Math.min(...values), Math.max(...values)];
            obj[key] = pair[0] === pair[1] && !opts.always ? pair[0] : pair;
        }
        commit();
    };
    for (const n of [low, high]) n.addEventListener('input', write);
    return el('div', { class: 'field-row' }, labelEl(label, opts.tip), low, el('span', {}, 'to'), high);
}

/**
 * Names from one RefFields source, stored as one name or a list of them.
 * opts: tip, addLabel, always (always store a list)
 */
function namesRow(label, obj, key, ref, opts = {}) {
    const isList = opts.always || Array.isArray(obj[key]);
    const names = [].concat(obj[key] ?? []);
    const list = el('div', { class: 'dynamic-list' });
    const write = () => {
        const kept = names.filter(Boolean);
        setOrDelete(obj, key, kept.length === 1 && !isList ? kept[0] : kept);
        commit();
    };
    const redraw = () => {
        list.replaceChildren(...names.map((name, i) => {
            const input = el('input', { type: 'text', value: name });
            input.addEventListener('input', () => { names[i] = input.value.trim(); write(); });
            const row = el('div', { class: 'list-item' }, input, removeButton(() => { names.splice(i, 1); write(); redraw(); }));
            RefFields.attach(input, ref);
            return row;
        }), el('button', { type: 'button', class: 'add-btn', onclick: () => { names.push(''); redraw(); } }, opts.addLabel ?? '+ Add'));
    };
    redraw();
    return el('div', { class: 'field-row names-row' }, labelEl(label, opts.tip), list);
}

const ANY = 'any';

/** "floors 3–8", or whatever its limits come to. */
function floorsText({ min, max }) {
    if (min === undefined && max === undefined) return 'any floor';
    if (max === undefined) return `floor ${min} on`;
    return min === undefined ? `to floor ${max}` : min === max ? `floor ${min}` : `floors ${min}–${max}`;
}

/**
 * A weighted pick: rows of { id, weight, min, max }, min and max being floors. Only
 * what's been picked is listed, and more are added by name at the bottom. A row with
 * only a name is stored as the name, and a single one of those by itself.
 * opts: tip, addText (prompt in the add box), always (always store a list), onChange
 * (after a row comes or goes), any ({ label, only, addText }: offer "any", which rows
 * then only change the odds of)
 */
function pickRows(label, obj, key, ref, opts = {}) {
    const isList = opts.always || Array.isArray(obj[key]);
    const stored = [].concat(obj[key] ?? []);
    let isAny = !!opts.any && stored.includes(ANY);
    const rows = stored.filter(row => !isAny || row !== ANY).map(row => (typeof row === 'string' ? { id: row } : { ...row }));
    // One written as { id } stays that way.
    const written = new Set(rows.filter(row => stored.some(from => typeof from === 'object' && from.id === row.id)));
    const openFloors = new Set();
    const list = el('div', { class: 'pick-list' });

    const write = () => {
        const kept = rows.map(row => (Object.keys(row).length === 1 && !written.has(row) ? row.id : row));
        if (isAny) obj[key] = kept.length || Array.isArray(obj[key]) ? [ANY, ...kept] : ANY;
        else setOrDelete(obj, key, kept.length === 1 && !isList ? kept[0] : kept);
        commit();
    };
    const number = (row, field, placeholder, title, after = () => {}) => {
        const input = el('input', { type: 'number', min: field === 'weight' ? 0 : 1, value: row[field], placeholder, title });
        input.addEventListener('input', () => { setOrDelete(row, field, numberOf(input)); write(); after(); });
        return input;
    };

    let shares = [];
    const drawShares = () => {
        const total = rows.reduce((sum, row) => sum + (row.weight ?? 1), 0);
        rows.forEach((row, i) => {
            const share = total ? Math.round((row.weight ?? 1) / total * 100) : 0;
            shares[i].textContent = isAny ? (row.weight === 0 ? 'never' : '') : `${share}%`;
        });
    };
    const floorsPart = (row) => {
        if (!openFloors.has(row)) {
            return el('button', { type: 'button', class: 'pick-floors', title: 'Limit it to some floors',
                onclick: () => { openFloors.add(row); redraw(); } }, floorsText(row));
        }
        return el('span', { class: 'pick-limits' }, 'floors',
            number(row, 'min', 'first', 'First floor it can be picked on. Blank: any.'), 'to',
            number(row, 'max', 'last', 'Last floor it can be picked on. Blank: any.'));
    };
    const redraw = () => {
        shares = rows.map(() => el('span', { class: 'pick-share', title: 'Its share of the odds, on floors where everything here can be picked' }));
        // One choice has nothing to be weighed against.
        const isWeighed = (row) => isAny || rows.length > 1 || row.weight !== undefined;
        list.replaceChildren(...rows.map((row, i) => {
            const isKnown = RefFields.knows(ref, row.id);
            return el('div', { class: 'pick-row' },
                el('span', { class: `pick-name${isKnown ? '' : ' warning'}`, title: isKnown ? row.id : 'Nothing has this name' }, isKnown ? row.id : `${row.id} (unknown)`),
                isWeighed(row) ? el('label', { class: 'pick-weight' }, 'weight',
                    number(row, 'weight', '1', isAny ? 'How likely, against the others at 1. 0: never.' : 'How likely, against the others. Blank: 1.', drawShares)) : null,
                isWeighed(row) ? shares[i] : null,
                floorsPart(row),
                removeButton(() => { rows.splice(i, 1); write(); redraw(); opts.onChange?.(); }));
        }));
        list.hidden = rows.length === 0;
        drawShares();
    };

    const input = el('input', { type: 'text' });
    const add = () => {
        const id = input.value.trim();
        if (!id) return;
        input.value = '';
        RefFields.update();   // or its warning about what was typed stays
        // Picking one that's here already changes nothing.
        if (rows.some(row => row.id === id)) return;
        rows.push({ id });
        write();
        redraw();
        opts.onChange?.();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    // Clicking a suggestion fires `input` with no typing behind it.
    input.addEventListener('input', (e) => {
        if ((!e.inputType || e.inputType === 'insertReplacementText') && RefFields.knows(ref, input.value.trim())) add();
    });
    const adder = el('div', { class: 'pick-add' }, input,
        el('button', { type: 'button', class: 'add-btn', onclick: add }, '+ Add'));
    RefFields.attach(input, ref);
    const prompt = () => { input.placeholder = (isAny ? opts.any.addText : opts.addText) ?? 'add one by name…'; };

    let mode = null;
    if (opts.any) {
        mode = el('select', {}, el('option', { value: 'any' }, opts.any.label), el('option', { value: 'only' }, opts.any.only));
        mode.value = isAny ? 'any' : 'only';
        mode.addEventListener('change', () => { isAny = mode.value === 'any'; write(); prompt(); redraw(); });
    }
    prompt();
    redraw();
    return el('div', { class: 'field-row names-row' }, el('div', { class: 'pick-head' }, labelEl(label, opts.tip), mode), list, adder);
}

/* ---- The Machines section of a prototype, biome or floor ---- */

/** What obj sets: undefined to inherit, false for none, or a list of blocks. */
function machineBlocksOf(obj) {
    if (obj.machines === undefined || obj.machines === null) {
        const chance = obj.mechanics?.treasure_room;   // the old setting (core/old-settings.js)
        return chance == null ? undefined : [{ chance, from: [{ id: 'locked_vault' }] }];
    }
    return obj.machines === false ? false : [].concat(obj.machines);
}

/** Store the blocks, moving an old `treasure_room` over. */
function setMachineBlocks(obj, blocks) {
    if (blocks === undefined) delete obj.machines;
    else obj.machines = Array.isArray(blocks) && blocks.length === 1 ? blocks[0] : blocks;
    if (obj.mechanics) delete obj.mechanics.treasure_room;
}

const chosenBlocks = new WeakMap();   // a level's own blocks, while it's set to inherit or none

/** @param {boolean} inherits - A biome or floor, which can leave machines to what's above it */
function sectionMachines(obj, inherits) {
    const { det, body } = section('Machines');
    const blocks = machineBlocksOf(obj);
    const isOwn = Array.isArray(blocks);
    const choices = [
        ...(inherits ? [['inherit', '— inherit —']] : []),
        ['none', 'none'],
        ['own', inherits ? 'its own' : 'pick from these'],
    ];
    const select = el('select', {}, ...choices.map(([value, text]) => el('option', { value }, text)));
    select.value = isOwn ? 'own' : blocks === false || !inherits ? 'none' : 'inherit';
    select.addEventListener('change', () => {
        if (isOwn) chosenBlocks.set(obj, blocks);
        setMachineBlocks(obj, select.value === 'own'
            ? chosenBlocks.get(obj) ?? [{ chance: 50, from: ['locked_vault'] }]
            : select.value === 'none' && inherits ? false : undefined);
        commit(); render();
    });
    body.append(
        el('div', { class: 'field-row' }, labelEl('Machines', 'Treasure rooms, puzzles, swamps and camps, from the machine editor.'), select));
    if (!isOwn) return { det };

    blocks.forEach((block, i) => body.appendChild(machineBlock(block, i)));
    body.appendChild(el('button', { type: 'button', class: 'add-btn', title: 'Rolled separately, for something with odds of its own',
        onclick: () => { save([...blocks, { chance: 30, from: [] }]); render(); } }, '+ Add another roll'));
    return { det };

    function save(list) {
        setMachineBlocks(obj, list.length ? list : inherits ? false : undefined);
        commit();
    }

    function machineBlock(block, i) {
        // The old setting's block isn't in the model until something changes.
        const own = {
            get chance() { return block.chance; },
            set chance(value) { block.chance = value; setMachineBlocks(obj, blocks); },
        };
        const card = el('div', { class: 'pattern-box' });
        if (blocks.length > 1) {
            card.appendChild(el('div', { class: 'depth-row-head' }, el('span', { class: 'mini-label' }, `Roll ${i + 1}`),
                removeButton(() => { save(blocks.filter(b => b !== block)); render(); }, 'Remove this roll')));
        }
        card.append(
            sliderRow('Chance', own, 'chance', { min: 0, max: 100, suffix: '%', def: 100, tip: 'Chance per floor.' }),
            countRow('How many', block, 'count', { min: 1, tip: 'Machines built when the roll succeeds. Blank: 1.' }));
        // Only a room with a prize ends the wait, so without one the setting would do nothing.
        const catchUp = el('div', {});
        const drawCatchUp = () => {
            const givesTreasure = [].concat(block.from ?? []).some(row => {
                const machine = state.mergedMachines[row.id ?? row];
                return machine?.prizes?.length && !machine.area;
            });
            catchUp.replaceChildren(...(givesTreasure || block.at_least_every != null
                ? [fieldRow('At least every', block, 'at_least_every', { type: 'number', min: 1, placeholder: 'floors (blank: leave it to luck)',
                    tip: 'Build one of these rooms if this many floors would otherwise pass without a treasure room.' })] : []));
        };
        drawCatchUp();
        card.append(catchUp,
            pickRows('Pick from', block, 'from', 'machine', { always: true, addText: 'add a machine…', onChange: drawCatchUp }));
        if (obj.machines === undefined) {
            const store = () => { setMachineBlocks(obj, blocks); commit(); };
            card.addEventListener('input', store);
            card.addEventListener('click', (e) => { if (e.target.closest('.remove-btn')) store(); });
        }
        return card;
    }
}
