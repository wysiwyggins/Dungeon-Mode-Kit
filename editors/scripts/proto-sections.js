/* =========================================================================
   proto-sections.js — render loop + all section builders
   -------------------------------------------------------------------------
   Extracted from prototype-editor.html. These files are plain <script> src
   includes (no bundler) and share one global scope; load order matters:
   proto-state -> proto-widgets -> biome-sections -> proto-sections ->
   proto-render. The final file calls init(). Do not wrap in IIFEs — cross-file
   references rely on the shared top-level scope.
   ========================================================================= */
"use strict";

/* =========================================================================
   Render
   ========================================================================= */
function render() {
    // Preserve which <details> sections the user had open. renderForm() rebuilds
    // every section from scratch, so without this any toggle that calls render()
    // (e.g. the carved-regions checkbox) would collapse the section the user was
    // working in — only sections flagged open:true survived. Key off the section
    // title text (the .sec-title span set in section()).
    const openTitles = new Set(
        Array.from(document.querySelectorAll('#form-sections details.section[open]'))
            .map(d => d.querySelector('.sec-title')?.textContent)
            .filter(Boolean)
    );
    renderFloorTabs();
    renderForm();
    // Templated data-ref inputs, then refill the lists (a prototype switch changes the actors).
    RefFields.attachAll(document.getElementById('form-sections'));
    RefFields.refresh();
    if (openTitles.size) {
        for (const d of document.querySelectorAll('#form-sections details.section')) {
            const title = d.querySelector('.sec-title')?.textContent;
            if (title && openTitles.has(title)) d.setAttribute('open', '');
        }
    }
    updateJSONOutput();
}

function renderFloorTabs() {
    const bar = document.getElementById('floor-tabs');
    bar.innerHTML = '';
    // The hint sits on its own line above the tabs, so the strip holds only
    // tabs and buttons and the active tab can join the form below.
    const hint = document.getElementById('floor-hint');
    hint.textContent = '';
    if (!state.proto) return;
    // Guided mode (proto-guided.js) works on the prototype as a whole; per-floor
    // maps are uploaded from its Maps section, so there are no floor tabs.
    if (isGuided()) { state.activeFloor = 'proto'; return; }

    const protoTab = el('button', { class: 'floor-tab tab proto-tab' + (state.activeFloor === 'proto' ? ' active' : '') }, 'Defaults');
    protoTab.addEventListener('click', () => { state.activeFloor = 'proto'; render(); });
    bar.appendChild(protoTab);

    // Only multi-level prototypes have floor tabs. Floors are 1-based; a tab is
    // marked "authored" when a levels override exists for it (biome prototypes
    // otherwise get their content from the biome, so most floors have no override).
    if (!isMultiLevel()) {
        hint.textContent = 'Single-level prototype. Turn on “Multi-level” to add floors.';
        return;
    }

    const n = totalFloors();

    // Legacy dense-array prototypes (e.g. the hand-authored dungeon) keep a tab
    // per floor. Biome-driven prototypes deliberately DON'T enumerate floors —
    // that's the whole point of biomes — so they show a tab only for floors that
    // actually have a hand-authored override, plus a picker to add one.
    const denseArray = Array.isArray(state.proto.levels);

    if (denseArray) {
        for (let f = 1; f <= n; f++) {
            const authored = hasFloorOverride(f);
            const t = el('button', { class: 'floor-tab tab' + (state.activeFloor === f ? ' active' : '') + (authored ? ' authored' : '') },
                'Floor ' + f + (authored ? ' ✎' : ''));
            t.addEventListener('click', () => { state.activeFloor = f; render(); });
            bar.appendChild(t);
        }
        const add = el('button', { class: 'add-btn' }, '+ floor');
        add.addEventListener('click', () => {
            state.proto.levels.push({ win_conditions: [] });
            state.activeFloor = state.proto.levels.length;
            commit(); render();
        });
        bar.appendChild(add);
    } else {
        // Biome-driven: only authored floors get a tab.
        const authoredFloors = [];
        for (let f = 1; f <= n; f++) if (hasFloorOverride(f)) authoredFloors.push(f);
        for (const f of authoredFloors) {
            const t = el('button', { class: 'floor-tab tab authored' + (state.activeFloor === f ? ' active' : '') }, 'Floor ' + f + ' ✎');
            t.addEventListener('click', () => { state.activeFloor = f; render(); });
            bar.appendChild(t);
        }
        // "add floor override" picker: choose an as-yet-unauthored floor to hand-author.
        const addSel = el('select', { class: 'floor-tab' });
        addSel.appendChild(el('option', { value: '' }, '+ override floor…'));
        for (let f = 1; f <= n; f++) if (!hasFloorOverride(f)) addSel.appendChild(el('option', { value: f }, 'Floor ' + f));
        addSel.addEventListener('change', () => {
            if (!addSel.value) return;
            const f = Number(addSel.value);
            floorOverride(f, true);   // creates the sparse entry
            state.activeFloor = f;
            commit(); render();
        });
        bar.appendChild(addSel);
    }

    if (isFloor()) {
        const del = el('button', { class: 'remove-btn' }, 'clear floor ' + state.activeFloor + ' override');
        del.addEventListener('click', () => { clearFloorOverride(state.activeFloor); state.activeFloor = 'proto'; commit(); render(); });
        bar.appendChild(del);
    }
    hint.textContent = isFloor() ? 'This floor’s content comes from its biome unless you override it here.'
        : (denseArray
            ? n + ' floor(s). Click a floor to hand-author it.'
            : n + ' floor(s), biome-driven. Only hand-authored floors show a tab; use “+ override floor” to add one.');
}

// Does floor `f` (1-based) have an explicit override entry?
function hasFloorOverride(f) {
    const l = state.proto.levels;
    if (Array.isArray(l)) return l[f - 1] != null && Object.keys(l[f - 1]).length > 0;
    return !!(l && (l[String(f)] || l[f]));
}

// Remove floor `f`'s override entry (array: null the slot; object: delete key).
function clearFloorOverride(f) {
    const l = state.proto.levels;
    if (!l) return;
    if (Array.isArray(l)) {
        l.splice(f - 1, 1);
        if (!l.length) delete state.proto.levels;
    } else {
        delete l[String(f)]; delete l[f];
        if (!Object.keys(l).length) delete state.proto.levels;
    }
}

function renderForm() {
    const root = document.getElementById('form-sections');
    root.innerHTML = '';
    // One column of question cards in guided mode (see _pages.scss).
    root.classList.toggle('guided', isGuided());
    if (!state.proto) return;
    if (isGuided()) { renderGuidedForm(root); return; }
    const onProto = !isFloor();

    if (onProto) {
        // A cutscene toggle sits above everything: making a prototype a cutscene
        // supersedes all level config, so it lives at the top of the form.
        root.appendChild(cutsceneToggle());
        // When this prototype IS a cutscene, everything else is invalid — show
        // only Identity + the cutscene config and stop.
        if (state.proto.cutscene) {
            root.appendChild(sectionIdentity().det);
            root.appendChild(sectionCutscene().det);
            return;
        }
        root.appendChild(multiLevelToggle());
        root.appendChild(sectionIdentity().det);
        root.appendChild(sectionMechanics(state.proto, 'mechanics', { open: true }).det);
        root.appendChild(sectionWinState().det);
        root.appendChild(sectionLosing().det);
        root.appendChild(sectionMaps().det);
        // Prototype-level map/items/spawns are the defaults every floor inherits —
        // always shown. The floor plan is the depth-ramping layer: it assigns library
        // biomes (data/biomes.json + this prototype's biomes.json) to floor ranges, so
        // it only appears for multi-level prototypes. Biomes themselves are authored in
        // the biome editor, not here.
        root.appendChild(sectionMapGenerator(state.proto, { placedFeatures: trapsSwitchesBody }).det);
        root.appendChild(sectionDefaultFloor(state.proto).det);
        root.appendChild(sectionVoidTile(state.proto).det);
        root.appendChild(sectionItemCatalog().det);
        root.appendChild(sectionSpawns(state.proto, { open: true }).det);
        if (isMultiLevel()) {
            root.appendChild(sectionBiomePlan().det);
        }
        root.appendChild(sectionVariables().det);
        root.appendChild(sectionAdvanced().det);
    } else {
        const floor = currentTarget();
        root.appendChild(sectionFloorMap(state.activeFloor).det);
        root.appendChild(sectionFloorWinConditions(floor).det);
        root.appendChild(sectionMechanics(floor, 'mechanics', { inheritKey: 'mechanics', open: true }).det);
        root.appendChild(sectionMapGenerator(floor, { inheritKey: 'map_generator', placedFeatures: trapsSwitchesBody }).det);
        root.appendChild(sectionDefaultFloor(floor, { inheritKey: 'default_floor' }).det);
        root.appendChild(sectionItemBudget(floor, { inheritKey: 'item_budget' }).det);
        root.appendChild(sectionSpawns(floor, { open: true }).det);
        root.appendChild(sectionFloorVariables(state.activeFloor).det);
    }
}

/* ---- Sections (prototype-level) ---- */
// Identity is templated (see #tpl-section-identity). Structure lives in markup;
// JS only renders it, binds the inputs to state.proto, and returns the section.
function sectionIdentity() {
    const { det, body } = section('Identity', { open: true });
    body.innerHTML = EditorTemplate.compileById('tpl-section-identity')({
        soundIds: state.soundIds,
    });
    EditorTemplate.bindSection(body, {
        resolveScope: () => state.proto,
        onCommit: commit,
    });
    return { det };
}


function sectionWinState() {
    const p = state.proto;
    // Engine defaults (engine/prototype.js applyPrototypeDefaults): an absent
    // goal_item means the amulet, and an absent win_state means "holding the goal
    // item", or "reach the exit" with no goal item. null opts out of either, so
    // "off" here writes null rather than deleting.
    const goal = 'goal_item' in p ? p.goal_item : 'amulet';
    const winIsDefault = !('win_state' in p);
    const hasWin = Array.isArray(p.win_conditions) || p.win_state != null || winIsDefault || goal != null;
    const { det, body, active } = section('Win state / conditions', {
        optional: {
            isOn: hasWin,
            enable: () => {
                if (!Array.isArray(p.win_conditions)) p.win_conditions = [];
                if (p.goal_item === null) delete p.goal_item;
                if (p.win_state === null) delete p.win_state;
            },
            disable: () => { delete p.win_conditions; p.win_state = null; p.goal_item = null; },
        },
    });
    if (!active) return { det };
    // top-level win_conditions (used by flat, non-leveled prototypes)
    body.appendChild(subTitle('win_conditions (prototype-level / flat prototypes)',
        'Conditions that clear a single-level (flat) prototype. For multi-floor prototypes, set these per floor instead.'));
    body.appendChild(el('div', { class: 'hint-inline' }, 'For multi-floor prototypes set win_conditions per floor tab instead.'));
    body.appendChild(winConditionsEditor(p, 'win_conditions'));

    body.appendChild(subTitle('goal_item', 'An item placed once on the final floor (unless the floor already has one). Defaults to the Amulet of Yendor.'));
    body.appendChild(toggleLine('no goal item', goal === null, (on) => {
        if (on) p.goal_item = null; else delete p.goal_item;
        commit(); render();
    }, 'Turn off the default goal item. With no goal item and no win_state, the run is won by reaching the exit.'));
    if (goal !== null) {
        body.appendChild(fieldRow('goal_item', p, 'goal_item', { ref: 'item', placeholder: 'amulet (default)',
            tip: 'Item id to place on the final floor. Leave blank for the Amulet of Yendor.' }));
    }

    body.appendChild(subTitle('win_state (escape-style victory)', 'Optional overall victory condition for the whole prototype, separate from per-floor win_conditions.'));
    const enable = toggleLine('enable win_state', p.win_state != null || winIsDefault, (on) => {
        if (on) p.win_state = goal ? { conditions: [`holding:${goal}`], message: '' } : { via: 'exit' };
        else p.win_state = null;
        commit(); render();
    }, 'When enabled, the run is won once these conditions are met (optionally only at a specific exit floor).');
    body.appendChild(enable);
    if (winIsDefault) {
        // Mirrors applyPrototypeDefaults: escape-style once there's more than one floor.
        const totalFloors = p.floors ?? (Array.isArray(p.levels) ? p.levels.length : 1);
        const escape = totalFloors > 1;
        body.appendChild(el('div', { class: 'hint-inline' }, !goal
            ? (escape ? 'Default: the run is won by taking the stairway down from the last floor.'
                : 'Default: the run is won by leaving through the exit.')
            : escape
                ? `Default: carry ${goal} back up and out through floor 1's exit.`
                : `Default: the run is won by picking up ${goal}.`));
        body.appendChild(el('button', { type: 'button', onclick: () => {
            if (!goal) p.win_state = { via: 'exit', message: '' };
            else {
                p.win_state = { conditions: [`holding:${goal}`], message: '' };
                if (escape) p.win_state.via = 'escape';
            }
            commit(); render();
        } }, 'Customize'));
    }
    if (p.win_state) {
        const ws = p.win_state;
        body.appendChild(fieldGrid(
            selectRow('via', ws, 'via', [
                { value: 'escape', label: 'escape (carry it out)' },
                { value: 'exit', label: 'exit (go down and out)' },
            ], { blankLabel: '— conditions met —', rerender: true,
                tip: 'Blank = win as soon as the conditions are met. “escape” = win by bumping the up-stairway exit on exit_floor with the conditions met. “exit” = win by taking the last floor’s down-stairway; conditions, if any, must hold first.' }),
            (ws.via === 'escape' ? fieldRow('exit_floor', ws, 'exit_floor', { type: 'number', min: 1, tip: 'Floor number whose exit triggers the escape victory. Floors are 1-based.' }) : null),
            (ws.via === 'exit' ? fieldRow('locked_message', ws, 'locked_message', { placeholder: 'You can’t leave yet.', tip: 'Shown when the player takes the exit before the conditions are met.' }) : null),
        ));
        if (ws.via === 'exit' && p.next_level) {
            body.appendChild(el('div', { class: 'hint-inline warning' },
                'This prototype continues into next_level, so its last floor leads there and the exit never wins.'));
        }
        body.appendChild(fieldRow('message', ws, 'message', { tip: 'Victory text shown to the player when the win_state is satisfied.' }));
        body.appendChild(subTitle('conditions', 'All of these must be true to win. e.g. holding:amulet, killed:minotaur, collected:pellet, or a stat comparison.'));
        body.appendChild(winConditionsEditor(ws, 'conditions'));
    }
    return { det };
}

/* Ways to lose besides dying, and what the run is scored by. */
function sectionLosing() {
    const p = state.proto;
    const { det, body } = section('Losing and score');
    body.appendChild(toggleLine('ways to lose besides dying', Array.isArray(p.loss_conditions), (on) => {
        if (on) switchOn(p, { loss_conditions: [] }, 'loss_message'); else switchOff(p, 'loss_conditions', 'loss_message');
        commit(); render();
    }, 'The run ends as soon as any of these is true. Checked whenever something dies.'));
    if (Array.isArray(p.loss_conditions)) {
        body.appendChild(winConditionsEditor(p, 'loss_conditions'));
        body.appendChild(fieldRow('message', p, 'loss_message', { tip: 'Said when one of the conditions ends the run.' }));
    }
    const scoreRow = fieldRow('score is counted in', p, 'score_label', { placeholder: 'e.g. prayers',
        tip: 'What the player’s score attribute counts. The game shows the total when the run ends, with the best so far. Blank: no score.' });
    body.appendChild(scoreRow);

    // Headstones need a score, so they're offered only while there is one.
    const headstones = el('div', {});
    const drawHeadstones = () => {
        headstones.replaceChildren();
        if (!p.score_label) return;
        headstones.appendChild(toggleLine('a new best score can leave a headstone', p.headstones, (on) => {
            if (on) switchOn(p, { headstones: { max: 10 } }); else switchOff(p, 'headstones');
            commit(); drawHeadstones();
        }, 'A player who dies with a new best can inscribe a name and epitaph. The headstone stands where they died in later runs in the same browser.'));
        if (p.headstones) {
            headstones.appendChild(fieldRow('most kept', p.headstones, 'max', { type: 'number', min: 1, step: 1, placeholder: '10',
                tip: 'Past this many, the lowest score’s headstone goes.' }));
        }
    };
    scoreRow.querySelector('input').addEventListener('input', () => {
        if (!p.score_label && p.headstones) { switchOff(p, 'headstones'); commit(); }
        drawHeadstones();
    });
    drawHeadstones();
    body.appendChild(headstones);
    return { det };
}

/**
 * default_floor — the tile (and optional tint) every generator paints as floor.
 *
 * Generated maps only: a hand-authored .tmj names a tile for every cell, so there
 * is no default left to fill in. Both fields are optional; omitting the block
 * keeps the engine's built-in floor tile.
 */
function sectionDefaultFloor(obj, opts = {}) {
    const { det, body, active } = section('Default floor', {
        ...opts,
        defaultValue: {},
        optional: opts.inheritKey ? undefined : {
            isOn: obj.default_floor != null,
            enable: () => { obj.default_floor = {}; },
            disable: () => { delete obj.default_floor; },
            hint: 'Using the engine default floor tile. Enable to choose a tile or tint for generated maps.',
        },
    });

    // At floor level the "override on this floor" toggle already gates the body,
    // the same split sectionMapGenerator uses.
    const show = opts.inheritKey
        ? (isFloor() && Object.prototype.hasOwnProperty.call(obj, 'default_floor'))
        : active;
    if (!show) return { det };

    if (!obj.default_floor) obj.default_floor = {};
    const df = obj.default_floor;

    body.appendChild(el('div', { class: 'hint-inline' },
        'Applies to procedurally generated maps. A hand-authored .tmj supplies its own floor tiles.'));
    body.appendChild(tileRow('tile', df, 'tile',
        'Tile painted as open floor. Leave unset for the engine default.',
        'default floor tile'));
    body.appendChild(colorRow('tint', df, 'tint',
        'Color multiplied over floor tiles. Leave clear for untinted.'));
    return { det };
}

/**
 * void_tile — the flat void the engine paints under abysses, holes and collapsed
 * floor. Unset keeps the engine default (OPAQUE_FULL_BLOCK).
 */
function sectionVoidTile(obj) {
    const { det, body } = section('Void tile');
    body.appendChild(tileRow('tile', obj, 'void_tile',
        'Tile painted as void under abysses, holes and collapsed floor. Leave unset for OPAQUE_FULL_BLOCK.',
        'void tile'));
    return { det };
}

function sectionFloorWinConditions(floor) {
    const { det, body } = section('Win conditions (this floor)', { open: true });
    body.appendChild(el('div', { class: 'hint-inline' }, 'Floor cleared / exit unlocked when all conditions are met.'));
    body.appendChild(winConditionsEditor(floor, 'win_conditions'));
    return { det };
}


function sectionItemCatalog() {
    const p = state.proto;
    const hasCatalog = !!p.item_catalog;
    // The section toggle is the enable for the catalog; disabling drops the
    // catalog and its budget (a budget with no catalog has nothing to draw from).
    const { det, body, active } = section('Item catalog & budget', {
        optional: {
            isOn: hasCatalog,
            enable: () => { p.item_catalog = { potion: { weight: 50 } }; },
            disable: () => { delete p.item_catalog; delete p.item_budget; },
        },
    });
    if (!active) return { det };
    body.appendChild(el('div', { class: 'hint-inline' }, 'Weights bias treasure spawning across categories; optional count limits how many distinct types appear this run. The budget below controls how many items are drawn from this catalog each floor.'));
    body.appendChild(randomizeButton('catalog', 'categories and budget',
        () => nonEmpty(p.item_catalog) && { catalog: p.item_catalog, budget: p.item_budget },
        () => { p.item_catalog = Randomize.catalog(CATEGORY_KEYS); p.item_budget = Randomize.budget(); }));
    body.appendChild(catalogEditor(p.item_catalog));
    body.appendChild(subTitle('item_budget', 'How many catalog items spawn each floor.'));
    itemBudgetBody(p, body);
    return { det };
}

function catalogEditor(cat) {
    const wrap = el('div', {});
    function redraw() {
        wrap.innerHTML = '';
        const total = Object.values(cat).reduce((a, c) => a + (Number(c.weight) || 0), 0) || 1;
        for (const name of Object.keys(cat)) {
            const c = cat[name];
            const pct = Math.round(((c.weight || 0) / total) * 100);
            const bar = el('div', { class: 'weight-bar-fill', style: `width:${pct}%` });
            const barWrap = el('div', { class: 'weight-bar' }, bar, el('span', { class: 'weight-bar-percent' }, pct + '%'));
            const wInput = el('input', { type: 'number', min: 0, value: c.weight ?? 0, style: 'width:56px;',
                title: 'Relative spawn weight for this category (share of the budget bar shown).' });
            wInput.addEventListener('input', () => { c.weight = Number(wInput.value); commit(); redraw(); });
            const cntInput = el('input', { type: 'number', min: 0, placeholder: 'count', value: c.count ?? '', style: 'width:56px;',
                title: 'Optional: how many distinct item types from this category appear this run. Blank = use all.' });
            cntInput.addEventListener('input', () => { if (cntInput.value === '') delete c.count; else c.count = Number(cntInput.value); commit(); });
            const rm = el('button', { class: 'remove-btn' }, '×');
            rm.addEventListener('click', () => { delete cat[name]; commit(); redraw(); });
            wrap.appendChild(el('div', { class: 'weight-row' },
                el('span', { class: 'weight-label' }, name), barWrap,
                el('span', { class: 'mini-label', title: 'weight' }, 'w'), wInput,
                el('span', { class: 'mini-label', title: 'count' }, 'cnt'), cntInput, rm));
        }
        const addSel = el('select', { class: 'weight-label-select' });
        addSel.appendChild(el('option', { value: '' }, '+ category…'));
        for (const k of CATEGORY_KEYS) if (!cat[k]) addSel.appendChild(el('option', { value: k }, k));
        addSel.addEventListener('change', () => { if (!addSel.value) return; cat[addSel.value] = { weight: 10 }; commit(); redraw(); });
        wrap.appendChild(el('div', { class: 'weight-row' }, addSel));
    }
    redraw();
    return wrap;
}

// The item_budget controls: a mode select (unset / enabled-object / disabled-
// false) plus base/max_extra/extra_chance fields when enabled. Appended into an
// existing `body` so it can live inside the merged catalog section (proto) or a
// standalone floor-override section. `item_budget` can be `false` to disable on
// a specific floor even if the prototype enables it.
function itemBudgetBody(obj, body) {
    const enableWrap = el('div', { class: 'field-row' });
    const sel = el('select', {});
    [['unset','— not set —'],['object','enabled (configure)'],['false','disabled (false)']].forEach(([v,l]) => sel.appendChild(el('option', { value: v }, l)));
    let mode = 'unset';
    if (obj.item_budget === false) mode = 'false';
    else if (obj.item_budget && typeof obj.item_budget === 'object') mode = 'object';
    sel.value = mode;
    const budgetTip = 'Procedural treasure spawning that draws from item_catalog. Each floor spawns `base` items, then up to `max_extra` more, each at `extra_chance`. Set to false to disable on a floor.';
    sel.setAttribute('title', budgetTip);
    sel.addEventListener('change', () => {
        if (sel.value === 'false') obj.item_budget = false;
        else if (sel.value === 'object') obj.item_budget = { base: 2, extra_chance: 40, max_extra: 3 };
        else delete obj.item_budget;
        commit(); render();
    });
    enableWrap.append(labelEl('mode', budgetTip), sel);
    body.appendChild(enableWrap);
    if (obj.item_budget && typeof obj.item_budget === 'object') {
        const b = obj.item_budget;
        body.appendChild(fieldGrid(
            fieldRow('base', b, 'base', { type: 'number', min: 0, tip: 'Guaranteed number of budget items spawned each floor.' }),
            fieldRow('max_extra', b, 'max_extra', { type: 'number', min: 0, tip: 'Maximum additional items beyond base.' }),
        ));
        body.appendChild(sliderRow('extra_chance %', b, 'extra_chance', { min: 0, max: 100, suffix: '%', def: 0,
            tip: 'Chance to roll each additional item (up to max_extra). Higher = more loot.' }));
    }
}

// Floor-level item_budget override. item_catalog is proto-level only, so a floor
// only tweaks how many items it draws (or disables budget with `false`).
function sectionItemBudget(obj, opts = {}) {
    const { det, body } = section('Item budget', { ...opts, defaultValue: { base: 2, extra_chance: 40, max_extra: 3 } });
    if (opts.inheritKey && isFloor() && !Object.prototype.hasOwnProperty.call(obj, 'item_budget')) return { det };
    itemBudgetBody(obj, body);
    return { det };
}

function sectionSpawns(obj, opts = {}) {
    const hasSpawns = obj.random_actors != null || obj.random_items != null;
    // Section toggle governs both spawn tables; disabling drops both. The inner
    // per-table toggles remain as finer controls once the section is on.
    const { det, body, active } = section('Spawns (random_actors / random_items)', {
        ...opts,
        optional: {
            isOn: hasSpawns,
            enable: () => { if (!obj.random_actors) obj.random_actors = {}; },
            disable: () => { delete obj.random_actors; delete obj.random_items; },
        },
    });
    if (!active) return { det };
    // Enable via a toggle (same pattern as traps/switch_puzzles), not a "+ enable" button.
    body.appendChild(toggleLine('random_actors', !!obj.random_actors, (on) => {
        if (on) obj.random_actors = {}; else delete obj.random_actors;
        commit(); render();
    }, 'Creatures placed on this floor. Each entry has a spawn chance and a count range; “≈ N / floor” shows the expected number placed.'));
    if (obj.random_actors) body.appendChild(spawnEditor(obj, 'random_actors', 'actor'));

    body.appendChild(el('div', { style: 'height:8px;' }));
    body.appendChild(toggleLine('random_items', !!obj.random_items, (on) => {
        if (on) obj.random_items = {}; else delete obj.random_items;
        commit(); render();
    }, 'Items dropped on this floor. Category ids (potion, scroll, …) marked “ⓘ pool” resolve to a random concrete type at spawn time.'));
    if (obj.random_items) body.appendChild(spawnEditor(obj, 'random_items', 'item'));
    return { det };
}

// Traps / fungus / switch-puzzle controls, appended into a given `body`. These
// are placed-on-the-floor generation features, so they live inside the Map
// generator section. IMPORTANT: traps/fungus/switch_puzzles are TOP-LEVEL keys
// on the prototype/floor object (`obj`), NOT under map_generator.options — pass
// the level object here, not mg.options.
function trapsSwitchesBody(obj, body) {
    // Switch puzzles aren't rolled: their switch, target and effects have to match.
    const currentHazards = () => nonEmpty(withoutUndefined({ traps: obj.traps, fungus: obj.fungus }));
    body.appendChild(randomizeButton('hazards', 'traps and fungus', currentHazards, () => {
        obj.traps = Randomize.traps();
        obj.fungus = Randomize.fungus();
    }));
    // traps
    body.appendChild(toggleLine('traps', !!obj.traps, (on) => {
        if (on) obj.traps = { min: 0, max: 5 }; else delete obj.traps; commit(); render();
    }, 'Hidden traps: each is a pressure plate and a linked vent in the same room. Count is a random number of pairs in the min–max range.'));
    if (obj.traps) {
        body.appendChild(dualRangeRow('count', obj.traps, 'min', 'max', { min: 0, max: 20, tip: 'Min–max number of plate + vent pairs placed on this floor.' }));
    }
    // fungus
    body.appendChild(toggleLine('fungus', !!obj.fungus, (on) => {
        if (on) obj.fungus = { min: 3, max: 8, tall_chance: 0.25 }; else delete obj.fungus; commit(); render();
    }, 'Scatter randomly-named/colored fungus patches. Short fungus is walkable and pops into a small spore cloud (random, usually-beneficial effect) when stepped on; tall fungus is a solid, sight-blocking, flammable cluster.'));
    if (obj.fungus) {
        body.appendChild(dualRangeRow('patches', obj.fungus, 'min', 'max', { min: 0, max: 20, tip: 'Min–max number of fungus patches placed on this floor. Each patch is an anchor plus a few clustered neighbors.' }));
        body.appendChild(fungusKindsEditor(obj.fungus));
    }
    // switch_puzzles
    body.appendChild(toggleLine('switch_puzzles', !!obj.switch_puzzles, (on) => {
        if (on) obj.switch_puzzles = { min: 0, max: 1, patterns: [] }; else delete obj.switch_puzzles;
        commit(); render();
    }, 'Lever/gate puzzles. A random number (min–max) of patterns below are placed, chosen by weight.'));
    if (obj.switch_puzzles) {
        const sp = obj.switch_puzzles;
        body.appendChild(dualRangeRow('count', sp, 'min', 'max', { min: 0, max: 5, tip: 'Min–max number of switch puzzles placed on this floor.' }));
        body.appendChild(subTitle('patterns', 'Puzzle templates to choose from (one is picked per placed puzzle, weighted). Each pattern: a layout to block off, a switch actor the player triggers, a target actor it blocks, and the effect(s) the switch applies to that target.'));
        body.appendChild(patternsEditor(sp));
    }
}

function patternsEditor(sp) {
    const wrap = el('div', {});
    if (!Array.isArray(sp.patterns)) sp.patterns = [];
    function redraw() {
        wrap.innerHTML = '';
        const grid = el('div', { class: 'pattern-grid' });
        sp.patterns.forEach((pat, i) => grid.appendChild(patternBox(pat, i, sp, redraw)));
        if (sp.patterns.length) wrap.appendChild(grid);
        const add = el('button', { class: 'add-btn' }, '+ pattern');
        add.addEventListener('click', () => {
            sp.patterns.push({ type: 'gated_room', weight: 1, switch_actor: '', target_actor: '', switch_effects: {}, switch_message: '' });
            commit(); redraw();
        });
        wrap.appendChild(add);
    }
    redraw();
    return wrap;
}

function patternBox(pat, i, sp, redraw) {
    const box = el('div', { class: 'pattern-box' });
    const head = el('div', { style: 'display:flex;align-items:center;gap:8px;margin-bottom:4px;' },
        el('strong', { class: 'sub-section-title' }, 'Pattern ' + (i + 1)));
    const rm = el('button', { class: 'remove-btn' }, 'remove');
    rm.addEventListener('click', () => { sp.patterns.splice(i, 1); commit(); redraw(); });
    head.appendChild(rm);
    box.appendChild(head);
    box.appendChild(fieldGrid(
        // `type` is only the LAYOUT the puzzle blocks off — a room or a corridor
        // segment. The target actor and its effect are chosen below; they aren't
        // implied by the type (a gate that opens is just the common default).
        selectRow('layout', pat, 'type', [
            { value: 'gated_room', label: 'gate a room' },
            { value: 'gated_corridor', label: 'gate a corridor' },
        ], { allowBlank: false,
            tip: 'Which part of the map the target actor blocks off: a whole room, or a corridor segment. The target actor and what the switch does to it are set below.' }),
        fieldRow('weight', pat, 'weight', { type: 'number', min: 0, tip: 'Relative likelihood this pattern is chosen vs. the others.' }),
    ));
    box.appendChild(fieldGrid(
        // Only actors that can actually be a switch / a target are offered.
        selectRow('switch_actor', pat, 'switch_actor', switchActorIds(), { blankLabel: '— pick switch —', rerender: true,
            tip: 'Actor the player interacts with to trigger the puzzle. Only actors with the `switchable` attribute (levers, pressure plates) are listed.' }),
        selectRow('target_actor', pat, 'target_actor', targetActorIds(), { blankLabel: '— pick target —', rerender: true,
            tip: 'Actor that responds when the switch fires. Only `openable`/`switchable` actors (gates, doors) are listed.' }),
    ));
    // Toggle-vs-once behavior is a property of the chosen switch actor
    // (its `one_shot` attribute), not the puzzle — surface it read-only so the
    // designer knows what they're picking. Change it by editing the actor.
    const mode = switchModeLabel(pat.switch_actor);
    if (mode) {
        box.appendChild(el('div', { class: 'hint-inline' },
            'This switch ' + (mode === 'toggleable'
                ? 'is toggleable (can flip on and off).'
                : 'activates once (one_shot — can’t be reset).')));
    }
    box.appendChild(fieldRow('switch_message', pat, 'switch_message', { tip: 'Message shown to the player when the switch is activated.' }));
    box.appendChild(subTitle('switch_effects (state changes applied to target)',
        'Attribute changes applied to the target actor when triggered, e.g. open:true, locked:false.'));
    box.appendChild(effectsEditor(pat));
    return box;
}

function effectsEditor(pat) {
    const wrap = el('div', { class: 'dynamic-list' });
    if (!pat.switch_effects) pat.switch_effects = {};
    function redraw() {
        wrap.innerHTML = '';
        // Attributes the chosen target actor exposes — offered as key choices so
        // the designer isn't guessing attribute names. Free-text stays available
        // for anything not listed (arbitrary attributes still work: the engine
        // applies switch_effects as generic setAttribute calls).
        const targetAttrs = pat.target_actor ? targetToggleableAttrs(pat.target_actor) : [];
        for (const k of Object.keys(pat.switch_effects)) {
            const v = pat.switch_effects[k];
            const rename = (nv) => {
                nv = (nv || '').trim(); if (!nv || nv === k) return;
                pat.switch_effects[nv] = pat.switch_effects[k]; delete pat.switch_effects[k]; commit(); redraw();
            };
            // Key editor: a dropdown of the target's attributes when we know them
            // and the current key fits, otherwise a free-text input.
            let keyNode;
            if (targetAttrs.length && (targetAttrs.includes(k) || k === '')) {
                keyNode = el('select', { style: 'flex:0 0 120px;', title: 'Attribute on the target actor to change.' });
                for (const a of targetAttrs) keyNode.appendChild(el('option', { value: a }, a));
                keyNode.appendChild(el('option', { value: '__other__' }, 'other…'));
                keyNode.value = k;
                keyNode.addEventListener('change', () => {
                    if (keyNode.value === '__other__') {
                        // switch this row to a custom free-text key
                        const nv = prompt('Attribute name:', k || '');
                        if (nv) rename(nv); else redraw();
                    } else rename(keyNode.value);
                });
            } else {
                keyNode = el('input', { type: 'text', value: k, style: 'flex:0 0 120px;',
                    title: 'Attribute name on the target actor (e.g. open, locked, solid).' });
                keyNode.addEventListener('change', () => rename(keyNode.value));
            }
            const valSel = el('select', { style: 'flex:0 0 80px;' });
            [['true','true'],['false','false']].forEach(([vv, l]) => valSel.appendChild(el('option', { value: vv }, l)));
            valSel.value = String(!!v);
            valSel.addEventListener('change', () => { pat.switch_effects[k] = valSel.value === 'true'; commit(); });
            const rm = el('button', { class: 'remove-btn' }, '×');
            rm.addEventListener('click', () => { delete pat.switch_effects[k]; commit(); redraw(); });
            wrap.appendChild(el('div', { class: 'list-item' }, keyNode, valSel, rm));
        }
        const add = el('button', { class: 'add-btn' }, '+ effect');
        add.addEventListener('click', () => {
            // Prefer an unused target attribute; fall back to the old open/locked default.
            const prefer = targetAttrs.filter(a => pat.switch_effects[a] === undefined);
            let n = prefer[0] || 'open';
            if (pat.switch_effects[n] !== undefined) n = 'locked';
            if (pat.switch_effects[n] !== undefined) n = 'effect' + Object.keys(pat.switch_effects).length;
            pat.switch_effects[n] = true; commit(); redraw();
        });
        wrap.appendChild(add);
    }
    redraw();
    return wrap;
}

// Advanced / passthrough: cutscene + any unknown top-level keys (preserved verbatim).
// Keys the editor has dedicated UI for. Anything NOT listed here surfaces in the
// Advanced section as "preserved but not editable" — so a key the editor really does
// manage must be listed, or the editor reports its own fields as unrecognized.
const KNOWN_TOP_KEYS = new Set([
    'name','description','loaded_sound','turn_speed','next_level','previous_level','intro_cutscene',
    'mechanics','win_state','win_conditions','goal_item','map_generator','default_floor','void_tile','item_catalog','item_budget',
    'random_actors','random_items','traps','fungus','switch_puzzles','loss_conditions','loss_message','score_label','headstones','levels','cutscene','variables',
    // Multi-level / biome keys, edited by the Biome plan section.
    'floors','floor_plan','biomes',
]);
// Top-of-form control: whether this prototype is a cutscene. A cutscene has no
// playable level, so turning this on supersedes and hides all other sections
// (renderForm branches on state.proto.cutscene). Returned as a bare toggle line,
// not a <details> section, so it sits above the section list.
function cutsceneToggle() {
    const p = state.proto;
    const wrap = el('div', { class: 'cutscene-toggle' });
    wrap.appendChild(toggleLine('This prototype is a cutscene', !!p.cutscene, (on) => {
        if (on) p.cutscene = { flipbook: '', skippable: true }; else delete p.cutscene;
        commit(); render();
    }, 'A flipbook cutscene (a Tiled .tmj played as animated frames) instead of a playable level. When on, all level settings below are hidden — a cutscene has none.'));
    return wrap;
}

// Is this prototype multi-level? True when it declares an explicit floor count
// (biome-driven) or a legacy levels[] array. Mirrors the engine's getTotalFloors.
// `p.biomes` is only here for older prototype.json files that still carry an inline
// biomes block; biomes now live in data/biomes.json + prototypes/<n>/biomes.json.
function isMultiLevel() {
    const p = state.proto;
    return p.floors != null || !!p.biomes || !!p.floor_plan || Array.isArray(p.levels);
}

// Top-of-form switch between single-level and multi-level prototypes. Multi-level
// reveals the floor count + Biomes + Biome plan tools; single-level hides all of
// that complexity. Turning it on seeds a small default (3 floors); turning it off
// clears the biome/floor keys (and any levels[]).
function multiLevelToggle() {
    const p = state.proto;
    const wrap = el('div', { class: 'cutscene-toggle' });
    wrap.appendChild(toggleLine('Multi-level prototype', isMultiLevel(), (on) => {
        if (on) {
            if (p.floors == null) p.floors = 3;
        } else {
            delete p.floors; delete p.biomes; delete p.floor_plan; delete p.levels;
            if (state.activeFloor !== 'proto') state.activeFloor = 'proto';
        }
        commit(); render();
    }, 'A dungeon of several floors. Multi-level prototypes ramp difficulty by depth using biomes (see Biomes below) and can hand-author individual floors. Off = a single self-contained level.'));
    if (isMultiLevel()) {
        wrap.appendChild(fieldRow('floors', p, 'floors', { type: 'number', min: 1,
            tip: 'Total number of floors. Biomes are assigned to floor ranges in the Biome plan below, or leave that off to give every floor the prototype defaults.' }));
    }
    return wrap;
}

/* =========================================================================
   Biome plan (multi-level prototypes) — see docs/BIOMES.md
   A biome is a reusable bundle of depth-ranged catalogs (actors/items) + hazard
   ramps + map/mechanics, and the engine (resolveBiome) turns it into per-floor
   spawn tables that ramp with depth — so you don't author every floor by hand.

   Biomes are DATA, not prototype content: they come from data/biomes.json plus an
   optional prototypes/<name>/biomes.json override, exactly like actors and items,
   and are authored in the biome editor. All this section does is assign them to
   floor ranges, which is a prototype concern because the prototype owns `floors`.
   ========================================================================= */

/* Assign biomes to inclusive floor ranges. Validates that ranges tile 1..floors
   without gaps/overlap, and that the biomes' item categories exist in the
   prototype's item_catalog.

   Optional: a multi-level prototype with no floor_plan is valid — resolveBiome
   returns {} for every floor and getFloorConfig falls through to the prototype
   defaults, so the toggle here is a real engine-supported mode, not a UI-only
   hide. */
function sectionBiomePlan() {
    const p = state.proto;
    // Biomes are optional on a multi-level prototype: with no floor_plan,
    // resolveBiome returns {} and every floor falls through to the prototype
    // defaults above. Note this is deliberately NOT `p.floor_plan.length` — an
    // empty plan you're midway through authoring must stay enabled.
    const usesBiomes = Array.isArray(p.floor_plan);
    const { det, body, active } = section('Biome plan', {
        open: true,
        optional: {
            isOn: usesBiomes,
            enable: () => { if (!Array.isArray(p.floor_plan)) p.floor_plan = []; },
            // Drop `biomes` too: an inline biomes block is legacy prototype
            // content that only the plan reads, so leaving it would be dead data.
            // Pin `floors` first — isMultiLevel() counts floor_plan as evidence of
            // multi-level, so a legacy prototype carrying a plan but no explicit
            // floor count would collapse to single-level the moment we delete it,
            // hiding this very section. getTotalFloors() falls back to 1, so read
            // the count the same way the engine would before dropping the plan.
            disable: () => {
                if (p.floors == null) p.floors = Array.isArray(p.levels) ? p.levels.length : 1;
                delete p.floor_plan;
                delete p.biomes;
            },
            hint: 'No biomes — every floor uses the prototype defaults above '
                + '(map generator, spawns, item catalog). Enable to ramp content by depth instead.',
        },
    });
    if (!active) return { det };
    // Names come from the biome LIBRARY (data/biomes.json + this prototype's
    // biomes.json), not from prototype.json — biomes aren't authored inline.
    const biomeNames = mergedBiomeNames();
    body.appendChild(el('div', { class: 'hint-inline' },
        'Assign a biome to each floor range (e.g. 1-8). Ranges should cover every floor from 1 to ' + (p.floors ?? '?') + ' without gaps.'));
    body.appendChild(el('div', { class: 'hint-inline' },
        biomeNames.length
            ? `${biomeNames.length} biome(s) available from data/biomes.json` +
              (Object.keys(state.protoBiomes || {}).length
                  ? ` and prototypes/${state.protoName}/biomes.json` : '') + '. '
            : 'No biomes found in data/biomes.json — create one first. ',
        el('a', { href: 'biome-editor.html' }, 'Edit biomes →')));

    p.floor_plan.forEach((fp, i) => body.appendChild(floorPlanRow(fp, i, biomeNames)));

    const add = el('button', { class: 'add-btn' }, '+ range');
    add.addEventListener('click', () => {
        p.floor_plan.push({ biome: biomeNames[0] || '', floors: '' });
        commit(); render();
    });
    body.appendChild(add);

    // validation
    const warn = validateFloorPlan(p.floor_plan, p.floors);
    if (warn) body.appendChild(el('div', { class: 'hint-inline warning' }, warn));

    // A biome's `items` rows name item_catalog CATEGORIES, but item_catalog lives
    // only at the prototype root. The engine silently skips a category that isn't
    // there, so those items just never spawn — catch it where the mistake is made.
    const catWarn = validateBiomeCategories(p);
    if (catWarn) body.appendChild(el('div', { class: 'hint-inline warning' }, catWarn));
    return { det };
}

/* Do the biomes this floor plan uses ask for item categories the prototype's
   item_catalog doesn't provide? Returns a message, or null when fine. */
function validateBiomeCategories(p) {
    const catalog = new Set(Object.keys(p.item_catalog || {}));
    const lib = mergedBiomes();
    const problems = [];
    for (const fp of (p.floor_plan || [])) {
        const b = fp && fp.biome && lib[fp.biome];
        if (!b) continue;
        const missing = [...new Set((b.items || [])
            .map(r => r && r.type)
            .filter(t => t && !catalog.has(t)))];
        if (missing.length) problems.push(`${fp.biome} wants ${missing.join(', ')}`);
    }
    if (!problems.length) return null;
    return catalog.size === 0
        ? `This prototype has no item_catalog, so biome items will not spawn (${problems.join('; ')}).`
        : `item_catalog is missing categories these biomes use — those items won't spawn: ${problems.join('; ')}.`;
}

function floorPlanRow(fp, i, biomeNames) {
    const p = state.proto;
    const row = el('div', { class: 'field-row' });
    const bSel = el('select', {});
    bSel.appendChild(el('option', { value: '' }, '— biome —'));
    for (const n of biomeNames) {
        // Mark which library a name resolves from, so an override is visible here.
        const tag = biomeSource(n) === 'prototype' ? ' (this prototype)' : '';
        bSel.appendChild(el('option', { value: n }, n + tag));
    }
    // A name no library defines: the engine silently falls back to prototype
    // defaults for those floors, so flag it rather than dropping the value.
    if (fp.biome && !biomeNames.includes(fp.biome)) bSel.appendChild(el('option', { value: fp.biome }, fp.biome + ' (not found)'));
    bSel.value = fp.biome || '';
    bSel.addEventListener('change', () => { fp.biome = bSel.value; commit(); render(); });

    const rangeInput = el('input', { type: 'text', value: typeof fp.floors === 'string' ? fp.floors : (Array.isArray(fp.floors) ? fp.floors.join('-') : fp.floors ?? ''),
        placeholder: '1-8', style: 'width:80px;', title: 'Floor range, e.g. 1-8 or a single floor number.' });
    rangeInput.addEventListener('change', () => { fp.floors = rangeInput.value.trim(); commit(); render(); });

    const rm = el('button', { class: 'remove-btn' }, '×');
    rm.addEventListener('click', () => { p.floor_plan.splice(i, 1); commit(); render(); });

    row.append(bSel, el('span', { class: 'mini-label' }, 'floors'), rangeInput, rm);
    return row;
}

// Returns a warning string if the floor_plan doesn't cleanly tile 1..floors.
function validateFloorPlan(plan, floors) {
    if (!floors || !plan.length) return '';
    const covered = {};
    for (const fp of plan) {
        let lo, hi;
        if (typeof fp.floors === 'string') { const parts = fp.floors.split('-').map(s => parseInt(s.trim(), 10)); lo = parts[0]; hi = parts[1] ?? parts[0]; }
        else if (Array.isArray(fp.floors)) { lo = fp.floors[0]; hi = fp.floors[1]; }
        else if (typeof fp.floors === 'number') { lo = hi = fp.floors; }
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;
        for (let f = lo; f <= hi; f++) covered[f] = (covered[f] || 0) + 1;
    }
    const gaps = [], overlaps = [];
    for (let f = 1; f <= floors; f++) {
        if (!covered[f]) gaps.push(f);
        else if (covered[f] > 1) overlaps.push(f);
    }
    const msgs = [];
    if (gaps.length) msgs.push('Uncovered floors (fall back to prototype defaults): ' + gaps.join(', '));
    if (overlaps.length) msgs.push('Floors covered by more than one biome (first wins): ' + overlaps.join(', '));
    return msgs.join('  •  ');
}

// Cutscene configuration — only shown (via renderForm) when the prototype is a
// cutscene. The enable/disable itself lives in cutsceneToggle() at the top.
function sectionCutscene() {
    const { det, body } = section('Cutscene', { open: true });
    const cs = state.proto.cutscene;
    body.appendChild(fieldGrid(
        fieldRow('flipbook', cs, 'flipbook', { placeholder: 'cutscene.tmj', tip: 'Tiled map file (.tmj) whose tile layers are the cutscene frames.' }),
        el('div', { class: 'field-row' }, checkboxRow('skippable', cs, 'skippable', true, 'Allow the player to skip this cutscene.')),
    ));
    // The file itself (proto-maps.js). With no flipbook named yet, an upload
    // becomes cutscene.tmj and is named here.
    const file = cs.flipbook || 'cutscene.tmj';
    body.appendChild(mapFileRow(file, 'Flipbook file', {
        kind: 'cutscene',
        onUploaded: () => { if (!cs.flipbook) { cs.flipbook = file; commit(); } },
    }));
    body.appendChild(el('div', { class: 'hint-inline' },
        'Frame timing uses the Identity “Turn speed (ms)” value (ms per frame).'));
    return { det };
}

/* =========================================================================
   Variables — prototype.json `variables` (engine/dungeon-engine/variables.js)
   -------------------------------------------------------------------------
   { prototype: { name: value }, levels: { "<floor>": { name: value } } }
   Prototype variables last the whole run; level variables are kept per floor.
   Values are booleans, numbers or strings. Names double as ink VAR names (an
   ink VAR with the same name mirrors the variable), so they must be valid ink
   identifiers. Empty objects are pruned so an unused block leaves no trace.
   ========================================================================= */
const VARIABLE_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function variablesBlock(create = false) {
    const p = state.proto;
    if (!p.variables && create) p.variables = {};
    return p.variables || {};
}

// The object holding one scope's variables: 'proto' or a 1-based floor number.
function variableScope(scope, create = false) {
    const v = variablesBlock(create);
    if (scope === 'proto') {
        if (!v.prototype && create) v.prototype = {};
        return v.prototype || {};
    }
    if (!v.levels && create) v.levels = {};
    const levels = v.levels || {};
    if (!levels[String(scope)] && create) levels[String(scope)] = {};
    return levels[String(scope)] || {};
}

function pruneVariables() {
    const v = state.proto.variables;
    if (!v) return;
    if (v.prototype && !Object.keys(v.prototype).length) delete v.prototype;
    if (v.levels) {
        for (const f of Object.keys(v.levels)) {
            if (!v.levels[f] || !Object.keys(v.levels[f]).length) delete v.levels[f];
        }
        if (!Object.keys(v.levels).length) delete v.levels;
    }
    if (!Object.keys(v).length) delete state.proto.variables;
}

// Floors that have level variables, numerically.
function variableFloors() {
    return Object.keys(state.proto.variables?.levels || {}).map(Number).filter(n => n > 0).sort((a, b) => a - b);
}

// The kind of a value, for the type select.
function variableKind(value) {
    if (typeof value === 'number') return 'number';
    if (typeof value === 'string') return 'text';
    return 'bool';
}
const VARIABLE_DEFAULTS = { bool: false, number: 0, text: '' };

// A name not in `scope`, for a new row.
function freshVariableName(scope) {
    let n = 1;
    while (Object.hasOwn(scope, 'variable_' + n)) n++;
    return 'variable_' + n;
}

/* Rows for one scope. Renaming rebuilds the object so key order (and so the
   order in prototype.json) is kept. `other` is the scope this one shadows or is
   shadowed by, for the same-name warning. */
function variableTable(scopeKey, opts = {}) {
    const wrap = el('div', { class: 'dynamic-list' });
    function redraw() {
        wrap.innerHTML = '';
        const scope = variableScope(scopeKey);
        const names = Object.keys(scope);
        if (!names.length) {
            wrap.appendChild(el('div', { class: 'hint-inline' }, opts.emptyHint || 'No variables.'));
        }
        for (const name of names) wrap.appendChild(variableRow(scopeKey, name, redraw, opts));
        const add = el('button', { class: 'add-btn' }, '+ variable');
        add.addEventListener('click', () => {
            const s = variableScope(scopeKey, true);
            s[freshVariableName(s)] = false;
            commit(); redraw();
        });
        wrap.appendChild(add);
    }
    redraw();
    return wrap;
}

function variableRow(scopeKey, name, redraw, opts) {
    const scope = variableScope(scopeKey);
    const value = scope[name];
    const kind = variableKind(value);
    const row = el('div', { class: 'list-item' });

    const nameIn = el('input', { type: 'text', value: name, placeholder: 'name',
        title: 'Variable name. Letters, digits and _, not starting with a digit. An ink VAR with this name mirrors the variable.' });
    nameIn.addEventListener('change', () => {
        const next = nameIn.value.trim();
        if (!next || next === name) { nameIn.value = name; return; }
        if (Object.hasOwn(scope, next)) { nameIn.value = name; setStatus(`“${next}” already exists here.`); return; }
        const rebuilt = {};
        for (const [k, v] of Object.entries(scope)) rebuilt[k === name ? next : k] = v;
        for (const k of Object.keys(scope)) delete scope[k];
        Object.assign(scope, rebuilt);
        commit(); render();
    });

    const kindSel = el('select', { style: 'flex:0 0 90px;', title: 'Value type' });
    [['bool', 'true/false'], ['number', 'number'], ['text', 'text']]
        .forEach(([v, l]) => kindSel.appendChild(el('option', { value: v }, l)));
    kindSel.value = kind;
    kindSel.addEventListener('change', () => { scope[name] = VARIABLE_DEFAULTS[kindSel.value]; commit(); redraw(); });

    let valueIn;
    if (kind === 'bool') {
        valueIn = el('label', { class: 'checkbox-label', style: 'flex:0 0 90px;', title: 'Starting value' });
        const cb = el('input', { type: 'checkbox' });
        cb.checked = !!value;
        cb.addEventListener('change', () => { scope[name] = cb.checked; commit(); });
        valueIn.append(cb, ' true');
    } else {
        valueIn = el('input', { type: kind === 'number' ? 'number' : 'text', value: value, title: 'Starting value' });
        valueIn.addEventListener('input', () => {
            scope[name] = kind === 'number' ? (Number(valueIn.value) || 0) : valueIn.value;
            commit();
        });
    }

    const rm = el('button', { class: 'remove-btn', title: 'Remove this variable' }, '×');
    rm.addEventListener('click', () => { delete scope[name]; pruneVariables(); commit(); render(); });

    row.append(nameIn, kindSel, valueIn, rm);

    const problems = [];
    if (!VARIABLE_NAME_RE.test(name)) problems.push('Not a valid name: use letters, digits and _, not starting with a digit, or ink can’t use it.');
    if (scopeKey === 'proto') {
        const shadowedOn = variableFloors().filter(f => Object.hasOwn(variableScope(f), name));
        if (shadowedOn.length) problems.push(`Floor ${shadowedOn.join(', ')} also declares “${name}”; the floor’s value is used there.`);
    } else if (Object.hasOwn(variableScope('proto'), name)) {
        problems.push(`Shadows the prototype variable “${name}” on this floor.`);
    }
    if (!problems.length) return row;
    const box = el('div', {}, row);
    for (const msg of problems) box.appendChild(el('div', { class: 'hint-inline warning' }, msg));
    return box;
}

// Prototype tab: the whole block — prototype variables, then each floor's.
function sectionVariables() {
    const { det, body } = section('Variables');
    body.appendChild(el('div', { class: 'hint-inline' },
        'Named values the game can read and change: actors (player_kill_sets, provoked_variable) and dialogue (an ink VAR with the same name mirrors one). Values are saved with the game. A name that isn’t declared here can’t be set.'));

    body.appendChild(subTitle('Prototype (whole run)', 'One value that lasts across every floor of the run.'));
    body.appendChild(variableTable('proto', { emptyHint: 'No prototype variables.' }));

    body.appendChild(subTitle('Levels (per floor)', 'A separate value for each floor, kept when the player leaves and comes back.'));
    const n = totalFloors();
    for (const f of variableFloors()) {
        const head = el('div', { class: 'field-row' }, el('strong', {}, 'Floor ' + f));
        if (f > n) head.appendChild(el('span', { class: 'warning' }, ` (this prototype has ${n} floor${n === 1 ? '' : 's'})`));
        body.appendChild(head);
        body.appendChild(variableTable(f));
    }
    const addSel = el('select', { title: 'Add variables for a floor' });
    addSel.appendChild(el('option', { value: '' }, '+ variables for floor…'));
    const have = new Set(variableFloors());
    for (let f = 1; f <= n; f++) if (!have.has(f)) addSel.appendChild(el('option', { value: f }, 'Floor ' + f));
    addSel.addEventListener('change', () => {
        if (!addSel.value) return;
        const s = variableScope(Number(addSel.value), true);
        s[freshVariableName(s)] = false;
        commit(); render();
    });
    body.appendChild(el('div', { class: 'dynamic-list' }, addSel));
    return { det };
}

// Floor tab: just this floor's level variables (the same data as above).
function sectionFloorVariables(floor) {
    const { det, body } = section('Variables (this floor)');
    body.appendChild(el('div', { class: 'hint-inline' },
        'Level variables for this floor. Prototype variables are on the Prototype defaults tab.'));
    body.appendChild(variableTable(floor, { emptyHint: 'No level variables on this floor.' }));
    return { det };
}

// Advanced: shows top-level keys the editor has no dedicated UI for, so nothing
// authored by hand is silently lost on export.
function sectionAdvanced() {
    const { det, body } = section('Advanced');
    const p = state.proto;
    const unknown = Object.keys(p).filter(k => !KNOWN_TOP_KEYS.has(k));
    if (unknown.length) {
        body.appendChild(subTitle('Preserved (not editable here)', 'Top-level keys this editor doesn’t have a UI for. They’re kept verbatim on export so nothing is lost.'));
        body.appendChild(el('div', { class: 'unknown-keys' }, unknown.map(k => k + ': ' + JSON.stringify(p[k])).join('\n')));
    } else {
        body.appendChild(el('div', { class: 'hint-inline' }, 'No unrecognized top-level keys.'));
    }
    return { det };
}

