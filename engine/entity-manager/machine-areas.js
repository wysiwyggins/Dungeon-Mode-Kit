/**
 * EntityManager methods for machines with an `area` in place of a `room`: a swamp, a
 * camp. They have no walls or door, only patches of things that belong together,
 * grown over open floor. Built after the rooms, on whatever floor those left free.
 */

import { CARDINAL_DIRS, randomElement } from '../../core/util.js';
import { RoomLayout, tileKey } from './machine-layout.js';
import { rollCount } from './machines.js';

/** Parts of a machine that only work in a room. */
const ROOM_PARTS = ['room', 'entrance', 'take_one', 'obstacle', 'on_take', 'on_step'];

/** Ways through that an area keeps clear of. */
const PASSAGES = ['openable', 'pushable', 'hidden', 'stairway'];

/** A layout on open floor, where nothing solid may cut up the rest of the floor either. */
class AreaLayout extends RoomLayout {
    /**
     * @param {{x,y}[]} interior - The area's floor
     * @param {Set<string>} ground - The floor around it; tiles closed here come out of it
     * @param {function} canBlock - (tiles) => is the rest of the floor still in one piece?
     */
    constructor(interior, ground, canBlock) {
        // A room keeps the tile inside its door clear. Here that's the tile furthest out.
        super(interior, interior[interior.length - 1]);
        this.ground = ground;
        this.canBlock = canBlock;
    }

    canClose(tiles) {
        return super.canClose(tiles) && this.canBlock(tiles);
    }

    close(tiles) {
        super.close(tiles);
        for (const t of tiles) this.ground.delete(tileKey(t));
    }
}

export const EntityManagerMachineAreas = {
    /** What's wrong with an area machine's parts, or null. */
    _unknownAreaPart(def) {
        const part = ROOM_PARTS.find(name => def[name]);
        if (part) return `"${part}" needs a room, so it can't go with "area"`;
        const isLoose = (prize) => prize.holds !== 'held_key' && (prize.held_by ?? 'floor') === 'floor';
        if (!(def.prizes ?? []).every(isLoose)) return 'prizes in an "area" can only lie on the floor';
        const known = new Set();
        for (const patch of def.patches ?? []) {
            if (patch.near && !known.has(patch.near)) return `no patch of "${patch.near}" comes before the one near it`;
            known.add(patch.actor ?? patch.entity);
        }
        const lost = (def.guardians ?? []).find(row => row.near && !known.has(row.near));
        return lost ? `no patch of "${lost.near}" for its guardians to be near` : null;
    },

    /** @param {{id, def, floor}[]} areas - From planMachines */
    _buildAreas(areas, ground) {
        const map = this.engine.mapManager;
        const taken = new Set();
        areas.forEach((area, i) => {
            const spot = map.claimMachineArea(area.def.area, this._openAreaTiles(ground, taken));
            if (!spot) {
                console.log(`Machine "${area.id}": no open floor big enough; skipped`);
                return;
            }
            for (const t of spot.interior) taken.add(tileKey(t));
            const layout = new AreaLayout(spot.interior, ground, tiles => map.canBlockGround(ground, tiles));
            this._buildArea({ ...area, ...spot, layout, name: `area_${i}` }, ground);
        });
    },

    /** Empty floor that isn't beside a door, a stairway or a hidden way through. */
    _openAreaTiles(ground, taken) {
        const isPassage = (x, y) => this.getActorsAt(x, y).some(a => PASSAGES.some(name => a.hasAttribute(name)));
        const isClear = (t) => !taken.has(tileKey(t)) && !CARDINAL_DIRS.some(d => isPassage(t.x + d.dx, t.y + d.dy));
        return new Set(this._freeMachineTiles(this._groundTiles(ground)).filter(isClear).map(tileKey));
    },

    _buildArea(plan, ground) {
        const { def, layout } = plan;
        layout.rows = (def.prizes ?? []).flatMap(prize => Array(rollCount(prize.count)).fill(prize));
        // Prizes in a cramped area can be short of room; the rest still go down.
        layout.placePrizes(layout.rows.length);
        layout.rows.length = layout.prizes.length;

        const patches = this._growPatches(plan);
        this._buildPrizes(plan, ground, null);
        for (const row of def.guardians ?? []) {
            const tiles = this._areaGuardianTiles(row, patches, layout);
            for (const t of ROT.RNG.shuffle(tiles).slice(0, rollCount(row.count))) {
                this._addMachineActor(this._pickCreature(row.actor, plan), t);
            }
        }
        for (const tiles of patches.values()) layout.use(tiles);
        this._dressMachine(plan);
        console.log(`Machine "${plan.id}": ${plan.interior.length} tiles around (${plan.center.x}, ${plan.center.y})`);
    },

    /**
     * Grow every patch, then put them down. Where two overlap the later one wins,
     * except over something solid.
     * @returns {Map<string, {x,y}[]>} Tiles by the patch's actor or entity
     */
    _growPatches({ def, layout, center }) {
        const winners = new Map();    // "x,y" -> { tile, patch }
        const tilesOf = (name) => [...winners.values()]
            .filter(({ patch }) => (patch.actor ?? patch.entity) === name).map(({ tile }) => tile);

        for (const patch of def.patches ?? []) {
            const blocks = !!patch.actor && this._blocksTheWay(patch.actor);
            for (let i = rollCount(patch.count); i > 0; i--) {
                const near = patch.near && tilesOf(patch.near);
                const starts = near ? this._besideOrIn(near, layout) : winners.size === 0 ? [center] : layout.free();
                const usable = starts.filter(t => !layout.used.has(tileKey(t)) && (!blocks || layout.canClose([t])));
                if (usable.length === 0) continue;
                for (const tile of this._spread(randomElement(usable), patch, layout, blocks)) {
                    winners.set(tileKey(tile), { tile, patch });
                }
            }
        }

        this._drainWhereCutOff(winners, layout);

        const patches = new Map();
        for (const { tile, patch } of winners.values()) {
            const name = patch.actor ?? patch.entity;
            if (!patches.has(name)) patches.set(name, []);
            patches.get(name).push(tile);
            if (patch.actor) this._addMachineActor(patch.actor, tile, patch.attributes);
            else this.spawnEntity(patch.entity, tile.x, tile.y);
        }
        // Later arrivals (stairs, creatures, items) stay out of the water.
        const wet = [...winners.values()].filter(({ patch }) => patch.actor).map(({ tile }) => tileKey(tile));
        this.engine.mapManager.closeToSpawns(new Set(wet));
        return patches;
    },

    /**
     * Water with water on all four sides turns deep (`cellular_transform`), and few will
     * swim that. Leave dry any tile whose turning deep would cut off part of the floor.
     */
    _drainWhereCutOff(winners, layout) {
        const isLiquid = (key) => {
            const actor = winners.get(key)?.patch.actor;
            return !!actor && !!this.engine.currentPrototype.getActorData(actor)?.attributes?.liquid;
        };
        const isMiddle = (t) => isLiquid(tileKey(t))
            && CARDINAL_DIRS.every(({ dx, dy }) => isLiquid(`${t.x + dx},${t.y + dy}`));
        for (const { tile } of ROT.RNG.shuffle([...winners.values()])) {
            const key = tileKey(tile);
            if (!isMiddle(tile) || !layout.ground.has(key)) continue;
            if (layout.canBlock([tile])) layout.ground.delete(key);
            else winners.delete(key);
        }
    },

    /**
     * One patch: from `start`, each step reaches the neighbors of the last with a
     * `start` percent chance that falls by `drop` every step.
     */
    _spread(start, patch, layout, blocks) {
        const tiles = [start];
        const seen = new Set([tileKey(start)]);
        if (blocks) layout.close([start]);
        let edge = [start];
        for (let chance = patch.start ?? 0; chance > 0 && edge.length > 0; chance -= Math.max(1, patch.drop ?? 10)) {
            const next = [];
            for (const t of edge) {
                for (const { dx, dy } of CARDINAL_DIRS) {
                    const tile = { x: t.x + dx, y: t.y + dy };
                    const key = tileKey(tile);
                    if (seen.has(key) || !layout.has(tile) || layout.used.has(key)) continue;
                    if (ROT.RNG.getPercentage() > chance) continue;
                    seen.add(key);
                    if (blocks && !layout.canClose([tile])) continue;
                    if (blocks) layout.close([tile]);
                    next.push(tile);
                }
            }
            tiles.push(...next);
            edge = next;
        }
        return tiles;
    },

    /** Solid, or a danger to walk into. */
    _blocksTheWay(actor) {
        const { solid, hazard } = this.engine.currentPrototype.getActorData(actor)?.attributes ?? {};
        return solid !== false || !!hazard;
    },

    /** These tiles, or the ones round them if something solid is there. */
    _besideOrIn(tiles, layout) {
        const inside = tiles.filter(t => !layout.used.has(tileKey(t)));
        if (inside.length > 0) return inside;
        const beside = new Set(tiles.flatMap(t => layout.around(t)));
        return layout.free().filter(t => beside.has(t));
    },

    _areaGuardianTiles(row, patches, layout) {
        const isEmpty = (t) => !this.getActorsAt(t.x, t.y).some(a => a.hasAttribute('solid') || a.hasAttribute('sentient'));
        if (!row.near) return this._freeMachineTiles(layout.free());
        const tiles = patches.get(row.near) ?? [];
        const beside = this._besideOrIn(tiles, layout).filter(isEmpty);
        // In water, that's where it's deepest.
        const inPatch = new Set(tiles.map(tileKey));
        const middle = beside.filter(t => CARDINAL_DIRS.every(d => inPatch.has(`${t.x + d.dx},${t.y + d.dy}`)));
        return middle.length > 0 ? middle : beside;
    },
};
