/* =========================================================================
   proto-widgets.js — reusable widget builders, spawn/win-condition editors, section() helper
   -------------------------------------------------------------------------
   Extracted from prototype-editor.html. These files are plain <script> src
   includes (no bundler) and share one global scope; load order matters:
   proto-state -> proto-widgets -> biome-sections -> proto-sections ->
   proto-render. The final file calls init(). Do not wrap in IIFEs — cross-file
   references rely on the shared top-level scope.
   ========================================================================= */
"use strict";

/**
 * The set of names usable as an item_catalog category or a biome item row.
 *
 * These are item types (data/types.json with domain "item") — an item declaring
 * one is a member, so the pools follow the library instead of being restated.
 * A raw items.json entry with random_type still counts: it's the escape hatch
 * for a hand-curated pool that isn't simply "everything of this type".
 *
 * @param {Object} items - data/items.json
 * @param {Object} types - data/types.json
 * @returns {Set<string>} Category names
 */
function collectPoolItemIds(items, types) {
    const ids = new Set();
    for (const [k, v] of Object.entries(types || {})) {
        if (k.startsWith('_')) continue;
        if (v && v.domain === 'item') ids.add(k);
    }
    for (const [k, v] of Object.entries(items || {})) {
        if (v && v.random_type) ids.add(k);
    }
    return ids;
}

/* =========================================================================
   Reusable widget builders
   Each returns a DOM node and wires onChange to mutate the model + re-output.
   ========================================================================= */
function el(tag, props = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (k === 'class') n.className = v;
        else if (k === 'style') n.style.cssText = v;
        else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else if (v !== null && v !== undefined) n.setAttribute(k, v);
    }
    for (const c of children) {
        if (c == null) continue;
        n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return n;
}

// Build a <label> that, when `tip` is given, carries a native tooltip on the
// whole row (hover to see it — no marker icon).
function labelEl(text, tip) {
    const lbl = el('label', {}, text);
    if (tip) lbl.setAttribute('title', tip);
    return lbl;
}

// Group compact fields side-by-side. Pass any number of field-row nodes;
// they flow into a responsive grid instead of each taking the full width.
function fieldGrid(...rows) {
    return el('div', { class: 'field-grid' }, ...rows.filter(Boolean));
}

// A labelled text/number field bound to obj[key]. opts.tip adds a tooltip.
function fieldRow(label, obj, key, opts = {}) {
    const type = opts.type || 'text';
    const input = el('input', { type });
    if (type === 'number') {
        input.value = obj[key] != null ? obj[key] : '';
        input.addEventListener('input', () => {
            if (input.value === '') delete obj[key];
            else obj[key] = Number(input.value);
            commit();
        });
    } else {
        input.value = obj[key] != null ? obj[key] : '';
        input.addEventListener('input', () => {
            if (input.value === '') delete obj[key];
            else obj[key] = input.value;
            commit();
        });
    }
    if (opts.placeholder) input.placeholder = opts.placeholder;
    if (opts.tip) input.setAttribute('title', opts.tip);
    if (opts.ref) RefFields.attach(input, opts.ref);   // scripts/ref-fields.js
    // Numeric bounds were accepted by callers but never forwarded, so every
    // number field was unbounded — a depth of 0 or -3 saved fine even though
    // floors are 1-based. Only set what the caller asked for: an omitted bound
    // stays unbounded, which is right for signed values like `intercept`.
    if (opts.min != null) input.min = opts.min;
    if (opts.max != null) input.max = opts.max;
    if (opts.step != null) input.step = opts.step;
    return el('div', { class: 'field-row' }, labelEl(label, opts.tip), input);
}

function checkboxRow(label, obj, key, def, tip) {
    const cb = el('input', { type: 'checkbox' });
    cb.checked = obj[key] != null ? !!obj[key] : !!def;
    cb.addEventListener('change', () => { obj[key] = cb.checked; commit(); });
    const lbl = el('label', { title: tip || null }, cb, ' ' + label);
    return lbl;
}

// A standalone enable/disable toggle (checkbox + label), not bound to a key.
// `onToggle(checked)` does the model mutation. Optional tooltip.
function toggleLine(label, checked, onToggle, tip) {
    const lbl = el('label', { class: 'toggle-line', title: tip || null });
    const cb = el('input', { type: 'checkbox' });
    cb.checked = !!checked;
    cb.addEventListener('change', () => onToggle(cb.checked));
    lbl.append(cb, ' ' + label);
    return lbl;
}

// Settings taken out by a toggle, so turning it back on restores them.
const switchedOff = new WeakMap();

/** Remove a toggle's settings from `obj`, keeping them for switchOn. */
function switchOff(obj, ...keys) {
    const kept = { ...switchedOff.get(obj) };
    for (const key of keys) {
        if (key in obj) kept[key] = obj[key];
        delete obj[key];
    }
    switchedOff.set(obj, kept);
}

/** Put back what switchOff removed, or `defaults` the first time. */
function switchOn(obj, defaults, ...otherKeys) {
    const kept = switchedOff.get(obj) || {};
    for (const key of [...Object.keys(defaults), ...otherKeys]) {
        const value = kept[key] ?? defaults[key];
        if (value !== undefined) obj[key] = value;
    }
}

function selectRow(label, obj, key, options, opts = {}) {
    const sel = el('select', {});
    const blank = opts.allowBlank !== false;
    if (blank) sel.appendChild(el('option', { value: '' }, opts.blankLabel || '— none —'));
    const optVals = new Set();
    for (const o of options) {
        const val = typeof o === 'object' ? o.value : o;
        const txt = typeof o === 'object' ? o.label : o;
        optVals.add(String(val));
        sel.appendChild(el('option', { value: val }, txt));
    }
    // Preserve an existing value that isn't in the option list (e.g. a filtered
    // list that excludes it) so it's shown and not silently dropped on next edit.
    const cur = obj[key];
    if (cur != null && cur !== '' && !optVals.has(String(cur))) {
        sel.appendChild(el('option', { value: cur }, cur + ' (not in list)'));
    }
    sel.value = obj[key] != null ? obj[key] : '';
    sel.addEventListener('change', () => {
        if (sel.value === '') delete obj[key]; else obj[key] = sel.value;
        commit();
        if (opts.rerender) render();
    });
    if (opts.tip) sel.setAttribute('title', opts.tip);
    return el('div', { class: 'field-row' }, labelEl(label, opts.tip), sel);
}

// Percentage / numeric slider bound to obj[key].
// opts: {min,max,step, guaranteedAt (label '100' specially), suffix, onInput}
function sliderRow(label, obj, key, opts = {}) {
    const min = opts.min ?? 0, max = opts.max ?? 100, step = opts.step ?? 1;
    const range = el('input', { type: 'range', min, max, step });
    const val = el('span', { class: 'slider-value' });
    const cur = obj[key] != null ? obj[key] : (opts.def ?? min);
    range.value = cur;
    const fmt = () => {
        const v = Number(range.value);
        if (opts.guaranteedAt != null && v >= opts.guaranteedAt) {
            val.textContent = 'guaranteed';
            val.classList.add('guaranteed');
        } else {
            val.classList.remove('guaranteed');
            val.textContent = (opts.decimals ? v.toFixed(opts.decimals) : v) + (opts.suffix || '');
        }
    };
    fmt();
    range.addEventListener('input', () => {
        obj[key] = opts.decimals ? Number(Number(range.value).toFixed(opts.decimals)) : Number(range.value);
        fmt();
        if (opts.onInput) opts.onInput();
        commit();
    });
    if (opts.tip) range.setAttribute('title', opts.tip);
    return el('div', { class: 'slider-row' }, labelEl(label, opts.tip), range, val);
}

// Dual-handle min/max range. Reads/writes obj[minKey]/obj[maxKey].
// opts: {min,max,step, onInput}
function dualRange(obj, minKey, maxKey, opts = {}) {
    const lo = opts.min ?? 0, hi = opts.max ?? 100, step = opts.step ?? 1;
    const wrap = el('div', { class: 'dualrange' });
    const track = el('div', { class: 'track' });
    const fill = el('div', { class: 'track-fill' });
    const rmin = el('input', { type: 'range', min: lo, max: hi, step });
    const rmax = el('input', { type: 'range', min: lo, max: hi, step });
    const out = el('span', { class: 'range-values' });
    let vmin = obj[minKey] != null ? obj[minKey] : (opts.defMin ?? lo);
    let vmax = obj[maxKey] != null ? obj[maxKey] : (opts.defMax ?? hi);
    // allow values beyond the visual max (e.g. gol_cell 200-400): widen track
    const trackHi = Math.max(hi, vmax);
    rmin.max = trackHi; rmax.max = trackHi;
    rmin.value = vmin; rmax.value = vmax;
    const paint = () => {
        const span = trackHi - lo || 1;
        const a = ((vmin - lo) / span) * 100, b = ((vmax - lo) / span) * 100;
        fill.style.left = a + '%'; fill.style.width = Math.max(0, b - a) + '%';
        out.textContent = vmin + '–' + vmax;
    };
    const apply = () => {
        obj[minKey] = vmin; obj[maxKey] = vmax;
        paint(); if (opts.onInput) opts.onInput(); commit();
    };
    rmin.addEventListener('input', () => {
        vmin = Number(rmin.value); if (vmin > vmax) { vmax = vmin; rmax.value = vmax; } apply();
    });
    rmax.addEventListener('input', () => {
        vmax = Number(rmax.value); if (vmax < vmin) { vmin = vmax; rmin.value = vmin; } apply();
    });
    paint();
    wrap.append(track, fill, rmin, rmax);
    return el('div', { class: 'slider-row', style: 'gap:10px;' }, wrap, out);
}

/* Weight-bar editor.
   mode 'object': obj[key] is { name: weight } (roomWeights, item_catalog-ish)
   mode 'pool'  : obj[key] is a repeated array ["water","water","lava"] -> edited as {type:count}
   choices: optional fixed list of selectable names (pool types / categories) */
function weightEditor(obj, key, opts = {}) {
    const mode = opts.mode || 'object';
    const wrap = el('div', { class: 'weight-table' });

    function readWeights() {
        if (mode === 'pool') {
            const arr = Array.isArray(obj[key]) ? obj[key] : [];
            const counts = {};
            for (const t of arr) counts[t] = (counts[t] || 0) + 1;
            return counts;
        }
        return { ...(obj[key] || {}) };
    }
    function writeWeights(w) {
        if (mode === 'pool') {
            const arr = [];
            for (const [t, n] of Object.entries(w)) for (let i = 0; i < n; i++) arr.push(t);
            obj[key] = arr;
        } else {
            obj[key] = w;
        }
        commit();
    }

    // Repaint the bars without rebuilding the table — see the note in
    // typeWeightEditor: innerHTML = '' on every keystroke destroys the <input>
    // being typed into, which kills a held number-spinner until refocus.
    let repaintBars = () => {};

    function redraw() {
        wrap.innerHTML = '';
        const w = readWeights();
        const bars = [];
        repaintBars = () => {
            const cur = readWeights();
            const sum = Object.values(cur).reduce((a, b) => a + (Number(b) || 0), 0) || 1;
            for (const b of bars) {
                const pct = Math.round(((Number(cur[b.name]) || 0) / sum) * 100);
                b.fill.style.width = pct + '%';
                b.label.textContent = pct + '%';
            }
        };

        for (const name of Object.keys(w)) {
            const bar = el('div', { class: 'weight-bar-fill' });
            const pctLabel = el('span', { class: 'weight-bar-percent' });
            const barWrap = el('div', { class: 'weight-bar' }, bar, pctLabel);
            bars.push({ name, fill: bar, label: pctLabel });
            const num = el('input', { type: 'number', min: 0, step: opts.step || 1, value: w[name] });
            num.addEventListener('input', () => {
                const nv = Number(num.value);
                const cur = readWeights();
                // Dropping to zero removes the row, which IS structural — that
                // one needs the full rebuild. Any other value just moves a bar.
                const removes = (num.value === '' || nv <= 0);
                if (removes) delete cur[name]; else cur[name] = nv;
                writeWeights(cur);
                if (removes) redraw(); else repaintBars();
            });
            const rm = el('button', { class: 'remove-btn', title: 'remove' }, '×');
            rm.addEventListener('click', () => { const c = readWeights(); delete c[name]; writeWeights(c); redraw(); });

            let labelNode;
            if (opts.choices) {
                labelNode = el('select', { class: 'weight-label-select' });
                for (const c of opts.choices) labelNode.appendChild(el('option', { value: c }, c));
                labelNode.value = name;
                labelNode.addEventListener('change', () => {
                    const c = readWeights(); const v = c[name]; delete c[name]; c[labelNode.value] = (c[labelNode.value]||0)+v;
                    writeWeights(c); redraw();
                });
            } else {
                labelNode = el('span', { class: 'weight-label' }, name);
            }
            wrap.appendChild(el('div', { class: 'weight-row' }, labelNode, barWrap, num, rm));
        }
        repaintBars();
        // add control
        const existing = new Set(Object.keys(w));
        if (!opts.choices) {
            // free-text add for object mode without fixed choices (e.g. roomWeights extra)
            const addInput = el('input', { type: 'text', placeholder: 'new name', style: 'width:90px;' });
            const addBtn = el('button', { class: 'add-btn' }, '+ add');
            addBtn.addEventListener('click', () => {
                const nm = addInput.value.trim(); if (!nm) return;
                const c = readWeights(); if (!c[nm]) c[nm] = 1; writeWeights(c); redraw();
            });
            wrap.appendChild(el('div', { class: 'weight-row' }, addInput, addBtn));
        } else {
            // Fixed-choice add: only offer the dropdown while unused choices remain
            // (once every choice is added there's nothing to pick, so hide it).
            const remaining = opts.choices.filter((c) => !existing.has(c));
            if (remaining.length) {
                const addSel = el('select', { class: 'weight-label-select' });
                addSel.appendChild(el('option', { value: '' }, '+ add…'));
                for (const c of remaining) addSel.appendChild(el('option', { value: c }, c));
                addSel.addEventListener('change', () => {
                    if (!addSel.value) return;
                    const c = readWeights(); c[addSel.value] = (c[addSel.value] || 0) + 1; writeWeights(c); redraw();
                });
                wrap.appendChild(el('div', { class: 'weight-row' }, addSel));
            }
        }
    }
    redraw();
    return wrap;
}

/**
 * A tile field: name, live preview, and the shared visual picker.
 * Stores the tile NAME, which is what the engine resolves (getTileIdByName).
 *
 * Lives here rather than in proto-sections.js so the biome editor can use it too
 * — that editor loads proto-widgets.js but not the prototype-only sections file.
 * Both editors must therefore load tile-picker.js and call TilePicker.load().
 */
function tileRow(label, obj, key, tip, pickerLabel) {
    const preview = el('canvas', { class: 'tile-preview', width: 40, height: 30 });
    const name = el('span', { class: 'tile-field-name' }, TilePicker.nameOf(obj[key]));

    const paint = () => {
        const ctx = preview.getContext('2d');
        ctx.clearRect(0, 0, preview.width, preview.height);
        const coords = TilePicker.resolve(obj[key]);
        if (coords && TilePicker.sheet) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(TilePicker.sheet,
                coords.x * TilePicker.tileW, coords.y * TilePicker.tileH,
                TilePicker.tileW, TilePicker.tileH,
                0, 0, preview.width, preview.height);
        }
        name.textContent = TilePicker.nameOf(obj[key]);
    };
    paint();

    const choose = el('button', {}, 'choose…');
    choose.addEventListener('click', () => {
        TilePicker.open({
            current: obj[key],
            // The row label is terse ("tile") because the section already gives
            // it context; the modal has none, so callers can pass a fuller one.
            label: pickerLabel || label,
            onPick: (value) => {
                if (value === null) delete obj[key];
                else obj[key] = value;
                // Repaint in place: render() would rebuild every section and
                // drop the user out of the one they're working in.
                paint();
                commit();
            },
        });
    });

    const clear = el('button', { class: 'remove-btn' }, 'clear');
    clear.addEventListener('click', () => { delete obj[key]; paint(); commit(); });

    return el('div', { class: 'field-row' }, labelEl(label, tip), preview, name, choose, clear);
}

/* Weighted actor-table editor — an ARRAY of {type, weight} objects.
   A third shape weightEditor doesn't cover (it does {name: weight} maps and
   repeated-string pools), kept separate so its two existing callers stay put.

   Two generator options share this shape, so they share the widget:
     wall_types      — what a generator fills solid cells with
     lakes.types     — what it pours into a liquid blob

   opts:
     ids()        list of offerable actor ids
     defaultType  what the engine uses when the key is absent, for the empty hint
     noun         phrase for the add-row and empty hint
     warn(list)   optional; returns a caveat string to show under the table */
function typeWeightEditor(obj, key, opts) {
    const wrap = el('div', { class: 'weight-table' });

    // Read both authored shapes. The engine accepts a plain pool of ids weighted
    // by repetition (["water","sewage","sewage"]) alongside the explicit
    // [{type, weight}] form, and every lakes block in the repo is written the
    // first way — so a raw read would show one blank row per array element.
    // Collapsing duplicates here mirrors Architect._normalizeBlobTypes, which is
    // what the engine does with the same data.
    const rows = () => {
        const raw = Array.isArray(obj[key]) ? obj[key] : [];
        if (!raw.some(e => typeof e === 'string')) return raw;
        const table = [];
        for (const entry of raw) {
            const type = typeof entry === 'string' ? entry : entry?.type;
            if (!type) continue;
            const weight = typeof entry === 'string' ? 1 : (Number(entry.weight) || 0);
            const existing = table.find(t => t.type === type);
            if (existing) existing.weight += weight;
            else table.push({ type, weight });
        }
        return table;
    };
    const write = (arr) => {
        // An empty list is not the same as "unset": the engine falls back to its
        // own default, which differs per generator. Drop the key instead.
        if (arr.length) obj[key] = arr; else delete obj[key];
        commit();
    };

    // Repaint just the percentage bars. Typing a weight must NOT rebuild the
    // table: innerHTML = '' destroys the very <input> the user is interacting
    // with, so a held spinner arrow stops firing until they click away and back.
    // Only structural changes (add/remove/retype) go through redraw().
    let repaintBars = () => {};

    function redraw() {
        wrap.innerHTML = '';
        const list = rows();
        const ids = opts.ids();
        const bars = [];
        repaintBars = () => {
            const sum = list.reduce((t, wt) => t + (Number(wt.weight) || 0), 0) || 1;
            for (const b of bars) {
                const pct = Math.round(((Number(b.entry.weight) || 0) / sum) * 100);
                b.fill.style.width = pct + '%';
                b.label.textContent = pct + '%';
            }
        };

        for (const entry of list) {
            const bar = el('div', { class: 'weight-bar-fill' });
            const pctLabel = el('span', { class: 'weight-bar-percent' });
            const barWrap = el('div', { class: 'weight-bar' }, bar, pctLabel);
            bars.push({ entry, fill: bar, label: pctLabel });

            const sel = el('select', { class: 'weight-label-select' });
            for (const id of ids) sel.appendChild(el('option', { value: id }, id));
            // A hand-authored list may name an actor the filter doesn't offer.
            // Keep it selectable rather than silently rewriting the designer's
            // choice on the next commit (same rule selectRow follows).
            if (entry.type && !ids.includes(entry.type)) {
                sel.appendChild(el('option', { value: entry.type }, entry.type + ' (not in list)'));
            }
            sel.value = entry.type || '';
            sel.addEventListener('change', () => { entry.type = sel.value; write(list); redraw(); });

            const num = el('input', { type: 'number', min: 0, step: 1, value: entry.weight ?? 100 });
            num.addEventListener('input', () => {
                entry.weight = Number(num.value);
                write(list);
                repaintBars();
            });

            const rm = el('button', { class: 'remove-btn', title: 'remove' }, '×');
            rm.addEventListener('click', () => { write(list.filter(e => e !== entry)); redraw(); });

            wrap.appendChild(el('div', { class: 'weight-row' }, sel, barWrap, num, rm));
        }

        repaintBars();

        if (!list.length) {
            wrap.appendChild(el('div', { class: 'hint-inline' },
                `Using the generator default (${opts.defaultType}). Add ${opts.noun} to override it.`));
        }

        const remaining = ids.filter(id => !list.some(e => e.type === id));
        if (remaining.length) {
            const addSel = el('select', { class: 'weight-label-select' });
            addSel.appendChild(el('option', { value: '' }, `+ add ${opts.noun}…`));
            for (const id of remaining) addSel.appendChild(el('option', { value: id }, id));
            addSel.addEventListener('change', () => {
                if (!addSel.value) return;
                // Join as an equal peer of the existing rows rather than at a fixed
                // 100. Weights are relative, and a converted pool sits on a small
                // scale (["water","sewage","sewage"] normalizes to 1s and 2s), so a
                // hardcoded 100 would silently crowd everything else out.
                const peer = list.length
                    ? Math.round(list.reduce((t, e) => t + (Number(e.weight) || 0), 0) / list.length)
                    : 100;
                write([...list, { type: addSel.value, weight: Math.max(1, peer) }]);
                redraw();
            });
            wrap.appendChild(el('div', { class: 'weight-row' }, addSel));
        }

        const caveat = opts.warn && opts.warn(list);
        if (caveat) wrap.appendChild(el('div', { class: 'hint-inline' }, caveat));
    }

    redraw();
    return wrap;
}

/* map_generator.options.wall_types — see typeWeightEditor.
   `defaultType` is the wall the generator falls back to when the list is absent
   (brick_wall for palladian, wall for the rest). */
function wallTypesEditor(obj, key, defaultType) {
    return typeWeightEditor(obj, key, {
        ids: wallActorIds,
        defaultType,
        noun: 'a wall actor',
        // The secret/pushable pass converts walls of type 'wall' only
        // (architect/), so any other choice silently switches both off.
        warn: (list) => (list.length && !list.some(e => e.type === 'wall'))
            ? 'No "wall" entry: secret doors and pushable walls are off for this map. ' +
              'That conversion pass only rewrites walls of type "wall".'
            : null,
    });
}

/* map_generator.options.lakes.types — see typeWeightEditor. */
function blobTypesEditor(obj, key) {
    return typeWeightEditor(obj, key, {
        ids: blobActorIds,
        defaultType: 'water',
        noun: 'a liquid actor',
        warn: (list) => {
            // Legal, and occasionally what you want — a burning lake, a field of
            // trapdoors — but nobody reaches for these by accident.
            const odd = list.map(e => e.type).filter(t => t === 'fire' || t === 'collapsing_floor');
            return odd.length
                ? `${odd.join(' and ')} as a lake fill is unusual — the blob behaves like that actor everywhere it lands.`
                : null;
        },
    });
}

/* =========================================================================
   Spawn distribution editor (random_actors / random_items)
   ========================================================================= */
/* A button that replaces some settings with random ones. `read()` returns what
   would be lost, or null when there's nothing; `roll()` writes the new values.
   Asks first, unless what's there is exactly what the last roll put there. */
const lastRolls = new Map();   // rollId -> JSON of what it last rolled
function randomizeButton(id, settingsLabel, read, roll) {
    const rollId = `${state.protoName || ''}:${isFloor() ? state.activeFloor : ''}:${id}`;
    return el('button', {
        type: 'button', class: 'add-btn space-below', title: `Replace the ${settingsLabel} here with random ones.`,
        onclick: () => {
            const current = read();
            if (current != null && JSON.stringify(current) !== lastRolls.get(rollId)
                && !window.confirm(`Replace the ${settingsLabel} here with random ones?`)) return;
            roll();
            lastRolls.set(rollId, JSON.stringify(read()));
            commit(); render();
        },
    }, '⚅ Randomize');
}
const nonEmpty = (table) => (table && Object.keys(table).length ? table : null);
const withoutUndefined = (obj) =>
    Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== undefined));

/* Fill a spawn dropdown: item ids flat, actors as the workspace's own, then the
   kit's Creatures and Other actors (walls, gas, furniture). creaturesOnly leaves
   out the last group, but never one of the workspace's own actors. */
function addSpawnOptions(select, ids, kind, creaturesOnly) {
    const addOptions = (parent, optionIds) => {
        for (const id of optionIds) parent.appendChild(el('option', { value: id }, id));
    };
    if (kind !== 'actor') { addOptions(select, ids); return; }
    const creatures = new Set(creatureActorIds());
    const own = ids.filter(id => id !== 'player' && Object.hasOwn(state.protoActors, id));
    const kit = ids.filter(id => !own.includes(id));
    const groups = [['In this workspace', own], ['Creatures', kit.filter(id => creatures.has(id))]];
    if (!creaturesOnly) groups.push(['Other actors', kit.filter(id => !creatures.has(id))]);
    for (const [label, groupIds] of groups) {
        if (!groupIds.length) continue;
        const group = el('optgroup', { label });
        addOptions(group, groupIds);
        select.appendChild(group);
    }
}

function spawnEditor(obj, key, kind, opts = {}) {
    // obj[key] = { id: {chance, min?, max?} }
    const container = el('div', {});
    const ids = kind === 'actor' ? state.mergedActorIds : state.mergedItemIds;

    function redraw() {
        container.innerHTML = '';
        container.appendChild(randomizeButton(key, kind === 'actor' ? 'creatures' : 'items',
            () => nonEmpty(obj[key]),
            () => {
                obj[key] = kind === 'actor'
                    ? Randomize.creatures(randomCreatureIds())
                    : Randomize.items(randomItemIds());
            }));
        const table = obj[key] || {};
        const entries = Object.entries(table);
        if (!entries.length) {
            container.appendChild(el('div', { class: 'empty-hint' }, 'No ' + (kind === 'actor' ? 'actors' : 'items') + ' configured.'));
        }
        // Rows flow into a responsive multi-column grid on wide screens.
        const grid = el('div', { class: 'spawn-grid' });
        for (const [id, spec] of entries) {
            grid.appendChild(spawnRow(obj, key, id, spec, kind, ids, redraw, opts));
        }
        if (entries.length) container.appendChild(grid);
        // add row
        const addSel = el('select', { style: 'min-width:200px;' });
        addSel.appendChild(el('option', { value: '' }, '+ add ' + (kind === 'actor' ? 'actor…' : 'item…')));
        addSpawnOptions(addSel, ids.filter(id => !table[id]), kind, opts.creaturesOnly);
        addSel.addEventListener('change', () => {
            if (!addSel.value) return;
            if (!obj[key]) obj[key] = {};
            obj[key][addSel.value] = { chance: 100 };
            commit(); redraw();
        });
        container.appendChild(el('div', { class: 'space-above' }, addSel));
        if (kind === 'actor') container.appendChild(el('div', { class: 'space-above' }, biomeCreaturesSelect(obj, key, redraw)));
    }
    redraw();
    return container;
}

/* Adds every creature of a biome that the list doesn't have yet, one row each. */
function biomeCreaturesSelect(obj, key, redraw) {
    const listed = obj[key] || {};
    const biomeTable = (name) => biomeSpawnTable(mergedBiomes()[name], state.mergedActorIds);
    const select = el('select', { style: 'min-width:200px;',
        title: 'Adds each of the biome’s creatures as its own row, about as many per floor as the biome would place. Rows already here are kept.' });
    select.appendChild(el('option', { value: '' }, '+ add a biome’s creatures…'));
    for (const name of mergedBiomeNames()) {
        const newCount = Object.keys(biomeTable(name)).filter(id => !listed[id]).length;
        if (newCount) select.appendChild(el('option', { value: name }, `${name} (${newCount})`));
    }
    select.addEventListener('change', () => {
        if (!select.value) return;
        obj[key] = { ...biomeTable(select.value), ...obj[key] };
        commit(); redraw();
    });
    return select;
}

function spawnRow(obj, key, id, spec, kind, ids, redraw, opts = {}) {
    const row = el('div', { class: 'spawn-row' });

    // header: id selector + pool hint + remove
    const idSel = el('select', {});
    addSpawnOptions(idSel, ids, kind, opts.creaturesOnly);
    // One the list leaves out (an unknown id, or scenery in a creatures-only list) stays selectable.
    if (![...idSel.options].some(option => option.value === id)) {
        idSel.appendChild(el('option', { value: id }, ids.includes(id) ? id : id + ' (unknown)'));
    }
    idSel.value = id;
    idSel.addEventListener('change', () => {
        const newId = idSel.value;
        if (newId === id) return;
        const tbl = obj[key];
        const v = tbl[id]; delete tbl[id]; tbl[newId] = v;
        commit(); redraw();
    });
    const expected = el('span', { class: 'expected' });
    const head = el('div', { class: 'spawn-head' }, idSel);
    if (kind === 'item' && state.poolItemIds.has(id)) {
        head.appendChild(el('span', { class: 'pool-hint', title: 'This id is a category pool; spawns a random concrete type.' }, 'ⓘ pool'));
    }
    head.appendChild(expected);
    const rm = el('button', { class: 'remove-btn' }, '×');
    rm.addEventListener('click', () => { delete obj[key][id]; commit(); redraw(); });
    head.appendChild(rm);
    row.appendChild(head);

    function recomputeExpected() {
        const c = spec.chance != null ? spec.chance : 100;
        const mn = spec.min != null ? spec.min : 1;
        const mx = spec.max != null ? spec.max : (spec.min != null ? spec.min : 1);
        const exp = (c / 100) * ((mn + mx) / 2);
        expected.textContent = '≈ ' + (Math.round(exp * 100) / 100) + ' / floor';
    }

    // chance slider
    if (spec.chance == null) spec.chance = 100;
    const chanceWrap = sliderRow('chance', spec, 'chance', {
        min: 0, max: 100, guaranteedAt: 100, suffix: '%', onInput: recomputeExpected,
        tip: 'Probability this entry spawns at all. 100% = guaranteed; below that it’s a per-floor roll.',
    });
    row.appendChild(chanceWrap);

    // count dual-range (min/max). Default both to 1 when absent.
    if (spec.min == null && spec.max == null) { /* leave unset, treated as 1/1 */ }
    const countObj = {
        get min() { return spec.min != null ? spec.min : 1; },
        set min(v) { spec.min = v; },
        get max() { return spec.max != null ? spec.max : (spec.min != null ? spec.min : 1); },
        set max(v) { spec.max = v; },
    };
    // Use a generous visual max; widen automatically for big counts.
    const visMax = Math.max(10, spec.max || 0);
    const countRow = el('div', { class: 'sub' },
        labelEl('count', 'How many to place when it spawns — a random value in this min–max range. Both unset = exactly 1.'),
        dualRange(countObj, 'min', 'max', { min: 0, max: visMax, onInput: () => { recomputeExpected(); } })
    );
    row.appendChild(countRow);
    recomputeExpected();
    return row;
}

/* =========================================================================
   win_conditions editor (array of strings or objects)
   ========================================================================= */
function winConditionsEditor(obj, key) {
    const wrap = el('div', { class: 'dynamic-list' });
    function arr() { if (!Array.isArray(obj[key])) obj[key] = []; return obj[key]; }
    function redraw() {
        wrap.innerHTML = '';
        arr().forEach((cond, i) => wrap.appendChild(condRow(cond, i, redraw, obj, key)));
        const add = el('button', { class: 'add-btn' }, '+ condition');
        add.addEventListener('click', () => { arr().push('killed:'); commit(); redraw(); });
        wrap.appendChild(add);
    }
    redraw();
    return wrap;
}

function condRow(cond, i, redraw, obj, key) {
    const isObj = cond && typeof cond === 'object';
    const row = el('div', { class: 'list-item' });
    const typeSel = el('select', { style: 'flex:0 0 110px;' });
    [['wearing','wearing:'],['holding','holding:'],['killed','killed:'],['collected','collected:'],['stat','stat compare']]
        .forEach(([v, l]) => typeSel.appendChild(el('option', { value: v }, l)));
    let curType = 'killed';
    if (isObj) curType = 'stat';
    else if (typeof cond === 'string') curType = cond.split(':')[0] || 'killed';
    typeSel.value = curType;
    typeSel.addEventListener('change', () => {
        const arr = obj[key];
        if (typeSel.value === 'stat') arr[i] = { actor: 'player', stat: 'health', op: '>=', value: 0 };
        else arr[i] = typeSel.value + ':';
        commit(); redraw();
    });
    row.appendChild(typeSel);

    if (curType === 'stat') {
        const a = el('input', { type: 'text', style: 'flex:0 0 90px;', title: 'Actor whose stat is compared (default: player).' });
        a.value = cond.actor || ''; a.addEventListener('input', () => { cond.actor = a.value || undefined; commit(); });
        RefFields.attach(a, 'actor');
        const s = el('input', { type: 'text', placeholder: 'stat', style: 'flex:0 0 80px;' });
        s.value = cond.stat || ''; s.addEventListener('input', () => { cond.stat = s.value; commit(); });
        const op = el('select', { style: 'flex:0 0 60px;' });
        ['>','>=','<','<=','==','!='].forEach(o => op.appendChild(el('option', { value: o }, o)));
        op.value = cond.op || '>='; op.addEventListener('change', () => { cond.op = op.value; commit(); });
        const v = el('input', { type: 'number', style: 'flex:0 0 70px;' });
        v.value = cond.value != null ? cond.value : 0; v.addEventListener('input', () => { cond.value = Number(v.value); commit(); });
        row.append(a, s, op, v);
    } else {
        // operand: actor id (killed) or item id (wearing/holding/collected)
        const operand = (typeof cond === 'string' ? cond.split(':')[1] : '') || '';
        const ids = curType === 'killed' ? state.mergedActorIds : state.mergedItemIds;
        const sel = el('select', {});
        sel.appendChild(el('option', { value: '' }, '— pick —'));
        for (const x of ids) sel.appendChild(el('option', { value: x }, x));
        if (operand && !ids.includes(operand)) sel.appendChild(el('option', { value: operand }, operand + ' (?)'));
        sel.value = operand;
        sel.addEventListener('change', () => { obj[key][i] = curType + ':' + sel.value; commit(); });
        row.appendChild(sel);
    }
    const rm = el('button', { class: 'remove-btn' }, '×');
    rm.addEventListener('click', () => { obj[key].splice(i, 1); commit(); redraw(); });
    row.appendChild(rm);
    return row;
}

/* =========================================================================
   Section helpers — including the floor inheritance/override toggle
   ========================================================================= */
// Build a <details> section. If we're on a floor and `inheritKey` is given,
// show an "override on this floor" toggle that adds/removes target[inheritKey].
//
// `opts.optional` makes the whole section switchable via a header toggle:
//   { isOn: bool, enable: fn, disable: fn }
// When off, the body is left empty (with a hint) and `active` is returned false
// so the caller skips populating it. enable/disable mutate the model + render.
// This coexists with the floor override-toggle (both can appear in the header).
function section(title, opts = {}) {
    const det = el('details', { class: 'section' });
    if (opts.open) det.setAttribute('open', '');
    const summary = el('summary', {});
    const summaryRow = el('div', { class: 'section-summary-row' }, el('span', { class: 'sec-title' }, title));
    summary.appendChild(summaryRow);
    det.appendChild(summary);
    const body = el('div', { class: 'section-body' });
    det.appendChild(body);
    let active = true;

    if (opts.optional) {
        const on = !!opts.optional.isOn;
        active = on;
        const toggle = el('label', { class: 'section-enable-toggle', title: 'Enable or disable this section. Disabling removes its settings.' });
        const cb = el('input', { type: 'checkbox' });
        cb.checked = on;
        cb.addEventListener('change', (e) => {
            e.stopPropagation();
            if (cb.checked) opts.optional.enable(); else opts.optional.disable();
            commit(); render();
        });
        toggle.append(cb, ' enabled');
        toggle.addEventListener('click', (e) => e.stopPropagation());
        summaryRow.appendChild(toggle);
        if (!on) {
            det.classList.add('section-disabled');
            if (opts.optional.hint !== false) {
                body.appendChild(el('div', { class: 'hint-inline' },
                    opts.optional.hint || 'Disabled — enable this section to configure it.'));
            }
        }
    }

    if (opts.inheritKey && isFloor()) {
        const target = currentTarget();
        const overridden = Object.prototype.hasOwnProperty.call(target, opts.inheritKey);
        const toggle = el('label', { class: 'override-toggle' });
        const cb = el('input', { type: 'checkbox' });
        cb.checked = overridden;
        cb.addEventListener('change', (e) => {
            e.stopPropagation();
            if (cb.checked) {
                // copy inherited value as the starting point for the override
                const inh = inheritedValue(opts.inheritKey);
                target[opts.inheritKey] = inh !== undefined
                    ? JSON.parse(JSON.stringify(inh))
                    : (opts.defaultValue !== undefined ? opts.defaultValue : {});
            } else {
                delete target[opts.inheritKey];
            }
            commit(); render();
        });
        toggle.append(cb, ' override on this floor');
        toggle.addEventListener('click', (e) => e.stopPropagation());
        summaryRow.appendChild(toggle);
        if (!overridden) {
            det.classList.add('inherited');
            const inh = inheritedValue(opts.inheritKey);
            summaryRow.appendChild(el('span', { class: 'inherit-badge' },
                inh !== undefined ? '(inherited from prototype)' : '(not set at prototype level)'));
        }
    }
    return { det, body, active };
}

function subTitle(t, tip) {
    const n = el('div', { class: 'sub-section-title' }, t);
    if (tip) n.setAttribute('title', tip);
    return n;
}

/* A collapsible sub-section: same look as subTitle(), but the body folds away.
   For blocks that are legitimately long — a biome's depth-ranged actor catalog can
   run to a dozen rows of two sliders each, which buries the sections under it.

   `countLabel` is shown in the summary so the block still reports its size while
   collapsed (an empty catalog shouldn't look identical to a full one).

   Open state is keyed by `stateKey` on a module-level map rather than on the model,
   so it survives render()'s full rebuild without leaking into the exported JSON. */
const _subSectionOpen = Object.create(null);

function collapsibleSubSection(title, stateKey, countLabel, tip, opts = {}) {
    const det = el('details', { class: 'sub-section sub-collapsible' });
    // Default closed for long blocks; the caller decides via opts.defaultOpen.
    const remembered = _subSectionOpen[stateKey];
    if (remembered !== undefined ? remembered : !!opts.defaultOpen) det.setAttribute('open', '');
    const summary = el('summary', { class: 'sub-section-title' }, title);
    if (countLabel) summary.appendChild(el('span', { class: 'sub-count' }, countLabel));
    if (tip) summary.setAttribute('title', tip);
    det.appendChild(summary);
    // Only record a toggle the USER caused. render() tears the old tree down with
    // innerHTML = '', and a <details> being discarded can fire `toggle` as it goes —
    // which would write `false` over the state the freshly-built node just read,
    // collapsing a sub-section the moment you change anything inside it that
    // re-renders. A detached node is never the user clicking.
    det.addEventListener('toggle', () => {
        if (!det.isConnected) return;
        _subSectionOpen[stateKey] = det.open;
    });
    const body = el('div', {});
    det.appendChild(body);
    return { det, body };
}

