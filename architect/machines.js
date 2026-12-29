/**
 * Architect methods for machines (data/machines.json): choosing a room that can be
 * shut off without cutting up the floor, and sealing it to one way in. What goes in
 * the doorway and the room is placed by engine/entity-manager/machines.js.
 */

import { TP_DIRS4, TP_DIRS8 } from './architect.js';

const keyOf = (t) => `${t.x},${t.y}`;
const tileOf = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };

export const ArchitectMachines = {
    /**
     * Claim a room for a machine and seal it down to one entrance.
     *
     * @param {Object} room - The machine's `room`: `size` ([min, max] floor tiles) and
     *   `wall` (actor its walls become; left as they are if unset)
     * @param {function} [isBlockedByActor] - (x, y) => something solid already stands
     *   there (authored maps, whose walls aren't in the pending queues)
     * @param {function} [fits] - (plan) => can the machine be laid out in this room?
     * @param {function} [isReserved] - (x, y) => a room holding this tile can't be used
     * @returns {{interior: {x,y}[], door: {x,y}, inside: {x,y}, outside: {x,y}}|null}
     *   `inside` and `outside` are the tiles either side of the door
     */
    claimMachineRoom(room = {}, { isBlockedByActor = () => false, isReserved = () => false, fits = () => true } = {}) {
        if (!this.diggerRooms?.length) return null;
        const [min, max] = room.size || [1, Infinity];
        const passable = this._machinePassability(isBlockedByActor);
        const openParts = this._componentsOf(passable.open);
        const floor = {
            open: passable.open,
            any: passable.any,
            main: this._mainPart(openParts),
            parts: [...openParts, ...this._componentsOf(passable.any)],
            keep: new Set([...this.machineTiles, ...this._machineDoorsteps,
                ...[...this.pendingBridgeSpawns, ...this.pendingCollapsingFloorSpawns].map(keyOf),
                ...passable.hazards]),
        };

        // Skip rooms another feature has already taken — a switch puzzle's gated
        // room, or a generator-reserved room like a palladian sanctum.
        const indices = ROT.RNG.shuffle([...this.diggerRooms.keys()]
            .filter(i => !this.claimedRoomIndices.has(i)));

        for (const index of indices) {
            const plan = this._planMachineRoom(this.diggerRooms[index], floor, isReserved);
            if (!plan || plan.interior.length < min || plan.interior.length > max || !fits(plan)) continue;
            this.claimedRoomIndices.add(index);
            this._sealMachineRoom(plan, room.wall, isBlockedByActor);
            for (const t of plan.interior) this.machineTiles.add(keyOf(t));
            this.machineTiles.add(keyOf(plan.door));
            this._machineDoorsteps.add(keyOf(plan.outside));
            const { interior, door, inside, outside } = plan;
            return { interior, door, inside, outside };
        }
        return null;
    },

    /**
     * Pick a patch of open floor for a machine with no walls: from a random tile with
     * room around it, everything within reach until there's enough.
     *
     * @param {{size: [number, number]}} area - The machine's `area`
     * @param {Set<string>} free - "x,y" of the floor it can use
     * @returns {{interior: {x,y}[], center: {x,y}}|null}
     */
    claimMachineArea(area, free) {
        const [min, max] = area.size || [20, 50];
        const size = ROT.RNG.getUniformInt(min, max);
        const roomy = [...free].filter(key => {
            const { x, y } = tileOf(key);
            return TP_DIRS8.every(([dx, dy]) => free.has(`${x + dx},${y + dy}`));
        });
        for (const start of ROT.RNG.shuffle(roomy).slice(0, 20)) {
            const reached = new Set([start]);
            for (const key of reached) {
                if (reached.size >= size) break;
                const { x, y } = tileOf(key);
                for (const [dx, dy] of ROT.RNG.shuffle(TP_DIRS4)) {
                    const next = `${x + dx},${y + dy}`;
                    if (free.has(next) && reached.size < size) reached.add(next);
                }
            }
            if (reached.size >= min) return { interior: [...reached].map(tileOf), center: tileOf(start) };
        }
        return null;
    },

    /**
     * Floor that can be walked to without entering any machine or finding a secret:
     * where a key or lever is safe to put. Machine doorways aren't part of it.
     * @returns {Set<string>} "x,y" keys
     */
    openGround(isBlockedByActor = () => false) {
        const { open } = this._machinePassability(isBlockedByActor);
        return this._mainPart(this._componentsOf(open));
    },

    /**
     * The part of the floor machines are built off: the largest, or once one is built,
     * the part its door opens onto. (A floor split by a secret door can have two parts
     * of similar size, and claiming a room can change which is larger.)
     */
    _mainPart(parts) {
        const [doorstep] = this._machineDoorsteps;
        return (doorstep && parts.find(part => part.has(doorstep)))
            || [...parts].sort((a, b) => b.size - a.size)[0] || new Set();
    },

    /** Could these tiles of open ground be blocked without cutting it in two, or a machine's door off? */
    canBlockGround(ground, tiles) {
        return !tiles.some(t => this._machineDoorsteps.has(keyOf(t))) && !this._wouldSplit(ground, new Set(tiles.map(keyOf)));
    },

    /**
     * Take the floor out from under these tiles, the way an abyss is made (see
     * _blobStampAt). Before addBaseAndShadows, which shades the edges.
     */
    digMachinePit(tiles) {
        const dug = new Set(tiles.map(keyOf));
        for (const { x, y } of tiles) {
            this.floorMap[y][x] = null;
            this.backgroundMap[y][x] = { tileId: this.config.voidTileId, layer: 'background' };
            this.overlayMap[y][x] = null;
        }
        this.closeToSpawns(dug);
    },

    /** Keep stairs, creatures and items placed later off these tiles. */
    closeToSpawns(keys) {
        this.walkableTiles = this.walkableTiles.filter(t => !keys.has(keyOf(t)));
    },

    isMachineTile(x, y) {
        return this.machineTiles.has(`${x},${y}`);
    },

    /**
     * The floor as two sets of tiles: `open` can simply be walked, `any` adds what
     * needs work first (secret doors, pushable walls). Machines already claimed
     * count as closed.
     */
    _machinePassability(isBlockedByActor) {
        // Read off the floor layer, not walkableTiles, which leaves out some floor that
        // can still be stood on.
        const open = new Set([...this.pendingBridgeSpawns, ...this.pendingCollapsingFloorSpawns].map(keyOf));
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                if (this._isStandableFloor(x, y) && !isBlockedByActor(x, y)) open.add(`${x},${y}`);
            }
        }
        const standing = [...this.pendingWallSpawns, ...this.pendingTorchSpawns,
            ...this.pendingBrazierSpawns, ...this.pendingHiddenLeverSpawns];
        for (const t of standing) open.delete(keyOf(t));
        for (const key of this.machineTiles) open.delete(key);
        const hazards = this.pendingLiquidSpawns
            .filter(t => this.config.getActorData?.(t.type)?.attributes?.hazard).map(keyOf);
        for (const key of hazards) open.delete(key);
        const hidden = [...this.pendingSecretDoorSpawns, ...this.pendingPushableWallSpawns].map(keyOf);
        for (const key of hidden) open.delete(key);
        return { open, any: new Set([...open, ...hidden]), hazards };
    },

    /** Floor of any look; isWalkable only knows the generators' own floor tile. */
    _isStandableFloor(x, y) {
        const id = this.floorMap[y]?.[x]?.tileId;
        return id > 0 && !this.isVoidFloorFill(id);
    },

    /** Split a set of tiles into its connected parts, stepping in four directions. */
    _componentsOf(tiles) {
        const left = new Set(tiles);
        const parts = [];
        for (const start of tiles) {
            if (left.has(start)) parts.push(this._fillFrom(start, left));
        }
        return parts;
    },

    /** Take everything connected to `start` out of `left`, and return it. */
    _fillFrom(start, left) {
        const part = new Set([start]);
        const queue = [start];
        left.delete(start);
        while (queue.length) {
            const { x, y } = tileOf(queue.pop());
            for (const [dx, dy] of TP_DIRS4) {
                const next = `${x + dx},${y + dy}`;
                if (!left.delete(next)) continue;
                part.add(next);
                queue.push(next);
            }
        }
        return part;
    },

    /**
     * Work out how a room would be sealed, or null if it can't be without changing
     * what else on the floor can be reached.
     *
     * @param {{open: Set, any: Set, main: Set, parts: Set[], keep: Set}} floor - Walkable
     *   tiles, the same with hidden ways, the largest connected part of them, every part that must stay in one piece,
     *   and tiles that can't be walled up
     */
    _planMachineRoom(room, floor, isReserved) {
        const entrances = [];
        room.getDoors((x, y) => entrances.push({ x, y }));
        if (entrances.length === 0) return null;
        const doorKeys = new Set(entrances.map(keyOf));

        const inRoom = new Set();
        for (let y = room.getTop(); y <= room.getBottom(); y++) {
            for (let x = room.getLeft(); x <= room.getRight(); x++) {
                const key = `${x},${y}`;
                if (floor.open.has(key) && !doorKeys.has(key)) inRoom.add(key);
            }
        }

        for (const door of ROT.RNG.shuffle(entrances)) {
            // An abyss can have eaten a doorway since the room was dug.
            if (!floor.any.has(keyOf(door))) continue;
            // The two sides have to face each other across the doorway.
            const [dx, dy] = TP_DIRS4.find(([ox, oy]) =>
                inRoom.has(`${door.x + ox},${door.y + oy}`)
                && floor.open.has(`${door.x - ox},${door.y - oy}`)
                && !inRoom.has(`${door.x - ox},${door.y - oy}`)) || [];
            if (dx === undefined) continue;
            const inside = { x: door.x + dx, y: door.y + dy };
            const outside = { x: door.x - dx, y: door.y - dy };

            // The room is what can be walked to from the door, not its bounding box: a
            // cavern or cross-shaped room's box takes in rock, and sometimes a corridor.
            const interior = this._fillFrom(keyOf(inside), new Set(inRoom));
            const ring = this._ringAround(interior, keyOf(door));
            if (ring.has(keyOf(outside))) continue;
            // Another machine, the tile outside its door, a rope bridge that lands here
            // or a collapsing floor would be walled up. Lava through the wall line would leave a way in.
            if ([...interior, ...ring].some(key => floor.keep.has(key))) continue;
            if ([...interior, ...ring].map(tileOf).some(t => isReserved(t.x, t.y))) continue;

            const closed = new Set([...interior, ...ring, keyOf(door)]);
            if (!floor.main.has(keyOf(outside))) continue;
            if (floor.parts.some(part => this._wouldSplit(part, closed))) continue;

            return { interior: [...interior].map(tileOf), ring: [...ring].map(tileOf), door, inside, outside };
        }
        return null;
    },

    /** Every tile touching the room, corners included, except its door. */
    _ringAround(interior, doorKey) {
        const ring = new Set();
        for (const key of interior) {
            const { x, y } = tileOf(key);
            for (const [dx, dy] of TP_DIRS8) {
                const next = `${x + dx},${y + dy}`;
                if (next !== doorKey && !interior.has(next)) ring.add(next);
            }
        }
        return ring;
    },

    /** Would taking `closed` away leave this connected part of the floor in pieces? */
    _wouldSplit(part, closed) {
        const rest = new Set([...part].filter(key => !closed.has(key)));
        if (rest.size === part.size || rest.size === 0) return false;
        return this._componentsOf(rest).length > 1;
    },

    /**
     * Make a planned room's door its only way in.
     *
     * A wall is not sealed just because it looks like one: a secret door or pushable
     * wall in the ring is a way in, and so is a bare gap that belongs to no queue. All
     * of them become wall.
     */
    _sealMachineRoom({ interior, ring, door }, wallType, isBlockedByActor) {
        const inRing = new Set(ring.map(keyOf));
        const doorKey = keyOf(door);
        const isRingOrDoor = (t) => inRing.has(keyOf(t)) || keyOf(t) === doorKey;

        this.pendingDoorSpawns = this.pendingDoorSpawns.filter(t => !isRingOrDoor(t));
        this.pendingPushableWallSpawns = this.pendingPushableWallSpawns.filter(t => !isRingOrDoor(t));
        const lostDoors = this.pendingSecretDoorSpawns.filter(isRingOrDoor);
        this.pendingSecretDoorSpawns = this.pendingSecretDoorSpawns.filter(t => !isRingOrDoor(t));
        this.pendingWallSpawns = this.pendingWallSpawns.filter(t => keyOf(t) !== doorKey);

        // A barred secret door that's gone leaves its lever working nothing.
        const lostIds = new Set(lostDoors.map(t => t.machine_id).filter(Boolean));
        for (const t of this.pendingSecretDoorSpawns) lostIds.delete(t.machine_id);
        this.pendingHiddenLeverSpawns = this.pendingHiddenLeverSpawns.filter(t => {
            if (!lostIds.has(t.machine_id)) return true;
            this.pendingWallSpawns.push({ x: t.x, y: t.y, type: 'wall' });
            return false;
        });

        const walled = new Set();
        for (const wall of this.pendingWallSpawns) {
            if (!inRing.has(keyOf(wall))) continue;
            if (wallType) wall.type = wallType;
            walled.add(keyOf(wall));
        }
        const lit = new Set([...this.pendingTorchSpawns, ...this.pendingHiddenLeverSpawns].map(keyOf));
        for (const t of ring) {
            const key = keyOf(t);
            if (walled.has(key) || lit.has(key)) continue;
            if (!this._isStandableFloor(t.x, t.y) || isBlockedByActor(t.x, t.y)) continue;    // rock, void or authored wall
            this.pendingWallSpawns.push({ x: t.x, y: t.y, type: wallType || 'wall' });
        }
        this.walkableTiles = this.walkableTiles.filter(t => !inRing.has(keyOf(t)));

        // Named so a spawn entry can target it with `"region": "treasure_room"`,
        // e.g. a guardian inside the locked room.
        this.namedRegions.treasure_room = [...(this.namedRegions.treasure_room || []), ...interior];
    },
};
