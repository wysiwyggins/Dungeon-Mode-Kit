/**
 * EntityManager methods for machines (data/machines.json): what stands in the doorway
 * of a room the Architect sealed (architect/machines.js), what opens it, and what's
 * inside.
 */

import { CARDINAL_DIRS, randomElement } from '../../core/util.js';
import { Actor } from '../actor/actor.js';
import { Item } from '../item.js';

/** Entrances built here, by `entrance.kind`. A machine with no entrance is an open doorway. */
const ENTRANCES = ['key', 'lever'];

/** A whole number from `range`: a number, or a [min, max]. */
function rollCount(range, fallback = 1) {
    const [min, max] = [].concat(range ?? fallback);
    return ROT.RNG.getUniformInt(min, max ?? min);
}

export const EntityManagerMachines = {
    /**
     * Pick this floor's machines and claim a room for each. Runs before the pending
     * walls and doors are spawned, since sealing a room changes them.
     *
     * @param {Object|null} config - The floor's `machines` block: `chance` (percent),
     *   `count` and `from`, rows of { id, weight, min, max } with min/max as floors
     * @param {number} floor - 1-indexed floor number
     * @returns {{rooms: Object[], ground: Set<string>}} One plan per machine, and the
     *   floor its key or lever can go on, for buildMachines. The ground is worked out
     *   here because the map forgets where its lava is once that has been spawned.
     */
    planMachines(config, floor) {
        if (!config || ROT.RNG.getPercentage() > (config.chance ?? 100)) return { rooms: [], ground: new Set() };
        const library = this.engine.currentPrototype.machines || {};
        const rows = (config.from || []).filter(row => this._canUseMachine(row.id, library)
            && floor >= (row.min ?? 1) && floor <= (row.max ?? Infinity));

        const map = this.engine.mapManager;
        const isBlockedByActor = (x, y) => !!this.getSolidActorAt(x, y);
        // An authored map can already have its stairs or its player standing somewhere.
        const isReserved = (x, y) => this.getActorsAt(x, y).some(a =>
            a.hasAttribute('stairway') || a.hasAttribute('controlled'));

        const rooms = [];
        for (let i = rows.length ? rollCount(config.count) : 0; i > 0; i--) {
            const id = ROT.RNG.getWeightedValue(
                Object.fromEntries(rows.map(row => [row.id, row.weight ?? 1])));
            const def = library[id];
            const room = map.claimMachineRoom(def.room, { isBlockedByActor, isReserved });
            if (!room) {
                console.log(`Machine "${id}": no room of its size can be closed off; skipped`);
                continue;
            }
            rooms.push({ ...room, id, def, name: `machine_${rooms.length}` });
        }
        return { rooms, ground: rooms.length ? map.openGround(isBlockedByActor) : new Set() };
    },

    _canUseMachine(id, library) {
        const kind = library[id]?.entrance?.kind;
        if (!library[id]) console.warn(`machines: no machine is called "${id}"`);
        else if (kind && !ENTRANCES.includes(kind)) console.warn(`Machine "${id}": unknown entrance kind "${kind}"`);
        else return true;
        return false;
    },

    /**
     * Fill the rooms planMachines claimed. Runs once walls and doors are standing.
     *
     * The door has its own machine_id, shared only with what opens it: a switch
     * changes every actor on its id, so one id for the whole machine would let the
     * lever act on what's inside too.
     */
    buildMachines({ rooms, ground }) {
        if (rooms.length === 0) return;
        const outside = this.engine.mapManager.walkableTiles.filter(t => ground.has(`${t.x},${t.y}`));

        for (const plan of rooms) {
            const { def, door } = plan;
            this._buildMachineEntrance(plan, outside, ground);

            // Leave the way in clear.
            const inside = plan.interior.filter(t => t !== plan.inside
                && !(t.x === plan.inside.x && t.y === plan.inside.y));
            for (const prize of def.prizes || []) {
                for (let i = rollCount(prize.count); i > 0; i--) this._placeMachinePrize(prize, plan, inside);
            }
            for (const row of def.guardians || []) {
                for (let i = rollCount(row.count); i > 0; i--) {
                    const tile = this._freeMachineTile(inside);
                    if (tile) this._addMachineActor(row.actor, tile);
                }
            }
            console.log(`Machine "${plan.id}": ${plan.interior.length} tiles, door at (${door.x}, ${door.y})`);
        }
    },

    _buildMachineEntrance({ id, def, door, name }, outside, ground) {
        const entrance = def.entrance;
        const link = { machine_id: `${name}_door` };

        if (entrance?.kind === 'key') {
            // Door before key: a color-locked door claims a color, and the next key made
            // takes it.
            const lock = this._addMachineActor('locked_door', door);
            const tile = this._freeMachineTile(outside);
            const keyData = this.engine.currentPrototype.getItemData('key');
            if (keyData && tile) {
                this.addEntity(new Item(tile.x, tile.y, 'key', keyData, this.engine));
            } else {
                console.warn(`Machine "${id}": nowhere to put its key, so the door is unlocked`);
                lock?.setAttribute('locked', false);
            }
        } else if (entrance?.kind === 'lever') {
            const gate = this._addMachineActor('gate', door, link);
            const lever = entrance.hidden
                ? this._hideLeverInWall(outside, ground, link)
                : this._placeLever(outside, ground, link);
            if (!lever) {
                console.warn(`Machine "${id}": nowhere to put its lever, so the gate is open`);
                gate?.setAttribute('locked', false);
            }
        }
    },

    /**
     * A lever on open floor, against a wall if it can be, where it can't block the way.
     * wouldBlockPassage alone isn't enough: it counts lava as a way round.
     */
    _placeLever(tiles, ground, attributes) {
        const isAgainstWall = (t) => CARDINAL_DIRS.some(d =>
            this.getSolidActorAt(t.x + d.dx, t.y + d.dy)?.getAttribute('paint_tile'));
        const free = ROT.RNG.shuffle(this._freeMachineTiles(tiles, true));
        const tile = [...free.filter(isAgainstWall), ...free]
            .find(t => this.engine.mapManager.canBlockGround(ground, t.x, t.y));
        if (!tile) return null;
        ground.delete(`${tile.x},${tile.y}`);
        return this._addMachineActor('lever', tile, attributes);
    },

    /** Swap a plain wall beside open floor for a hidden lever that looks like it. */
    _hideLeverInWall(tiles, ground, attributes) {
        const map = this.engine.mapManager;
        const walls = tiles.flatMap(t => CARDINAL_DIRS.map(d => this.getSolidActorAt(t.x + d.dx, t.y + d.dy)))
            .filter(a => a?.getAttribute('paint_tile') && a.type !== 'metal_wall'
                && !['pushable', 'openable', 'stairway', 'ornament', 'hidden'].some(name => a.hasAttribute(name))
                && !map.isMachineTile(a.x, a.y));
        if (walls.length === 0) return this._placeLever(tiles, ground, attributes);
        const wall = randomElement(walls);
        this.removeEntity(wall);
        return this._addMachineActor('hidden_lever', wall, attributes);
    },

    /** Roll one of a prize's items and put it in the room, in a chest if it asks for one. */
    _placeMachinePrize(prize, plan, tiles) {
        const prototype = this.engine.currentPrototype;
        const inChest = prize.held_by === 'chest' && prototype.getActorData('wooden_chest');
        // A chest in the way can be opened and walked over, so in a cramped room it may be.
        const tile = this._freeMachineTile(tiles, true) || this._freeMachineTile(tiles)
            || this._freeMachineTile(plan.interior);
        // An entry can name an empty pool (a treasure type this prototype has none of).
        const rolled = ROT.RNG.shuffle([].concat(prize.holds ?? []))
            .map(id => ({ id, data: prototype.getItemData(id) })).find(entry => entry.data);
        if (!tile || !rolled) {
            console.warn(`Machine "${plan.id}": ${tile ? 'nothing to roll' : 'no room'} for a prize`);
            return;
        }
        const itemType = rolled.data.id || rolled.id;

        if (inChest) {
            const chest = new Actor(tile.x, tile.y, 'wooden_chest', inChest, this.engine);
            this.addEntity(chest);
            // Hand it the rolled prize directly: `defaultItems` is read by
            // loadDefaultItems, which then skips the `drops` roll, so the machine
            // decides the contents instead of the chest's own table.
            chest.defaultItems = [itemType];
            chest.loadDefaultItems();
            chest.inventory.forEach(item => item.rollEnchantment());
        } else {
            const item = new Item(tile.x, tile.y, itemType, rolled.data, this.engine);
            item.rollEnchantment();
            this.addEntity(item);
        }
        console.log(`Machine "${plan.id}": ${itemType} at (${tile.x}, ${tile.y})`);
    },

    /**
     * Where a random teleport lands: any walkable tile with nothing solid on it, but
     * not inside a machine, which would skip its lock or strand whoever arrived.
     * Teleporting out of a machine works. Null if there's nowhere to go.
     */
    randomTeleportTile() {
        const map = this.engine.mapManager;
        const free = (map?.walkableTiles || []).filter(t => !this.getSolidActorAt(t.x, t.y));
        const outside = free.filter(t => !map.isMachineTile(t.x, t.y));
        const candidates = outside.length > 0 ? outside : free;
        return candidates.length > 0 ? randomElement(candidates) : null;
    },

    /** The empty ones of `tiles`; for something `solid`, those it won't block the way on. */
    _freeMachineTiles(tiles, solid = false) {
        const free = tiles.filter(t => this.getActorsAt(t.x, t.y).length === 0
            && !this.items.some(i => i.x === t.x && i.y === t.y));
        return solid ? free.filter(t => !this.wouldBlockPassage(t.x, t.y)) : free;
    },

    /** A random one of those, or null if there are none. */
    _freeMachineTile(tiles, solid = false) {
        const free = this._freeMachineTiles(tiles, solid);
        return free.length > 0 ? randomElement(free) : null;
    },

    _addMachineActor(type, tile, attributes = {}) {
        const data = this.engine.currentPrototype.getActorData(type);
        if (!data) {
            console.warn(`machines: no actor is called "${type}"`);
            return null;
        }
        const actor = new Actor(tile.x, tile.y, type,
            { ...data, attributes: { ...data.attributes, ...attributes } }, this.engine);
        this.addEntity(actor);
        actor.loadDefaultItems();
        return actor;
    },
};
