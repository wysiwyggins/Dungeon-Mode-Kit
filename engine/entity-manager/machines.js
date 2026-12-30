/**
 * EntityManager methods for machines (data/machines.json): picking a floor's
 * machines, what stands in each doorway, what opens it, and the prizes inside. The
 * Architect chooses and seals the rooms (architect/machines.js); obstacles and what
 * happens when a prize is taken are in machine-puzzles.js, and machines with no room,
 * such as a swamp, in machine-areas.js.
 */

import { ALL_DIRS, CARDINAL_DIRS, randomElement } from '../../core/util.js';
import { Actor } from '../actor/actor.js';
import { Item } from '../item.js';
import { RoomLayout, tileKey } from './machine-layout.js';
import { PushGround, layOutPushPuzzle } from './push-puzzle.js';

/**
 * Ways in, by `entrance.kind`. A machine with no entrance is an open doorway.
 * `provides` is what gets the player through, left somewhere on the floor.
 */
const ENTRANCES = {
    key: {},
    lever: {},
    door: { actor: 'door' },
    secret: { actor: 'hidden_door' },
    push: { actor: 'pushable_wall' },
    burn: { actor: 'wooden_barricade', provides: ['incendiary_dart', 'incinertion_potion'] },
    shatter: { actor: 'statue', provides: ['scroll_of_shattering'] },
    ambush: {},
    plate: {},
    two_plates: {},
    throw_plate: { pit: true },
    kill: {},
};

const HOLDERS = ['pedestal', 'cage', 'chest', 'locked_chest', 'creature', 'thief', 'floor'];

/** How far from a door, in steps, to look for the place to hide the lever that works it. */
const HIDDEN_LEVER_REACH = 8;

/** Changes of direction it takes to get a stone onto its plate, unless `turns` says. */
const DEFAULT_PUSH_TURNS = { plate: 3, two_plates: 2 };

/** A room holding the key to another, whose own key is in another, and so on. */
const MAX_KEY_CHAIN = 3;

/** Rolled when a machine made to hold a key is used on its own and names nothing else. */
const DEFAULT_PRIZE = ['staff', 'ring', 'weapon', 'armor'];

/** A whole number from `range`: a number, or a [min, max]. */
export function rollCount(range, fallback = 1) {
    const [min, max] = [].concat(range ?? fallback);
    return ROT.RNG.getUniformInt(min, max ?? min);
}

/** Everything in a machine that digs through to the floor below. */
function needsFloorBelow(def) {
    return !!ENTRANCES[def.entrance?.kind]?.pit
        || [].concat(def.obstacle ?? []).some(o => o.kind === 'pits' || (o.kind === 'moat' && o.actor === 'pit'))
        || [...(def.on_take ?? []), ...(def.on_step ?? [])].some(effect => effect.do === 'collapse')
        || (def.prizes ?? []).some(prize => prize.release === 'throw_plate');
}

export const EntityManagerMachines = {
    /**
     * Pick this floor's machines and claim a room for each. Runs before the pending
     * walls and doors are spawned, since sealing a room changes them.
     *
     * @param {Object|Object[]|null} config - The floor's `machines` block, or several, each
     *   rolled separately: `chance` (percent), `count`, `at_least_every` (floors) and
     *   `from`, rows of { id, weight, min, max } with min/max as floors
     * @param {number} floor - 1-indexed floor number
     * @returns {{rooms: Object[], areas: Object[], ground: Set<string>}} One plan per room,
     *   the machines without one, and the floor a key or lever can go on, for
     *   buildMachines. The ground is worked out here because the map forgets where its
     *   lava is once that has been spawned.
     */
    planMachines(config, floor) {
        const plans = { rooms: [], areas: [], ground: new Set() };
        for (const block of [].concat(config || [])) this._planMachineBlock(block, floor, plans);
        if (plans.rooms.length + plans.areas.length > 0) {
            plans.ground = this.engine.mapManager.openGround((x, y) => !!this.getSolidActorAt(x, y));
        }
        return plans;
    },

    _planMachineBlock(block, floor, plans) {
        const isLucky = ROT.RNG.getPercentage() <= (block.chance ?? 100);
        let count = isLucky ? rollCount(block.count) : 0;
        if (this._isTreasureOwed(block, floor) && this._planOwedTreasure(block, floor, plans)) count--;
        for (let i = count; i > 0; i--) {
            const id = this._pickMachine(block.from, floor);
            if (!id) break;
            this._planPicked(id, floor, plans);
        }
    },

    /** @returns {boolean} False if no room suits it */
    _planPicked(id, floor, plans) {
        const def = this.engine.currentPrototype.machines[id];
        if (def.area) {
            plans.areas.push({ id, def, floor });
            return true;
        }
        if (!this._planMachine(id, floor, plans.rooms)) return false;
        const prototype = this.engine.currentPrototype;
        if (def.prizes?.length) prototype.lastTreasureFloor = Math.max(prototype.lastTreasureFloor, floor);
        return true;
    },

    /** Has it been `at_least_every` floors since the last room with a prize? */
    _isTreasureOwed(block, floor) {
        return block.at_least_every > 0
            && floor - this.engine.currentPrototype.lastTreasureFloor >= block.at_least_every;
    },

    /** Build one of a block's rooms with a prize, trying them all until one fits. */
    _planOwedTreasure(block, floor, plans) {
        const { machines } = this.engine.currentPrototype;
        let rows = [].concat(block.from ?? []).filter(row => {
            const def = machines?.[row.id ?? row];
            return def?.prizes?.length && !def.area;
        });
        while (rows.length > 0) {
            const id = this._pickMachine(rows, floor);
            if (!id) return false;
            if (this._planPicked(id, floor, plans)) return true;
            rows = rows.filter(row => (row.id ?? row) !== id);
        }
        return false;
    },

    /** A machine from these rows (ids, or { id, weight, min, max }) that suits this floor. */
    _pickMachine(rows, floor) {
        const { machines } = this.engine.currentPrototype;
        // A machine's own `min` and `max` hold unless the row that names it has others.
        const suited = [].concat(rows ?? []).filter(row => this._canUseMachine(row.id ?? row))
            .map(row => (typeof row === 'string' ? { id: row } : row))
            .map(row => ({ min: machines[row.id].min, max: machines[row.id].max, ...row }));
        return this._pickByFloor(suited, floor);
    },

    /** A weighted pick from rows that may be limited to a range of floors. */
    _pickByFloor(rows, floor) {
        const suited = rows.map(row => (typeof row === 'string' ? { id: row } : row))
            .filter(row => floor >= (row.min ?? 1) && floor <= (row.max ?? Infinity) && row.weight !== 0);
        if (suited.length === 0) return null;
        return ROT.RNG.getWeightedValue(Object.fromEntries(suited.map(row => [row.id, row.weight ?? 1])));
    },

    _canUseMachine(id) {
        const def = this.engine.currentPrototype.machines?.[id];
        if (!def) {
            console.warn(`machines: no machine is called "${id}"`);
            return false;
        }
        const unknown = this._unknownMachinePart(def);
        if (unknown) {
            console.warn(`Machine "${id}": ${unknown}`);
            return false;
        }
        return this.engine.hasFloorBelow() || !needsFloorBelow(def);
    },

    /** What's wrong with a machine's kinds of parts, or null. */
    _unknownMachinePart(def) {
        if (def.area) return this._unknownAreaPart(def);
        if (def.patches) return '"patches" need an "area"';
        const kind = def.entrance?.kind;
        if (kind && !ENTRANCES[kind]) return `unknown entrance kind "${kind}"`;
        const holder = (def.prizes ?? []).find(prize => prize.held_by && !HOLDERS.includes(prize.held_by));
        if (holder) return `unknown held_by "${holder.held_by}"`;
        return this._unknownPuzzlePart(def);
    },

    /**
     * Claim a room for one machine, and for the one that holds its key, if any.
     * @param {Object[]} rooms - Every plan so far, added to here
     * @returns {Object|null} The plan
     */
    _planMachine(id, floor, rooms, depth = 1) {
        const map = this.engine.mapManager;
        const def = this.engine.currentPrototype.machines[id];
        let layout = null;
        const room = map.claimMachineRoom(def.room, {
            isBlockedByActor: (x, y) => !!this.getSolidActorAt(x, y),
            // An authored map can already have its stairs or its player standing somewhere.
            isReserved: (x, y) => this.getActorsAt(x, y).some(a =>
                a.hasAttribute('stairway') || a.hasAttribute('controlled')),
            fits: (plan) => !!(layout = this._layOutMachine(def, plan)),
        });
        if (!room) {
            console.log(`Machine "${id}": no room that suits it can be closed off; skipped`);
            return null;
        }
        const plan = { ...room, id, def, layout, floor, name: `machine_${rooms.length}`, keyHolder: null };
        rooms.push(plan);

        const holders = def.entrance?.kind === 'key' && depth < MAX_KEY_CHAIN ? this._keyHolderRows(id) : [];
        const holderId = this._pickMachine(holders, floor);
        if (holderId) {
            plan.keyHolder = this._planMachine(holderId, floor, rooms, depth + 1);
            if (plan.keyHolder) plan.keyHolder.isKeyHolder = true;
        }
        return plan;
    },

    /**
     * Rows of the machines that can hold this one's key. "any" stands for every room
     * with a `held_key` prize; rows beside it change the odds of the ones they name.
     */
    _keyHolderRows(id) {
        const { machines } = this.engine.currentPrototype;
        const listed = [].concat(machines[id].entrance.key_held_by ?? []);
        const rows = listed.filter(row => row !== 'any');
        if (rows.length < listed.length) {
            const named = new Set(rows.map(row => row.id ?? row));
            rows.push(...Object.keys(machines).filter(other => other !== id && !named.has(other)
                && machines[other].prizes?.some(prize => prize.holds === 'held_key')));
        }
        return rows.filter(row => !machines[row.id ?? row]?.area);
    },

    /** Decide where everything in the room goes, or null if it doesn't fit. */
    _layOutMachine(def, { interior, door, inside }) {
        const layout = new RoomLayout(interior, inside);
        // Pushed clear of the doorway, the stone has to come to rest where it can be
        // walked round.
        if (def.entrance?.kind === 'push' && !layout.reserveBeyond(door)) return null;
        layout.rows = (def.prizes ?? []).flatMap(prize => Array(rollCount(prize.count)).fill(prize));
        const shuts = !!def.take_one || layout.rows.some(prize => prize.held_by === 'cage');
        const hasPuzzle = shuts || def.obstacle || def.on_take || def.on_step;
        const isSolid = shuts || layout.rows.some(prize => prize.held_by === 'chest');
        if (!layout.placePrizes(layout.rows.length, { solid: isSolid })) {
            if (hasPuzzle) return null;
            // A chest in the way can be opened and walked over, so in a cramped room it may be.
            layout.placePrizes(layout.rows.length - layout.prizes.length);
        }
        return this._layOutPuzzle(def, layout) ? layout : null;
    },

    /**
     * Fill the rooms planMachines claimed. Runs once walls and doors are standing.
     *
     * Each part of a machine has its own machine_id, shared only with what works it: a
     * switch changes every actor on its id, so one id for the whole machine would let
     * the lever act on what's inside too.
     */
    buildMachines({ rooms, areas, ground }) {
        for (const plan of rooms) {
            if (!plan.isKeyHolder) this._buildMachine(plan, ground, null);
        }
        this._buildAreas(areas, ground);
    },

    _buildMachine(plan, ground, heldKey) {
        const key = this._buildMachineEntrance(plan, ground);
        if (key && plan.keyHolder) this._buildMachine(plan.keyHolder, ground, key);
        else if (key) this._leaveKey(key, plan, ground);

        this._buildObstacles(plan, ground);
        this._buildPrizes(plan, ground, heldKey);
        // With no locked chest for its key to go to, the case has something worth taking.
        if (plan.heldCase?.inventory.length === 0) plan.heldCase.holdItem(this._makeItem(DEFAULT_PRIZE));
        this._buildEffects(plan);
        for (const row of plan.def.guardians || []) {
            const link = plan.killId && !row.bystander ? { machine_id: plan.killId } : {};
            const count = rollCount(row.count);
            // Beside the prize is the far side of a moat, which take() never gives out.
            const tiles = row.near === 'prize'
                ? ROT.RNG.shuffle(this._freeMachineTiles(plan.layout.around(plan.layout.prizes[0]))).slice(0, count)
                : plan.layout.take(count, { solid: true });
            for (const tile of tiles) {
                this._addMachineActor(this._pickCreature(row.actor, plan), tile, link);
            }
        }
        this._dressMachine(plan);
        console.log(`Machine "${plan.id}": ${plan.interior.length} tiles, door at (${plan.door.x}, ${plan.door.y})`);
    },

    /** An actor id from `actor`: an id, a list, or rows limited to a range of floors. */
    _pickCreature(actor, plan) {
        const rows = [].concat(actor ?? []);
        return this._pickByFloor(rows, plan.floor) ?? rows[0]?.id ?? rows[0];
    },

    /**
     * Put the way in, and whatever opens it, in place.
     * @returns {Item|null} The key to its lock, for the caller to put somewhere
     */
    _buildMachineEntrance(plan, ground) {
        const { id, def, door, name } = plan;
        const { kind, provides } = def.entrance || {};
        if (!kind) return null;
        const link = { machine_id: `${name}_door` };

        if (kind === 'key') {
            // Door before key: a color-locked door claims a color, and the next key made
            // takes it.
            this._addMachineActor('locked_door', door);
            return new Item(-1, -1, 'key', this.engine.currentPrototype.getItemData('key'), this.engine);
        }

        const { actor, provides: usual } = ENTRANCES[kind];
        if (actor) {
            this._addMachineActor(actor, door);
            if (usual) this._provide(provides ?? usual, ground);
            return null;
        }
        if (kind === 'ambush') {
            this._addMachineActor('statue', door,
                { fires_near: 2, becomes: this._pickCreature(def.entrance.actor, plan) });
            return null;
        }

        const gate = this._addMachineActor('gate', door, link);
        const works = {
            lever: () => (def.entrance.hidden ? this._hideLeverNearDoor(plan, gate, ground, link)
                : this._placeLever(ground, link)),
            plate: () => this._placePlateAndBlock(plan, ground, link),
            two_plates: () => this._placePlateAndBlock(plan, ground, link),
            throw_plate: () => this._placePlateInPit(plan, ground, link),
            kill: () => {
                gate.setAttribute('unlock_conditions', ['killed:linked']);
                const tile = this._freeMachineTile(this._groundTiles(ground));
                return tile && this._addMachineActor(this._pickCreature(def.entrance.actor, plan), tile, link);
            },
        }[kind]();
        if (!works) {
            console.warn(`Machine "${id}": nowhere to put what opens it, so the gate is open`);
            gate.setAttribute('unlock_conditions', undefined);
            gate.setAttribute('locked', false);
        }
        return null;
    },

    // ------------------------------------------------------------------
    // Things left out on the floor
    // ------------------------------------------------------------------

    _groundTiles(ground) {
        return this.engine.mapManager.walkableTiles.filter(t => ground.has(tileKey(t)));
    },

    _leaveOnGround(item, ground) {
        const tiles = this._groundTiles(ground);
        const tile = this._freeMachineTile(tiles) ?? randomElement(tiles);
        item.x = tile.x;
        item.y = tile.y;
        this.addEntity(item);
    },

    /** A key no other machine holds: a creature somewhere on the floor has it, or it's left lying there. */
    _leaveKey(key, plan, ground) {
        const { carried_by: carriers } = plan.def.entrance ?? {};
        const tile = carriers && this._freeMachineTile(this._groundTiles(ground));
        const carrier = tile && this._addMachineActor(this._pickCreature(carriers, plan), tile);
        if (carrier) carrier.holdItem(key);
        else this._leaveOnGround(key, ground);
    },

    /** Leave one of these items out on the floor, for a puzzle that needs it. */
    _provide(ids, ground) {
        const item = this._makeItem(ids);
        if (item) this._leaveOnGround(item, ground);
        else console.warn(`machines: none of ${[].concat(ids).join(', ')} is an item, so a puzzle has no solution`);
    },

    /**
     * A lever on open floor, against a wall if it can be, where it can't block the way.
     * wouldBlockPassage alone isn't enough: it counts lava as a way round.
     * @param {{x,y}[]} [tiles] - Where to put it, if not anywhere
     */
    _placeLever(ground, attributes, tiles = this._groundTiles(ground)) {
        const isAgainstWall = (t) => CARDINAL_DIRS.some(d =>
            this.getSolidActorAt(t.x + d.dx, t.y + d.dy)?.getAttribute('paint_tile'));
        const free = ROT.RNG.shuffle(this._freeMachineTiles(tiles, true));
        const tile = [...free.filter(isAgainstWall), ...free]
            .find(t => this.engine.mapManager.canBlockGround(ground, [t]));
        if (!tile) return null;
        ground.delete(tileKey(tile));
        return this._addMachineActor('lever', tile, attributes);
    },

    /** The ground within so many steps of a machine's door. */
    _groundNearDoor({ outside }, ground, steps = HIDDEN_LEVER_REACH) {
        const near = new Map([[tileKey(outside), 0]]);
        const queue = [outside];
        for (const tile of queue) {
            const walked = near.get(tileKey(tile));
            if (walked >= steps) continue;
            for (const { dx, dy } of CARDINAL_DIRS) {
                const next = { x: tile.x + dx, y: tile.y + dy };
                if (near.has(tileKey(next)) || !ground.has(tileKey(next))) continue;
                near.set(tileKey(next), walked + 1);
                queue.push(next);
            }
        }
        return queue;
    },

    /** Close enough to the gate to be found by searching from it, and the gate says so. */
    _hideLeverNearDoor(plan, gate, ground, link) {
        gate.setAttribute('collision_description', 'The gate is locked. Whatever works it must be hidden close by.');
        return this._hideLeverInWall(this._groundNearDoor(plan, ground), ground, link);
    },

    /** Swap a plain wall beside one of `tiles` for a hidden lever that looks like it. */
    _hideLeverInWall(tiles, ground, attributes) {
        const walls = tiles.flatMap(t => CARDINAL_DIRS.map(d => this.getSolidActorAt(t.x + d.dx, t.y + d.dy)))
            .filter(a => a && this._isPlainWall(a) && a.type !== 'metal_wall');
        if (walls.length === 0) return ground && this._placeLever(ground, attributes);
        const wall = randomElement(walls);
        this.removeEntity(wall);
        return this._addMachineActor('hidden_lever', wall, attributes);
    },

    _isPlainWall(actor) {
        return !!actor.getAttribute('paint_tile')
            && !['pushable', 'openable', 'stairway', 'ornament', 'hidden', 'switchable', 'becomes']
                .some(name => actor.hasAttribute(name))
            && !this.engine.mapManager.isMachineTile(actor.x, actor.y)
            // A brazier set into it would be in the way of whatever replaces it.
            && this.getActorsAt(actor.x, actor.y).every(a => a === actor || a.isDead);
    },

    /** Free ground in the middle of a clear 3x3, nearest the machine's door first. */
    _clearings(plan, ground) {
        const { door } = plan;
        const free = new Set(this._freeMachineTiles(this._groundTiles(ground)).map(tileKey));
        const around = (t) => [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => ({ x: t.x + dx, y: t.y + dy })));
        const distance = (t) => Math.abs(t.x - door.x) + Math.abs(t.y - door.y);
        return this._groundTiles(ground)
            .filter(t => distance(t) > 2 && around(t).every(n => free.has(tileKey(n))))
            .sort((a, b) => distance(a) - distance(b))
            .slice(0, 60)
            .map(center => ({ center, tiles: around(center) }));
    },

    /**
     * A stone and a plate only that stone can press, with pits and columns in between
     * (push-puzzle.js). It can be spoiled: a stone in a pit, or stuck, stays that way.
     * With `two_plates` the stone starts on another plate, holding open a case that
     * shuts as soon as it's moved. _buildPrizes puts something in the case.
     */
    _placePlateAndBlock(plan, ground, link) {
        const map = this.engine.mapManager;
        const puzzle = this._layOutPush(plan, ground);
        if (!puzzle) return null;
        const { plate, route, pits, columns, caseTile } = puzzle;
        map.digMachinePit(pits);
        for (const t of columns) this._addMachineActor('column', t);
        this._addMachineActor('pressure_plate', plate, { ...link, keyed: true });
        const stone = this._addMachineActor('pushable_wall', route[0], link);
        if (caseTile) {
            const held = { machine_id: `${plan.name}_case` };
            this._addMachineActor('pressure_plate', route[0], { ...held, keyed: link.machine_id, pressed_down: true });
            plan.heldCase = this._addMachineActor('open_pedestal', caseTile, { ...held, relocks: true });
        }
        for (const t of [...pits, ...columns, plate, route[0], ...[caseTile ?? []].flat()]) ground.delete(tileKey(t));
        map.closeToSpawns(this._besideTiles([...route, ...[caseTile ?? []].flat()]));
        plan.push = puzzle;
        return stone;
    },

    _layOutPush({ door, def }, ground) {
        const { kind, turns } = def.entrance;
        const map = this.engine.mapManager;
        const free = new Set(this._freeMachineTiles(this._groundTiles(ground)).map(tileKey));
        const distance = (t) => Math.abs(t.x - door.x) + Math.abs(t.y - door.y);
        const plates = this._groundTiles(ground)
            .filter(t => distance(t) > 2 && ALL_DIRS.every(d => free.has(`${t.x + d.dx},${t.y + d.dy}`)))
            .sort((a, b) => distance(a) - distance(b));
        // The nearest, and then some further off in case the room by the door is small.
        const spread = Math.max(1, Math.floor(plates.length / 16));
        return layOutPushPuzzle([...plates.slice(0, 8), ...plates.slice(8).filter((_, i) => i % spread === 0)], {
            turns: turns ?? DEFAULT_PUSH_TURNS[kind],
            withCase: kind === 'two_plates',
            canDig: this.engine.hasFloorBelow(),
            ground: new PushGround(map, {
                isGround: (t) => ground.has(tileKey(t)),
                isPushable: (t) => !this.getSolidActorAt(t.x, t.y)
                    && !this.getActorsAt(t.x, t.y).some(a => a.hasAttribute('stairway')),
                isFree: (t) => free.has(tileKey(t)),
                isCorner: (t) => this.blocksDiagonalAt(t.x, t.y),
            }),
            canBlock: (tiles) => map.canBlockGround(ground, tiles),
        });
    },

    /** These tiles and the ones round them, as a set of keys. */
    _besideTiles(tiles) {
        return new Set(tiles.flatMap(t => [t, ...ALL_DIRS.map(d => ({ x: t.x + d.dx, y: t.y + d.dy }))]).map(tileKey));
    },

    /** A plate with a pit all round it, for something to be thrown on. */
    _placePlateInPit(plan, ground, link) {
        const map = this.engine.mapManager;
        for (const { center, tiles } of this._clearings(plan, ground)) {
            if (!map.canBlockGround(ground, tiles)) continue;
            for (const t of tiles) ground.delete(tileKey(t));
            return this._buildPlateInPit(center, tiles.filter(t => tileKey(t) !== tileKey(center)), link);
        }
        return null;
    },

    _buildPlateInPit(center, ring, link) {
        const map = this.engine.mapManager;
        map.digMachinePit(ring);
        map.closeToSpawns(new Set([tileKey(center)]));
        return this._addMachineActor('pressure_plate', center, link);
    },

    // ------------------------------------------------------------------
    // Prizes
    // ------------------------------------------------------------------

    /**
     * Put the prizes in place. `held_key` is the key this room was built to hold, or,
     * when it holds none, one of the prize's `otherwise`.
     */
    _buildPrizes(plan, ground, heldKey) {
        const { def, layout, name } = plan;
        const offered = new Set();
        let key = heldKey;
        layout.rows.forEach((prize, i) => {
            const isKey = prize.holds === 'held_key';
            const tile = layout.prizes[i];
            const item = (isKey && key)
                || this._makeItem(isKey ? prize.otherwise ?? DEFAULT_PRIZE : prize.holds, { good: prize.good, avoid: offered });
            if (isKey) key = null;
            if (!tile || !item) {
                console.warn(`Machine "${plan.id}": ${tile ? 'nothing to roll' : 'no room'} for a prize`);
                return;
            }
            offered.add(item.type);
            const holder = this._placePrize(plan, prize, tile, item, ground);
            if (def.take_one) {
                item.identified = true;
                item.setAttribute('offered', `${name}_${i}`);
                holder?.setAttribute('offers', `${name}_offers`);
                holder?.setAttribute('offered', `${name}_${i}`);
                holder?.setAttribute('offered_type', item.type);
            }
            if (def.on_take && (i === 0 || def.take_one)) {
                holder?.setAttribute('fires_on_take', `${name}_take`);
                holder?.setAttribute('take_message', this._effectMessage(def.on_take));
            }
            console.log(`Machine "${plan.id}": ${item.type} at (${tile.x}, ${tile.y})`);
        });
        // Nowhere for it here: never leave a lock without its key.
        if (key) this._leaveOnGround(key, ground);
    },

    /** A chest with a colored lock. Its key is in the case a stone holds open, or somewhere on the floor. */
    _placeLockedChest(plan, tile, ground) {
        const chest = this._addMachineActor('locked_chest', tile, { trap_chance: 0, drops: undefined });
        // Chest before key, as with a locked door: the next key made takes its color.
        const key = this._makeItem('key');
        if (plan.heldCase && plan.heldCase.inventory.length === 0) plan.heldCase.holdItem(key);
        else this._leaveKey(key, plan, ground);
        return chest;
    },

    /** @returns {Actor|null} What holds the item; null if it's loose on the floor */
    _placePrize(plan, prize, tile, item, ground) {
        const { def, name, layout } = plan;
        const held = prize.held_by ?? (def.take_one || def.on_take ? 'pedestal' : 'floor');
        let holder = null;
        if (held === 'pedestal') holder = this._addMachineActor('open_pedestal', tile);
        else if (held === 'chest') holder = this._addMachineActor('wooden_chest', tile, { trap_chance: 0, drops: undefined });
        else if (held === 'locked_chest') holder = this._placeLockedChest(plan, tile, ground);
        else if (held === 'creature') {
            holder = this._addMachineActor(this._pickCreature(prize.creature, plan), tile);
            // What a pickpocket sets on itself once it has something to run off with.
            holder?.setAttribute('has_loot', true);
        } else if (held === 'thief') {
            // It waits beside the pedestal for an audience (snatch_prize in behaviors/special.js).
            const tag = `${name}_${tileKey(tile)}`;
            holder = this._addMachineActor('open_pedestal', tile, { coveted: tag });
            const [spot] = [layout.around(tile), undefined].flatMap(from => layout.take(1, { from }));
            if (spot) this._addMachineActor(this._pickCreature(prize.creature, plan), spot, { covets: tag });
        } else if (held === 'cage') {
            const link = { machine_id: `${name}_cage` };
            holder = this._addMachineActor('open_pedestal', tile, { ...link, open: false, solid: true, locked: true });
            if (prize.release === 'kill') {
                holder?.setAttribute('unlock_conditions', ['killed:linked']);
                plan.killId = link.machine_id;
            } else if (prize.release === 'throw_plate') {
                this._buildPlateInPit(layout.pit.center, layout.pit.ring, link);
            } else if (!this._placeLever(ground, link)) {
                holder?.setAttribute('locked', false);
            }
        }
        if (holder) {
            holder.holdItem(item);
            return holder;
        }
        item.x = tile.x;
        item.y = tile.y;
        this.addEntity(item);
        return null;
    },

    /**
     * Roll an item from ids and types. `good` keeps rolling for one that isn't cursed
     * and carries an enchantment if its kind can; `avoid` for a kind not in the set.
     */
    _makeItem(ids, { good = false, avoid = new Set() } = {}) {
        const prototype = this.engine.currentPrototype;
        let item = null;
        for (let tries = 0; tries < 20; tries++) {
            // An entry can name an empty pool (a treasure type this prototype has none of).
            const rolled = ROT.RNG.shuffle([].concat(ids ?? []))
                .map(id => ({ id, data: prototype.getItemData(id) })).find(entry => entry.data);
            if (!rolled) return null;
            const itemType = rolled.data.id || rolled.id;
            item = new Item(-1, -1, itemType, rolled.data, this.engine);
            item.rollEnchantment();
            const isPoor = item.hasAttribute('cursed')
                || (Array.isArray(item.getAttribute('enchant_range')) && !(item.enchantment > 0));
            if (!avoid.has(itemType) && !(good && isPoor)) break;
        }
        return item;
    },

    // ------------------------------------------------------------------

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
