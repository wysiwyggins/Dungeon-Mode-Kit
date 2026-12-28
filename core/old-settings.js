/**
 * Lighting settings, and conversion of settings from before `visibility`,
 * `"personality": "player"` and stat `thresholds`.
 *
 * `mechanics.visibility` replaced `darkness`, `player_auto_light` and a full
 * `ambient_light`; its `own_glow` and `light_sources` became `dark`, with the glow
 * (and `player_light_radius`) now the player actor's `glow`; an actor's `personality`
 * replaced its `controlled` and `pov` attributes; `machines` replaced
 * `mechanics.treasure_room`; a stat's `thresholds` replaced its
 * `warnings` and `condition_state`. The engine resolves either form as it loads. The
 * editors convert files as they open them (scripts/workspace.js,
 * scripts/prototype-source.js), so whatever they save is in the new form.
 */

export const VISIBILITIES = ['everything', 'in_view', 'dark'];
const OLD_DARK = ['own_glow', 'light_sources'];
/** The base player's `glow` in data/actors.json, which `own_glow` meant by default. */
const DEFAULT_GLOW = 6;
/** `personality` of an actor the person playing controls. Not an entry in personalities.json. */
export const PLAYER_PERSONALITY = 'player';

// Full ambient light is `in_view`, so on a dark level the dimness stops short of it.
const MAX_DIM_LIGHT = 0.95;

/**
 * The player's glow as one mechanics block used to set it: 0 for none, undefined if
 * it doesn't say.
 */
export function oldPlayerGlow(mechanics) {
    if (!mechanics) return undefined;
    const { visibility, player_auto_light: autoLight, player_light_radius: radius } = mechanics;
    if (visibility === 'light_sources' || (visibility === undefined && autoLight === false)) return 0;
    if (visibility === 'own_glow' || (visibility === undefined && autoLight)) return radius ?? DEFAULT_GLOW;
    return radius;
}

/**
 * What the mechanics blocks amount to, each layered over the ones before it:
 * prototype, then biome, then floor.
 */
function foldVisibility(layers) {
    let dark = true;
    let inView = false;
    let ambient = 0;
    for (const m of layers) {
        if (!m) continue;
        if (m.ambient_light != null) ambient = m.ambient_light;
        if (VISIBILITIES.includes(m.visibility) || OLD_DARK.includes(m.visibility)) {
            dark = m.visibility !== 'everything';
            inView = m.visibility === 'in_view';
            ambient = Math.min(ambient, MAX_DIM_LIGHT);
        } else if (m.darkness != null) {
            dark = !!m.darkness;
        }
    }
    const visibility = !dark ? 'everything'
        : inView || ambient >= 1 ? 'in_view' : 'dark';
    return { visibility, ambient };
}

/**
 * Merge a floor's mechanics and settle its lighting: the result always has a valid
 * `visibility`, and an `ambient_light` that agrees with it. `player_glow` is set only
 * where a biome or floor uses an old setting to change the player's glow; the
 * prototype's own is on the player actor (convertActors).
 * @param {...Object} layers - Prototype, biome and floor mechanics, in that order
 * @returns {Object}
 */
export function resolveMechanics(...layers) {
    const { darkness, player_auto_light, player_light_radius, ...merged } = Object.assign({}, ...layers);
    const { visibility, ambient } = foldVisibility(layers);
    const glow = layers.slice(1).map(oldPlayerGlow).filter(g => g !== undefined).pop();
    return {
        ...merged, visibility, ambient_light: visibility === 'in_view' ? 1 : ambient,
        ...(glow !== undefined ? { player_glow: glow } : {}),
    };
}

/**
 * A prototype's, biome's or floor's `machines`, reading the `mechanics.treasure_room`
 * percentage it replaced where that's all there is. Undefined if it sets neither.
 */
export function machinesOf(layer) {
    const chance = layer?.mechanics?.treasure_room;
    if (layer?.machines !== undefined || chance == null) return layer?.machines;
    return { chance, count: 1, from: [{ id: 'locked_vault' }] };
}

/** A copy of one mechanics block in the new form. `under` are the blocks it's layered over. */
function convertMechanics(mechanics, under = []) {
    if (!mechanics || typeof mechanics !== 'object') return mechanics;
    const { darkness, player_auto_light, player_light_radius, ...out } = mechanics;
    // The prototype's own glow moves to the player actor. A biome or floor that
    // changes it has no other way to say so, and keeps the old setting.
    const glow = oldPlayerGlow(mechanics);
    if (under.length > 0 && glow !== undefined && glow !== (oldPlayerGlow(under[0]) ?? DEFAULT_GLOW)) return mechanics;
    if (out.visibility !== undefined) {
        if (OLD_DARK.includes(out.visibility)) out.visibility = 'dark';
        return out;
    }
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

/**
 * A prototype's actors (or types) in the new form.
 * @param {Object} actors
 * @param {number} [glow] - oldPlayerGlow() of the prototype they belong to: given to
 *   its player actors, unless they set their own
 */
export function convertActors(actors, glow) {
    const out = mapValues(actors, convertActor);
    if (glow === undefined) return out;
    // Only the base player starts out with a glow, so only it needs one taken away.
    if (!out.player && glow !== DEFAULT_GLOW) out.player = {};
    for (const [id, def] of Object.entries(out)) {
        const needsGlow = id === 'player' ? glow !== DEFAULT_GLOW : glow > 0 && def?.personality === PLAYER_PERSONALITY;
        if (needsGlow && def.attributes?.glow === undefined) {
            out[id] = { ...def, attributes: { ...def.attributes, glow } };
        }
    }
    return out;
}

/** Whether a prototype sets its player's glow the old way, so both its files need converting. */
export function hasOldGlow(config) {
    return oldPlayerGlow(config?.mechanics) !== undefined;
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
    if (file === 'actors.json') return convertActors(data, oldPlayerGlow((await readPrototype())?.mechanics));
    if (file === 'types.json') return convertActors(data);
    if (file === 'biomes.json') {
        const under = [(await readPrototype())?.mechanics];
        return mapValues(data, biome => (biome?.mechanics
            ? { ...biome, mechanics: convertMechanics(biome.mechanics, under) } : biome));
    }
    return data;
}
