/**
 * Push puzzles: a stone, the plate it belongs on, and things in the way. Works on
 * tiles alone, like RoomLayout, so a layout can be tried and thrown away.
 *
 * The search runs backward from the plate, so whatever it picks can be solved, and it
 * counts the turns in the easiest solution, so a straight shove is never mistaken for
 * a puzzle. Stones go all eight ways, as the player does. They can't be pulled: a
 * wrong push can lose one for good.
 */

import { ALL_DIRS } from '../../core/util.js';
import { tileKey } from './machine-layout.js';

/** How far from the plate a stone is followed. The player may walk anywhere to get behind it. */
const STONE_REACH = 10;

/** A floor as a grid small enough to search many times over. */
export class PushGround {
    /**
     * @param {{width: number, height: number}} size - The map's
     * @param {function} isGround - (tile) => can the player walk here?
     * @param {function} isPushable - (tile) => and is there nothing to stop the stone?
     * @param {function} isFree - (tile) => and is it empty, so that something can be put here?
     * @param {function} isCorner - (tile) => does it stop anyone cutting its corner?
     */
    constructor({ width, height }, { isGround, isPushable, isFree, isCorner }) {
        this.width = width + 2;     // with an edge that's always closed
        const cells = this.width * (height + 2);
        this.ground = new Uint8Array(cells);
        this.corner = new Uint8Array(cells);
        this.canHoldStone = new Uint8Array(cells);
        this.isEmpty = new Uint8Array(cells);
        for (let i = 0; i < cells; i++) {
            const tile = this.tile(i);
            this.corner[i] = isCorner(tile) ? 1 : 0;
            this.ground[i] = isGround(tile) ? 1 : 0;
            this.canHoldStone[i] = this.ground[i] && isPushable(tile) ? 1 : 0;
            this.isEmpty[i] = this.canHoldStone[i] && isFree(tile) ? 1 : 0;
        }
        this.dirs = ALL_DIRS.map(({ dx, dy }) => ({ dx, dy, step: dx + dy * this.width, isDiagonal: !!(dx && dy) }));
    }

    /** Look at the ground round a plate. */
    setPlate(plate) {
        this.plate = plate;
        const isNear = (i) => {
            const { x, y } = this.tile(i);
            return Math.max(Math.abs(x - plate.x), Math.abs(y - plate.y)) <= STONE_REACH;
        };
        this.pushable = this.canHoldStone.map((can, i) => (can && isNear(i) ? 1 : 0));
        this.free = this.isEmpty.map((can, i) => (can && isNear(i) ? 1 : 0));
    }

    index(t) { return t.x + 1 + (t.y + 1) * this.width; }
    tile(i) { return { x: (i % this.width) - 1, y: Math.floor(i / this.width) - 1 }; }

    /** Can someone at `from` step in `dir`, with the stone at `stone`? */
    _canStep(from, dir, stone, blocked, corner) {
        const to = from + dir.step;
        if (!this.ground[to] || blocked[to] || to === stone) return false;
        return !dir.isDiagonal || this._isClearOfCorners(from, dir, stone, corner);
    }

    _isClearOfCorners(from, { dx, dy }, stone, corner) {
        const a = from + dx;
        const b = from + dy * this.width;
        return !corner[a] && !corner[b] && a !== stone && b !== stone;
    }

    /** Which of the tiles round a stone can be walked between: a part number for each direction. */
    _sidesOf(stone, blocked, corner) {
        const parts = new Int8Array(this.dirs.length).fill(-1);
        const sides = this.dirs.map(dir => stone - dir.step);     // where to stand to push that way
        const seen = new Uint8Array(this.ground.length);
        sides.forEach((start, n) => {
            if (parts[n] >= 0 || !this.ground[start] || blocked[start]) return;
            const isWanted = (side, m) => parts[m] < 0 && this.ground[side] && !blocked[side];
            let wanted = sides.filter(isWanted).length;
            const queue = [start];
            seen[start] = 1;
            // Most sides join up within a few steps, so stop once they all have.
            for (const at of queue) {
                const side = sides.indexOf(at);
                if (side >= 0) {
                    parts[side] = n;
                    if (--wanted === 0) break;
                }
                for (const way of this.dirs) {
                    const to = at + way.step;
                    if (seen[to] || !this._canStep(at, way, stone, blocked, corner)) continue;
                    seen[to] = 1;
                    queue.push(to);
                }
            }
        });
        return parts;
    }

    /**
     * The easiest solution from every place the stone could start.
     * @param {{x,y}[]} pits - Where neither the stone nor the player can go
     * @param {{x,y}[]} columns - The same, and nobody can cut their corners
     * @returns {{start: {x,y}, turns: number, route: {x,y}[]}[]} `turns` counts changes
     *   of direction; `route` is each tile the stone is pushed over, plate last
     */
    solutions(pits, columns) {
        const { dirs, pushable } = this;
        const cells = pushable.length;
        const blocked = new Uint8Array(cells);
        const corner = Uint8Array.from(this.corner);
        for (const t of [...pits, ...columns]) blocked[this.index(t)] = 1;
        for (const t of columns) corner[this.index(t)] = 1;
        const goal = this.index(this.plate);
        const count = dirs.length;
        const sides = new Map();
        const sidesOf = (stone) => {
            if (!sides.has(stone)) sides.set(stone, this._sidesOf(stone, blocked, corner));
            return sides.get(stone);
        };

        // cost[stone, d]: turns still to come, standing ready to push the stone in d.
        // `next` is the direction of the push after that one, or -1 at the plate.
        const cost = new Int16Array(cells * count).fill(-1);
        const next = new Int8Array(cells * count).fill(-1);
        const canPush = (stone, d) => {
            const from = stone - dirs[d].step;
            return pushable[stone] && !blocked[stone] && this.ground[from] && !blocked[from]
                && (!dirs[d].isDiagonal || this._isClearOfCorners(from, dirs[d], stone, corner));
        };
        const layers = [[]];
        const reach = (stone, d, turns, after) => {
            const id = stone * count + d;
            if (!canPush(stone, d) || (cost[id] >= 0 && cost[id] <= turns)) return;
            cost[id] = turns;
            next[id] = after;
            (layers[turns] ??= []).push(id);
        };
        for (let d = 0; d < count; d++) reach(goal - dirs[d].step, d, 0, -1);
        for (let turns = 0; turns < layers.length; turns++) {
            for (const id of layers[turns] ?? []) {
                if (cost[id] !== turns) continue;
                const stone = Math.floor(id / count);
                const d = id % count;
                const parts = sidesOf(stone);
                // Whatever push brought it here leaves the player on the tile it came from.
                for (let before = 0; before < count; before++) {
                    if (parts[before] < 0 || parts[before] !== parts[d]) continue;
                    reach(stone - dirs[before].step, before, turns + (before === d ? 0 : 1), d);
                }
            }
        }

        const found = [];
        for (let stone = 0; stone < cells; stone++) {
            if (!pushable[stone] || blocked[stone] || stone === goal) continue;
            // The player comes to it from anywhere, so the easiest first push is open to
            // them only if every side that can be stood on joins up.
            const parts = sidesOf(stone);
            if (new Set([...parts].filter(part => part >= 0)).size > 1) continue;
            let best = -1;
            for (let d = 0; d < count; d++) {
                const turns = cost[stone * count + d];
                if (turns >= 0 && (best < 0 || turns < cost[stone * count + best])) best = d;
            }
            if (best < 0) continue;
            const route = [this.tile(stone)];
            for (let at = stone, d = best; d >= 0;) {
                const following = next[at * count + d];
                at += dirs[d].step;
                route.push(this.tile(at));
                d = following;
            }
            found.push({ start: this.tile(stone), turns: cost[stone * count + best], route });
        }
        return found;
    }
}

/**
 * Lay out a push puzzle near one of `plates`.
 *
 * @param {{x,y}[]} plates - Where the plate could go, best first
 * @param {Object} options
 * @param {number} options.turns - Changes of direction the easiest solution should need
 * @param {boolean} options.canDig - Is there a floor below for pits to drop to?
 * @param {PushGround} options.ground
 * @param {function} options.canBlock - (tiles) => can all of these be closed off?
 * @param {boolean} [options.withCase] - Leave room by the stone for a case that shuts
 * @returns {{plate: {x,y}, route: {x,y}[], turns: number, pits: {x,y}[], columns: {x,y}[], caseTile: {x,y}?}|null}
 *   The first layout with that many turns, or else the hardest found
 */
export function layOutPushPuzzle(plates, { turns: wanted, canDig, ground, canBlock, withCase }) {
    let best = null;
    for (const plate of plates) {
        ground.setPlate(plate);
        for (let tries = 0; tries < 6; tries++) {
            const { pits, columns } = scatter(ground, canDig, tries);
            const closed = [...pits, ...columns, plate];
            if (!canBlock(closed)) continue;
            const starts = ROT.RNG.shuffle(ground.solutions(pits, columns)
                .filter(s => s.route.length > 3 && s.route.every(t => ground.free[ground.index(t)]) && s.turns > (best?.turns ?? -1)))
                .sort((a, b) => Math.abs(a.turns - wanted) - Math.abs(b.turns - wanted) || oddLength(a) - oddLength(b));
            let pick = starts.find(s => canBlock([...closed, s.start]));
            const caseTile = pick && withCase && placeCase(ground, pick, tile => canBlock([...closed, pick.start, tile]));
            if (caseTile) {
                // Shut, it's one more thing in the way.
                const { x, y } = pick.start;
                pick = ground.solutions([...pits, caseTile], columns).find(s => s.start.x === x && s.start.y === y);
            }
            if (!pick || (withCase && !caseTile)) continue;
            best = { plate, route: pick.route, turns: pick.turns, pits, columns, caseTile };
            if (best.turns >= wanted) return best;
        }
    }
    return best;
}

/** How far a route is from a good length: long enough to go wrong, short enough not to be a chore. */
const oddLength = ({ route }) => Math.max(0, 6 - route.length, route.length - 14);

/** Somewhere in sight of the stone, off its route and not touching it. */
function placeCase(ground, { start, route }, isFine) {
    const onRoute = new Set(route.map(tileKey));
    const near = [];
    ground.free.forEach((isFree, i) => {
        const tile = ground.tile(i);
        const away = Math.max(Math.abs(tile.x - start.x), Math.abs(tile.y - start.y));
        if (isFree && away >= 2 && away <= 4 && !onRoute.has(tileKey(tile))) near.push(tile);
    });
    return ROT.RNG.shuffle(near).find(isFine);
}

/** Pits in clumps and columns singly, on the ground round the plate. */
function scatter(ground, canDig, tries) {
    const tiles = [];
    ground.free.forEach((isFree, i) => {
        const tile = ground.tile(i);
        const away = Math.max(Math.abs(tile.x - ground.plate.x), Math.abs(tile.y - ground.plate.y));
        if (isFree && away > 0 && away <= 6) tiles.push(tile);
    });
    const used = new Set();
    const left = ROT.RNG.shuffle(tiles);
    const take = (test = () => true) => {
        const tile = left.find(t => !used.has(tileKey(t)) && test(t));
        if (tile) used.add(tileKey(tile));
        return tile;
    };
    // Sparse first, so there's no more in the way than it takes.
    const amount = Math.round(tiles.length * (0.08 + 0.035 * tries));
    const columns = [];
    const pits = [];
    for (let i = canDig ? Math.ceil(amount / 3) : amount; i > 0; i--) columns.push(take());
    while (canDig && columns.length + pits.length < amount) {
        const seed = take();
        if (!seed) break;
        const clump = [seed];
        for (let size = ROT.RNG.getUniformInt(1, 3); size > 1; size--) {
            const more = take(t => clump.some(c => Math.abs(c.x - t.x) + Math.abs(c.y - t.y) === 1));
            if (more) clump.push(more);
        }
        pits.push(...clump);
    }
    return { pits, columns: columns.filter(Boolean) };
}
