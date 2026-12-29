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

/**
 * A weighted pick: rows of { id, weight, min, max }, min and max being floors. A row
 * with only a name is stored as the name, and a single one of those by itself.
 * opts: tip, addLabel, always (always store a list), onChange (after names change)
 */
function pickRows(label, obj, key, ref, opts = {}) {
    const isList = opts.always || Array.isArray(obj[key]);
    const rows = [].concat(obj[key] ?? []).map(row => (typeof row === 'string' ? { id: row } : { ...row }));
    // One written as { id } stays that way.
    const written = new Set(rows.filter((_, i) => typeof [].concat(obj[key])[i] === 'object'));
    const list = el('div', { class: 'dynamic-list' });
    const write = () => {
        const kept = rows.filter(row => row.id).map(row => (Object.keys(row).length === 1 && !written.has(row) ? row.id : row));
        setOrDelete(obj, key, kept.length === 1 && !isList ? kept[0] : kept);
        commit();
    };
    const number = (row, field, name, title) => {
        const input = el('input', { type: 'number', class: 'width-small', min: field === 'weight' ? 0 : 1,
            value: row[field], placeholder: name, title });
        input.addEventListener('input', () => { setOrDelete(row, field, numberOf(input)); write(); });
        return input;
    };
    const redraw = () => {
        const isAlone = rows.length < 2;
        list.replaceChildren(...rows.map((row, i) => {
            const input = el('input', { type: 'text', value: row.id });
            input.addEventListener('input', () => { row.id = input.value.trim(); write(); });
            input.addEventListener('change', () => opts.onChange?.());
            const line = el('div', { class: 'list-item' }, input,
                // One choice has nothing to be weighed against.
                isAlone && row.weight === undefined ? null : number(row, 'weight', 'weight', 'How likely, against the others. Blank: 1.'),
                number(row, 'min', 'from', 'First floor it can be picked on. Blank: any.'),
                number(row, 'max', 'to', 'Last floor it can be picked on. Blank: any.'),
                removeButton(() => { rows.splice(i, 1); write(); redraw(); opts.onChange?.(); }));
            RefFields.attach(input, ref);
            return line;
        }), el('button', { type: 'button', class: 'add-btn', onclick: () => { rows.push({ id: '' }); redraw(); } }, opts.addLabel ?? '+ Add'));
    };
    redraw();
    return el('div', { class: 'field-row names-row' }, labelEl(label, opts.tip), list);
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
            pickRows('Pick from', block, 'from', 'machine', { always: true, addLabel: '+ Add Machine', onChange: drawCatchUp }));
        if (obj.machines === undefined) {
            const store = () => { setMachineBlocks(obj, blocks); commit(); };
            card.addEventListener('input', store);
            card.addEventListener('click', (e) => { if (e.target.closest('.remove-btn')) store(); });
        }
        return card;
    }
}
