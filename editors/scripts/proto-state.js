/* =========================================================================
   proto-state.js — state, data loading, actor introspection, model helpers
   -------------------------------------------------------------------------
   Extracted from prototype-editor.html. These files are plain <script> src
   includes (no bundler) and share one global scope; load order matters:
   editor-constants -> workspace -> proto-state -> proto-widgets ->
   biome-sections -> proto-sections -> proto-guided -> proto-workspace -> proto-render. The final file calls init(). Do not wrap in
   IIFEs — cross-file references rely on the shared top-level scope.

   Shared engine vocabulary (CATEGORY_KEYS, GEN_TYPES, DECORATION_PATTERNS)
   lives in editor-constants.js, loaded first by both editors.
   ========================================================================= */
"use strict";

/* =========================================================================
   State
   ========================================================================= */
const state = {
    proto: null,          // the live prototype object (source of truth)
    baseActors: {},
    baseItems: {},
    protoActors: {},
    protoItems: {},
    mergedActorIds: [],   // sorted ids for dropdowns
    mergedActors: {},     // id -> actor def (proto override base), for attribute lookups
    mergedItemIds: [],
    baseEntities: {},     // data/entities.json
    mergedEntityIds: [],  // sorted ids for the decorations dropdown
    baseBiomes: {},       // data/biomes.json — the default library
    protoBiomes: {},      // prototypes/<name>/biomes.json — this prototype's own
    baseMachines: {},     // data/machines.json
    protoMachines: {},
    mergedMachines: {},   // for the Machines section (machine-widgets.js)
    protoName: '',        // name of the open workspace = the prototype's folder name ('' when none)
    savedText: '',        // serialized prototype.json as last read/written (dirty check)
    prototypeNames: [],   // server prototypes, from data/prototypes.json (no directory listing over http)
    soundIds: [],
    poolItemIds: new Set(),// item ids that have random_type (category pools)
    activeFloor: 'proto', // 'proto' or a 1-based floor number (see currentTarget)
    mapFiles: new Map(),  // the workspace's .tmj files -> { width, height } (proto-maps.js)
};

/* =========================================================================
   Data loading
   ========================================================================= */
async function fetchJSON(url) {
    try {
        const r = await fetch(url);
        if (!r.ok) return {};
        const text = await r.text();
        if (!text.trim()) return {};
        return JSON.parse(text);
    } catch { return {}; }
}

async function loadBaseData() {
    const [actors, items, sounds, biomes, protoIndex, types, entities, tiles, machines] = await Promise.all([
        fetchJSON('../data/actors.json'),
        fetchJSON('../data/items.json'),
        fetchJSON('../data/sounds.json'),
        fetchJSON('../data/biomes.json'),
        fetchJSON('../data/prototypes.json'),
        fetchJSON('../data/types.json'),
        fetchJSON('../data/entities.json'),
        fetchJSON('../data/static-tiles.json'),
        fetchJSON('../data/machines.json'),
    ]);
    state.baseMachines = machines;
    state.baseActors = actors;
    state.baseItems = items;
    state.baseBiomes = biomes;
    state.baseTypes = types;
    state.baseEntities = entities;
    state.prototypeNames = Array.isArray(protoIndex.prototypes) ? protoIndex.prototypes : [];
    state.soundIds = Object.keys(sounds.sprite || {}).sort();
    state.poolItemIds = collectPoolItemIds(items, types);
    // Tile names for the default_floor picker. The picker itself loads the
    // spritesheet separately (TilePicker.load); this is for name lookups.
    state.tileMap = tiles.tiles || {};
    state.tileNames = Object.keys(state.tileMap).sort();
}

/* Open workspace `name` (see scripts/workspace.js) and load its prototype into
   the editor. prototype.json is this editor's to write; actors/items/biomes are
   read for the dropdowns. An empty name closes the workspace and shows the
   empty hint. */
async function loadWorkspace(name) {
    if (!name) {
        Workspace.close();
        Workspace.setCurrent('');
        state.proto = null;
        state.protoName = '';
        state.savedText = '';
        state.protoActors = {}; state.protoItems = {}; state.protoBiomes = {}; state.protoMachines = {};
        state.mapFiles = new Map();
        rebuildMergedIds();
        showEmptyHint(true);
        return;
    }
    await Workspace.open(name);
    const [cfg, protoActors, protoItems, protoBiomes, protoMachines] = await Promise.all([
        Workspace.readJSON('prototype.json', null),
        Workspace.readJSON('actors.json'),
        Workspace.readJSON('items.json'),
        Workspace.readJSON('biomes.json'),
        Workspace.readJSON('machines.json'),
    ]);
    state.proto = cfg || blankPrototype();
    state.protoActors = protoActors;
    state.protoItems = protoItems;
    state.protoBiomes = protoBiomes;
    state.protoMachines = protoMachines;
    state.protoName = name;
    await refreshMapFiles();
    rebuildMergedIds();
    state.activeFloor = 'proto';
    showEmptyHint(false);
    render();
    // Opening must not write: only a later edit (serialized text differs) saves.
    // Taken after render() in case a section normalizes the model while building.
    state.savedText = cfg ? JSON.stringify(serialize(), null, 2) : '';
}

/* Re-read the shared files another editor may have changed, keeping the form
   where it is. */
async function reloadWorkspaceData() {
    if (!state.protoName) return;
    const [protoActors, protoItems, protoBiomes, protoMachines] = await Promise.all([
        Workspace.readJSON('actors.json'),
        Workspace.readJSON('items.json'),
        Workspace.readJSON('biomes.json'),
        Workspace.readJSON('machines.json'),
    ]);
    Object.assign(state, { protoActors, protoItems, protoBiomes, protoMachines });
    rebuildMergedIds();
    render();
}

function showEmptyHint(show) {
    document.getElementById('empty-hint').classList.toggle('hidden', !show);
    document.getElementById('form-sections').classList.toggle('hidden', show);
    if (show) {
        document.getElementById('form-sections').replaceChildren();
        document.getElementById('floor-tabs').replaceChildren();
        document.getElementById('floor-hint').textContent = '';
        document.getElementById('json-output').value = '';
        document.getElementById('output-key').textContent = '';
    }
}

function rebuildMergedIds() {
    // Merge actor defs (proto overrides base) so we can read attributes, not just
    // ids — the switch-puzzle UI filters/introspects by attribute.
    state.mergedActors = { ...state.baseActors, ...state.protoActors };
    state.mergedActorIds = [...new Set([
        ...Object.keys(state.baseActors),
        ...Object.keys(state.protoActors),
    ])].sort();
    // Item types are spawnable names too — "potion" means "roll a potion" — so
    // they belong in the dropdowns alongside concrete ids.
    state.mergedItemIds = [...new Set([
        ...Object.keys(state.baseItems),
        ...Object.keys(state.protoItems),
        ...state.poolItemIds,
    ])].sort();
    state.mergedMachines = { ...state.baseMachines, ...state.protoMachines };
    // Entities are global: there is no per-prototype entities.json to merge in.
    state.mergedEntityIds = Object.keys(state.baseEntities || {}).sort();
}

/* ---- Biome library ----
   Biomes are not authored in prototype.json. They come from data/biomes.json,
   optionally overridden/extended per prototype by prototypes/<name>/biomes.json —
   the same global-then-prototype merge the engine does in Prototype.loadAssets().
   The prototype editor only SELECTS names from this merged set in its floor plan;
   authoring happens in the biome editor. */
function mergedBiomes() {
    return { ...state.baseBiomes, ...state.protoBiomes };
}
function mergedBiomeNames() {
    return Object.keys(mergedBiomes()).sort();
}
// Where a biome name came from, for labelling the floor-plan dropdown.
function biomeSource(name) {
    if (state.protoBiomes && state.protoBiomes[name]) return 'prototype';
    if (state.baseBiomes && state.baseBiomes[name]) return 'default';
    return null;
}

/* A biome's creatures as random_actors entries. A biome makes a few weighted picks
   a floor where random_actors rolls every row, so each row's chance is its share
   of the expected picks. Floor ranges have no counterpart here and are dropped, as
   are ids this prototype has no actor for. */
function biomeSpawnTable(biome, knownIds) {
    const rows = (biome?.actors || []).filter(row => knownIds.includes(row.id));
    const budget = biome?.actor_budget || {};
    const expectedPicks = (budget.base || 0) + (budget.max_extra || 0) * (budget.extra_chance || 0) / 100;
    const totalFreq = rows.reduce((sum, row) => sum + (row.freq ?? 1), 0) || 1;
    const table = {};
    for (const row of rows) {
        if (table[row.id]) continue;
        const percent = expectedPicks * (row.freq ?? 1) / totalFreq * 100;
        const chance = Math.min(100, Math.max(5, Math.round(percent / 5) * 5));
        const [min, max = min] = Array.isArray(row.count) ? row.count : [1];
        table[row.id] = { chance, min, max };
    }
    return table;
}

/* ---- Actor attribute introspection (for the switch-puzzle UI) ---- */
// Attributes live under def.attributes in actors.json, plus any inherited from its type.
function actorAttrs(id) {
    return resolvedActorAttrs(state.mergedActors[id], state.baseTypes);
}
function actorHasAttr(id, attr) {
    return !!actorAttrs(id)[attr];
}
// Actor ids that are creatures: anything sentient but the player.
function creatureActorIds() {
    return state.mergedActorIds.filter(id => id !== 'player' && actorHasAttr(id, 'sentient'));
}
// Creatures worth rolling at random: not a chain's body segment (its head spawns
// it) nor something short-lived that another creature summons.
function randomCreatureIds() {
    const segments = new Set(state.mergedActorIds.map(id => actorAttrs(id).chain_segment_type));
    return creatureActorIds().filter(id =>
        !segments.has(id) && !state.mergedActors[id].lifetime && state.mergedActors[id].personality !== 'player');
}
// Items worth rolling at random: actual items of the usual treasure categories.
function randomItemIds() {
    return Object.entries({ ...state.baseItems, ...state.protoItems })
        .filter(([, def]) => CATEGORY_KEYS.includes(def?.type)).map(([id]) => id);
}
// Actor ids that can act as a switch (the thing the player interacts with).
function switchActorIds() {
    return state.mergedActorIds.filter(id => actorHasAttr(id, 'switchable'));
}
// Actor ids that can be a switch target (respond to the switch).
function targetActorIds() {
    return state.mergedActorIds.filter(id => actorHasAttr(id, 'openable') || actorHasAttr(id, 'switchable'));
}
// Actor ids a generator can use as its wall fill (map_generator.options.wall_types).
// Keyed off the `terrain` type rather than an attribute: solidity can't be tested
// here because the Actor constructor defaults `solid` true, so `wall` itself never
// declares it. terrain is the engine's own word for this set — "built and grown
// scenery — walls, columns, statues" (data/types.json).
function wallActorIds() {
    return state.mergedActorIds.filter(id => state.mergedActors[id]?.type === 'terrain');
}

// Actor ids a generator can pour into a blob (map_generator.options.lakes.types).
// There is no blob type in types.json the way `terrain` covers walls, so this is an
// attribute filter: non-solid actors that paint a tile. That admits a few odd but
// legal choices (fire, collapsing_floor) and misses deep_water/deep_sewage, which
// carry no paint_tile — blobTypesEditor keeps any hand-authored id selectable.
function blobActorIds() {
    return state.mergedActorIds.filter(id => {
        const attrs = actorAttrs(id);
        return attrs.solid === false && !!attrs.paint_tile;
    });
}
// Actor ids a decoration row may scatter: non-solid only, since the engine skips
// solid decoration actors so dressing never walls off a corridor.
function decorActorIds() {
    return state.mergedActorIds.filter(id => actorAttrs(id).solid === false);
}
// How a switch actor behaves, derived from its own attributes (one_shot vs
// repeatable). This is defined on the actor, not the puzzle pattern.
function switchModeLabel(id) {
    if (!id || !actorHasAttr(id, 'switchable')) return '';
    return actorHasAttr(id, 'one_shot') ? 'activates once' : 'toggleable';
}
// Boolean-ish attributes of a target actor that a switch could flip.
function targetToggleableAttrs(id) {
    const attrs = actorAttrs(id);
    const candidates = ['open', 'locked', 'solid', 'opaque', 'toggled', 'visible', 'switchable'];
    const present = candidates.filter(k => k in attrs);
    // Always offer the common ones even if the actor doesn't declare them yet.
    for (const k of ['open', 'locked', 'solid']) if (!present.includes(k)) present.push(k);
    return present;
}

function blankPrototype() {
    return {
        name: 'New Prototype',
        description: '',
        turn_speed: 50,
        mechanics: { visibility: 'dark', fog_of_war: true },
    };
}

/* =========================================================================
   Model helpers — current editing target (proto-level or a floor)
   ========================================================================= */
// Returns the object currently being edited (the prototype root or a floor).
// state.activeFloor is 'proto' or a 1-based floor NUMBER. Floor overrides live
// in `levels`, which may be a dense array (legacy) or a sparse object keyed by
// floor number (biome prototypes). The entry is created lazily on first edit.
function currentTarget() {
    if (state.activeFloor === 'proto') return state.proto;
    return floorOverride(state.activeFloor, true);
}
function isFloor() { return state.activeFloor !== 'proto'; }

// Get (or optionally create) the override object for a 1-based floor number,
// supporting both the array and sparse-object forms of `levels`.
function floorOverride(floorNum, create = false) {
    const p = state.proto;
    if (Array.isArray(p.levels)) {
        if (create && !p.levels[floorNum - 1]) p.levels[floorNum - 1] = { win_conditions: [] };
        return p.levels[floorNum - 1] || {};
    }
    // sparse object form (or none yet)
    const key = String(floorNum);
    if (!p.levels) { if (!create) return {}; p.levels = {}; }
    if (create && !p.levels[key]) p.levels[key] = { win_conditions: [] };
    return p.levels[key] || {};
}

// Total floors for the editor — mirrors the engine's getTotalFloors().
function totalFloors() {
    const p = state.proto;
    if (!p) return 1;
    if (p.floors != null) return p.floors;
    if (Array.isArray(p.levels)) return p.levels.length;
    return 1;
}

// Inherited value for a floor field = the prototype-level value (or undefined).
function inheritedValue(key) {
    return state.proto ? state.proto[key] : undefined;
}

