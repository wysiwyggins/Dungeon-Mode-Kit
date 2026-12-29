/**
 * EntityManager methods for the puzzles in machines (data/machines.json): what's in
 * the way of a prize (`obstacle`), what happens when it's taken (`on_take`) or a
 * plate is stepped on (`on_step`), and the room's `dressing`.
 *
 * _layOutPuzzle runs while a room is being chosen and only picks tiles; the _build
 * methods put actors on them. Whatever happens later is an actor that changes when
 * fired (`becomes` and `fuse` in engine/actor/machine-parts.js).
 */

import { ALL_DIRS, CARDINAL_DIRS, randomElement } from '../../core/util.js';
import { rollCount } from './machines.js';
import { tileKey } from './machine-layout.js';

const OBSTACLES = ['moat', 'pits', 'barricade', 'traps', 'pools'];

/** What each `do` tells the player as it starts, unless the entry has its own `message`. */
const EFFECTS = {
    release: 'Something stirs!',
    vent: 'You hear a hiss from below the floor.',
    collapse: 'The floor begins to crumble!',
    flood: 'Water comes pouring in!',
    seal: 'The way out slams shut!',
    bridge: 'Stone grinds on stone, and a way back appears.',
};

/** Where `release` keeps its creatures until then: what they break out of, one after another. */
const HIDING_PLACES = {
    statue: { actor: 'statue', solid: true, message: 'A statue bursts apart!' },
    grave: { actor: 'grave', solid: false, message: 'A grave breaks open!' },
};

/** What raises the path over a moat, by `raised_by`. */
const PATH_RAISERS = ['lever', 'hidden_lever'];

export const EntityManagerMachinePuzzles = {
    /** What's wrong with a machine's kinds of obstacle and effect, or null. */
    _unknownPuzzlePart(def) {
        const obstacle = [].concat(def.obstacle ?? []).find(o => !OBSTACLES.includes(o.kind));
        if (obstacle) return `unknown obstacle kind "${obstacle.kind}"`;
        const moat = [].concat(def.obstacle ?? []).find(o => o.raised_by);
        if (moat && !PATH_RAISERS.includes(moat.raised_by)) return `unknown raised_by "${moat.raised_by}"`;
        if (moat && !moat.bridged) return '"raised_by" needs "bridged", the path it raises';
        const effects = [...(def.on_take ?? []), ...(def.on_step ?? [])];
        const effect = effects.find(e => !EFFECTS[e.do]);
        if (effect) return `unknown effect "${effect.do}"`;
        if (def.entrance && effects.some(e => e.do === 'seal')) return '"seal" needs an open doorway, so no entrance';
        if (!def.prizes?.length) {
            const lost = [].concat(def.obstacle ?? []).find(o => o.kind === 'moat' || o.kind === 'barricade' || o.near === 'prize')?.kind
                ?? effects.find(e => e.do === 'collapse' || e.near === 'prize')?.do;
            if (lost) return `"${lost}" needs a prize`;
            if (def.guardians?.some(row => row.near === 'prize')) return 'its guardians are near a prize it doesn\'t have';
        }
        return null;
    },

    /**
     * Pick tiles for the obstacles, and for effects that need something solid in the
     * room. Kept in `layout.spots`, by the entry of the machine they belong to.
     * @returns {boolean} False if the room can't hold them
     */
    _layOutPuzzle(def, layout) {
        layout.spots = new Map();
        const obstacles = [].concat(def.obstacle ?? []);
        const inOrder = [...obstacles].sort((a, b) => OBSTACLES.indexOf(a.kind) - OBSTACLES.indexOf(b.kind));
        for (const obstacle of inOrder) {
            let spots = null;
            if (obstacle.kind === 'moat') spots = layout.digMoat({ winding: obstacle.bridged === 'winding' });
            else if (obstacle.kind === 'barricade') spots = layout.ringPrize();
            if (['moat', 'barricade'].includes(obstacle.kind) && !spots) return false;
            if (obstacle.kind === 'pits') {
                const want = Math.round(layout.interior.length * (obstacle.cover ?? 35) / 100);
                spots = layout.take(want, { solid: true });
            }
            if (obstacle.kind === 'pools') {
                spots = Array.from({ length: rollCount(obstacle.count) }, () => layout.pool(rollCount(obstacle.size, 5)))
                    .filter(pool => pool.length > 0);
                if (spots.length === 0) return false;
            }
            layout.spots.set(obstacle, spots);
        }

        if (def.prizes?.some(prize => prize.release === 'throw_plate')) {
            layout.pit = layout.islandInPit();
            if (!layout.pit) return false;
        }
        for (const effect of [...(def.on_take ?? []), ...(def.on_step ?? [])]) {
            if (effect.do !== 'release' || !HIDING_PLACES[effect.from]) continue;
            const tiles = layout.take(rollCount(effect.count), { solid: HIDING_PLACES[effect.from].solid });
            if (tiles.length === 0) return false;
            layout.spots.set(effect, tiles);
        }
        return true;
    },

    // ------------------------------------------------------------------
    // Obstacles
    // ------------------------------------------------------------------

    _buildObstacles(plan, ground) {
        const { layout, name } = plan;
        for (const obstacle of [].concat(plan.def.obstacle ?? [])) {
            const spots = layout.spots.get(obstacle);
            const map = this.engine.mapManager;
            if (obstacle.kind === 'moat') {
                plan.moat = { ...spots, isPit: obstacle.actor === 'pit' };
                if (obstacle.raised_by && this._buildRaisedPath(obstacle, plan, ground)) {
                    // Nothing else to do until it rises.
                } else if (plan.moat.isPit) {
                    // A winding way across is solid ground; a straight one is a rope bridge.
                    const isWinding = obstacle.bridged === 'winding';
                    map.digMachinePit(isWinding ? spots.moat.filter(t => !spots.path.includes(t)) : spots.moat);
                    if (isWinding) map.closeToSpawns(new Set(spots.path.map(tileKey)));
                    else if (obstacle.bridged) for (const t of spots.path) this._addMachineActor('rope_bridge', t);
                } else {
                    const liquid = obstacle.bridged ? spots.moat.filter(t => !spots.path.includes(t)) : spots.moat;
                    map.closeToSpawns(new Set(spots.moat.map(tileKey)));
                    // The liquid itself drains away if there's a bridge to come.
                    const drains = plan.def.on_take?.some(effect => effect.do === 'bridge');
                    const fires = drains ? { machine_id: `${name}_take`, becomes: 'nothing' } : {};
                    for (const t of liquid) this._addMachineActor(obstacle.actor, t, fires);
                }
            } else if (obstacle.kind === 'pits') {
                map.digMachinePit(spots);
                for (const t of spots) this._addMachineActor('collapsing_floor', t);
            } else if (obstacle.kind === 'barricade') {
                for (const t of spots) this._addMachineActor('wooden_barricade', t);
            } else if (obstacle.kind === 'pools') {
                map.closeToSpawns(new Set(spots.flat().map(tileKey)));
                for (const pool of spots) {
                    for (const t of pool) this._addMachineActor(obstacle.actor ?? 'deep_water', t);
                    if (obstacle.creature) this._addMachineActor(this._pickCreature(obstacle.creature, plan), randomElement(pool));
                }
            } else if (obstacle.kind === 'traps') {
                this._buildTraps(obstacle, plan);
            }
            if (obstacle.provides) this._provide(obstacle.provides, ground);
        }
    },

    /**
     * A moat whose way across comes up from the door's side, a tile a round, when a
     * lever is pulled. It's in the room's own walls if it's hidden, and if not, near
     * the door outside.
     * @returns {boolean} False if there's nowhere for a lever, so the path has to be there already
     */
    _buildRaisedPath(obstacle, plan, ground) {
        const { layout, moat, name, inside } = plan;
        const link = { machine_id: `${name}_path` };
        const hidden = obstacle.raised_by === 'hidden_lever'
            && this._hideLeverInWall(layout.around(inside), null, link);
        const lever = hidden || this._placeLever(ground, link, this._groundNearDoor(plan, ground, 12))
            || this._placeLever(ground, link);
        if (!lever) return false;
        lever.data = { ...lever.data, switch_message: 'You pull [name], and something heavy begins to rise.' };

        const map = this.engine.mapManager;
        const path = new Set(moat.path.map(tileKey));
        const steps = layout.stepsFrom(layout.around(inside), new Set([...layout.around(inside).map(tileKey), ...path]));
        const rises = (t) => ({ ...link, fuse: steps.get(tileKey(t)) ?? 1 });
        if (moat.isPit) {
            map.digMachinePit(moat.moat);
            const becomes = obstacle.bridged === 'winding' ? 'false_floor' : 'rope_bridge';
            for (const t of moat.path) this._addMachineActor('machine_marker', t, { ...rises(t), becomes });
        } else {
            map.closeToSpawns(new Set(moat.moat.map(tileKey)));
            for (const t of moat.moat) {
                this._addMachineActor(obstacle.actor, t, path.has(tileKey(t)) ? { ...rises(t), becomes: 'nothing' } : {});
            }
        }
        return true;
    },

    /** Plates, hidden unless `hidden` is false, each firing a hidden vent close by. */
    _buildTraps(obstacle, plan) {
        const { layout, name } = plan;
        // A machine can have several rows of traps, and every trap needs a link of its own.
        const row = [].concat(plan.def.obstacle).indexOf(obstacle);
        const isNearPrize = obstacle.near === 'prize';
        const count = rollCount(obstacle.count);
        // The vent goes as close to the prize as it can, to reach what surrounds it.
        const aim = isNearPrize ? layout.take(count, { from: layout.around(layout.prizes[0], 2) }) : [];
        const plates = isNearPrize ? aim.map(vent => layout.take(1, { from: layout.around(vent, 3) })[0]).filter(Boolean)
            : layout.take(count);
        plates.forEach((plate, i) => {
            const link = { machine_id: `${name}_trap_${row}_${i}` };
            const near = layout.around(plate, 2).filter(t => t !== plate && t !== plan.inside);
            const vent = isNearPrize ? aim[i] : layout.take(1, { from: near })[0];
            if (!vent) return;
            this._addMachineActor('pressure_plate', plate,
                { ...link, hidden: obstacle.hidden !== false, trap: true, one_shot: false });
            this._addMachineActor(randomElement([].concat(obstacle.vent)), vent, link);
        });
    },

    // ------------------------------------------------------------------
    // What happens when the prize is taken, or a plate stepped on
    // ------------------------------------------------------------------

    _effectMessage(effects) {
        const said = effects.find(effect => effect.message) ?? effects[0];
        return said.message ?? EFFECTS[said.do];
    },

    _buildEffects(plan) {
        const { def, layout, name } = plan;
        for (const effect of def.on_take ?? []) this._buildEffect(effect, plan, `${name}_take`);
        if (!def.on_step) return;
        const [tile] = layout.take(1);
        if (tile) {
            const plate = this._addMachineActor('pressure_plate', tile, { machine_id: `${name}_step`, trap: true });
            plate.data = { ...plate.data, switch_message: this._effectMessage(def.on_step) };
        }
        for (const effect of def.on_step) this._buildEffect(effect, plan, `${name}_step`);
    },

    _buildEffect(effect, plan, machineId) {
        const { layout, moat, door } = plan;
        const link = { machine_id: machineId, ...(effect.delay ? { fuse: effect.delay } : {}) };
        const mark = (tile, becomes, fuse) => this._addMachineActor('machine_marker', tile,
            { ...link, becomes, ...(fuse ? { fuse } : {}) });

        switch (effect.do) {
            case 'release':
                this._buildRelease(effect, plan, link, mark);
                break;
            case 'vent': {
                const near = effect.near === 'door' ? plan.inside : effect.near === 'prize' ? layout.prizes[0] : null;
                const from = near ? layout.around(near, 3) : undefined;
                for (const t of layout.take(rollCount(effect.count), { from })) this._addMachineActor(effect.actor, t, link);
                break;
            }
            case 'collapse': {
                // Furthest from the door first, always just behind someone running for it.
                const steps = (t) => layout.steps.get(tileKey(t));
                const start = steps(layout.prizes[0]);
                const falls = layout.interior.filter(t => t !== plan.inside && !layout.prizes.includes(t)
                    && this.getActorsAt(t.x, t.y).length === 0 && this.engine.mapManager.floorMap[t.y][t.x]);
                this.engine.mapManager.digMachinePit(falls);
                for (const t of falls) {
                    this._addMachineActor('false_floor', t,
                        { ...link, becomes: 'nothing', fuse: Math.max(1, start - steps(t) + 3) + ROT.RNG.getUniformInt(0, 1) });
                }
                break;
            }
            case 'flood':
                for (const t of layout.interior) {
                    // A prize's plinth stands clear of the water.
                    if (layout.prizes.includes(t)) continue;
                    if (this.getActorsAt(t.x, t.y).some(a => a.hasAttribute('liquid') || a.hasAttribute('solid'))) continue;
                    mark(t, effect.actor ?? 'water', ROT.RNG.getUniformInt(1, 4));
                }
                break;
            case 'seal': {
                const lever = { machine_id: `${plan.name}_seal` };
                mark(door, { type: 'gate', attributes: lever });
                // There is always a way out to be found, besides whatever is provided.
                if (!this._hideLeverInWall(plan.interior, null, lever)) {
                    const [t] = layout.take(1, { solid: true });
                    if (t) this._addMachineActor('lever', t, lever);
                }
                const item = effect.provides && this._makeItem(effect.provides);
                const [tile] = item ? layout.take(1) : [];
                if (tile) {
                    Object.assign(item, tile);
                    this.addEntity(item);
                }
                break;
            }
            case 'bridge':
                // Over a pit, rope from the prize back to the door. A liquid moat drains itself.
                if (moat?.isPit) moat.path.forEach((t, i) => mark(t, 'rope_bridge', i + 1));
                break;
        }
    },

    /** Creatures kept in statues, graves or the walls, or that come out of nowhere. */
    _buildRelease(effect, plan, link, mark) {
        const { layout } = plan;
        const pick = () => this._pickCreature(effect.actor, plan);
        const furniture = HIDING_PLACES[effect.from];
        if (furniture) {
            // One a round, so each gets its moment.
            layout.spots.get(effect).forEach((t, i) => this._addMachineActor(furniture.actor, t,
                { ...link, becomes: pick(), fuse: (effect.delay ?? 0) + i + 1, death_description: furniture.message }));
            return;
        }
        const count = rollCount(effect.count);
        if (effect.from === 'wall') {
            // Bursting one leaves a hole, which mustn't open the way into another machine.
            const own = new Set(plan.interior.map(tileKey));
            const isShared = (wall) => ALL_DIRS.some(({ dx, dy }) => {
                const t = { x: wall.x + dx, y: wall.y + dy };
                return this.engine.mapManager.isMachineTile(t.x, t.y) && !own.has(tileKey(t))
                    && tileKey(t) !== tileKey(plan.door);
            });
            const walls = new Set(plan.interior.flatMap(t => CARDINAL_DIRS
                .map(({ dx, dy }) => this.getSolidActorAt(t.x + dx, t.y + dy)))
                .filter(a => a && this._isPlainWall(a) && !isShared(a)));
            for (const wall of ROT.RNG.shuffle([...walls]).slice(0, count)) {
                for (const [attribute, value] of Object.entries({ ...link, becomes: pick() })) wall.setAttribute(attribute, value);
            }
            return;
        }
        for (const t of layout.take(count)) mark(t, pick());
    },

    // ------------------------------------------------------------------

    /**
     * Scenery: rows of an `actor` or floor `entity`, by `count` or by the percentage of
     * the room to `cover`. `clear` keeps it that many tiles from the prizes, and
     * `attributes` are set on each actor.
     */
    _dressMachine({ def, layout }) {
        for (const row of def.dressing ?? []) {
            const isSolid = !!row.actor && this.engine.currentPrototype.getActorData(row.actor)?.attributes?.solid !== false;
            const from = layout.free().filter(t =>
                !layout.prizes.some(prize => layout.around(prize, row.clear ?? 0).includes(t)));
            const count = row.cover ? Math.round(layout.interior.length * row.cover / 100) : rollCount(row.count);
            for (const t of layout.take(count, { solid: isSolid, from })) {
                if (row.actor) this._addMachineActor(row.actor, t, row.attributes);
                else this.spawnEntity(row.entity, t.x, t.y);
            }
        }
    },
};
