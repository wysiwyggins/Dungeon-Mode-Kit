/**
 * Lighting settings, and conversion of settings from before `visibility`,
 * `"personality": "player"` and stat `thresholds`.
 *
 * `mechanics.visibility` replaced `darkness`, `player_auto_light` and a full
 * `ambient_light`; an actor's `personality` replaced its `controlled` and `pov`
 * attributes; a stat's `thresholds` replaced its `warnings` and `condition_state`.
 * The engine resolves either form as it loads. The editors convert
 * files as they open them (scripts/workspace.js, scripts/prototype-source.js), so
 * whatever they save is in the new form.
 */

export const VISIBILITIES = ['everything', 'in_view', 'own_glow', 'light_sources'];
/** `personality` of an actor the person playing controls. Not an entry in personalities.json. */
export const PLAYER_PERSONALITY = 'player';

// Full ambient light is `in_view`, so on a dark level the dimness stops short of it.
const MAX_DIM_LIGHT = 0.95;

/**
 * What the mechanics blocks amount to, each layered over the ones before it:
 * prototype, then biome, then floor.
 */
function foldVisibility(layers) {
    let dark = true;
    let glows = true;
    let inView = false;
    let ambient = 0;
    for (const m of layers) {
        if (!m) continue;
        if (m.ambient_light != null) ambient = m.ambient_light;
        if (VISIBILITIES.includes(m.visibility)) {
            dark = m.visibility !== 'everything';
            glows = m.visibility === 'own_glow';
            inView = m.visibility === 'in_view';
            ambient = Math.min(ambient, MAX_DIM_LIGHT);
        } else {
            if (m.darkness != null) dark = !!m.darkness;
            if (m.player_auto_light != null) glows = m.player_auto_light !== false;
        }
    }
    const visibility = !dark ? 'everything'
        : inView || ambient >= 1 ? 'in_view'
        : glows ? 'own_glow' : 'light_sources';
    return { visibility, ambient };
}

/**
 * Merge a floor's mechanics and settle its lighting: the result always has a valid
 * `visibility`, and an `ambient_light` that agrees with it.
 * @param {...Object} layers - Prototype, biome and floor mechanics, in that order
 * @returns {Object}
 */
export function resolveMechanics(...layers) {
    const { darkness, player_auto_light, ...merged } = Object.assign({}, ...layers);
    const { visibility, ambient } = foldVisibility(layers);
    return { ...merged, visibility, ambient_light: visibility === 'in_view' ? 1 : ambient };
}

/** A copy of one mechanics block in the new form. `under` are the blocks it's layered over. */
function convertMechanics(mechanics, under = []) {
    if (!mechanics || typeof mechanics !== 'object') return mechanics;
    const { darkness, player_auto_light, ...out } = mechanics;
    if (out.visibility !== undefined) return out;
    // A dim layer over one lit by a full ambient_light used to turn that off.
    const undoesFull = out.ambient_light < 1
        && under.some(m => m && m.visibility === undefined && m.ambient_light >= 1);
    if (darkness == null && player_auto_light == null && !(out.ambient_light >= 1) && !undoesFull) return out;
    out.visibility = foldVisibility([...under, mechanics]).visibility;
    if (out.ambient_light >= 1) delete out.ambient_light;
    return out;
}

function convertPrototypeConfig(config) {
    const out = { ...config };
    if (config.mechanics) out.mechanics = convertMechanics(config.mechanics);
    if (config.levels && typeof config.levels === 'object') {
        const convertFloor = floor => (floor?.mechanics
            ? { ...floor, mechanics: convertMechanics(floor.mechanics, [config.mechanics]) } : floor);
        out.levels = Array.isArray(config.levels) ? config.levels.map(convertFloor) : mapValues(config.levels, convertFloor);
    }
    return out;
}

/** An actor (or actor type) with `controlled` and `pov` folded into `personality`. */
function convertActor(def, id) {
    // An item type's stats keep their warnings (engine/item.js).
    if (def?.stats && def.domain !== 'item') def = { ...def, stats: convertStats(def.stats) };
    const attributes = def?.attributes;
    if (!attributes || !('controlled' in attributes || 'pov' in attributes)) return def;
    const { controlled, pov, ...rest } = attributes;
    const out = { ...def, attributes: rest };
    if (controlled) out.personality = PLAYER_PERSONALITY;
    // The base player is controlled, so one that isn't has to say so.
    else if (controlled === false && id === 'player' && !def.personality) out.personality = null;
    return out;
}

/** An actor's stats with `warnings` and `condition_state` folded into `thresholds`. */
export function convertStats(stats) {
    return mapValues(stats, stat => {
        if (!stat || typeof stat !== 'object' || !(stat.warnings || stat.condition_state)) return stat;
        const { warnings, condition_state: condition, ...out } = stat;
        const levels = [...(stat.thresholds || [])];
        for (const { threshold, message } of warnings || []) levels.push({ below: threshold, message });
        if (condition) {
            const same = levels.find(level => level.below === condition.threshold && !level.state);
            if (same) same.state = condition.state;
            else levels.push({ below: condition.threshold, state: condition.state });
        }
        return { ...out, thresholds: levels };
    });
}

function mapValues(object, fn) {
    return Object.fromEntries(Object.entries(object || {}).map(([key, value]) => [key, fn(value, key)]));
}

export function convertActors(actors) {
    return mapValues(actors, convertActor);
}

/**
 * Convert one of a prototype's files to the new form. Files it has nothing to do
 * with, and settings already in the new form, come back as they were.
 * @param {string} file - e.g. 'actors.json'
 * @param {*} data - The parsed file
 * @param {Function} readPrototype - async () => the prototype.json as stored; a biome's
 *   settings are layered over it
 */
export async function convertFile(file, data, readPrototype) {
    if (!data || typeof data !== 'object') return data;
    if (file === 'prototype.json') return convertPrototypeConfig(data);
    if (file === 'actors.json' || file === 'types.json') return convertActors(data);
    if (file === 'biomes.json') {
        const under = [(await readPrototype())?.mechanics];
        return mapValues(data, biome => (biome?.mechanics
            ? { ...biome, mechanics: convertMechanics(biome.mechanics, under) } : biome));
    }
    return data;
}
