/**
 * RoomLayout: where things go inside a machine's room. Works on the room's floor
 * tiles alone, before anything is built, so a room that can't hold its machine is
 * passed over and nothing placed can shut off part of the room by accident.
 *
 * `open` is the floor that can still be walked. Something solid (or a pit, or lava)
 * comes out of it only if what's left stays in one piece, with every prize in reach.
 */

import { ALL_DIRS, CARDINAL_DIRS } from '../../core/util.js';

export const tileKey = (t) => `${t.x},${t.y}`;
const toTile = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };
const isNear = (a, b, distance) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= distance;

export class RoomLayout {
    /**
     * @param {{x,y}[]} interior - The room's floor
     * @param {{x,y}} inside - The tile just inside the door, always left clear
     */
    constructor(interior, inside) {
        this.interior = interior;
        this.inside = inside;
        this.open = new Set(interior.map(tileKey));
        this.used = new Set([tileKey(inside)]);
        this.prizes = [];
        this.mustReach = [];    // prizes the way to has to stay clear
        this.steps = this.stepsFrom([inside], this.open);
    }

    /** Steps from any of `starts` to every tile of `within`, moving in four directions. */
    stepsFrom(starts, within) {
        const steps = new Map(starts.map(t => [tileKey(t), 0]));
        const queue = [...starts];
        for (const tile of queue) {
            for (const { dx, dy } of CARDINAL_DIRS) {
                const next = { x: tile.x + dx, y: tile.y + dy };
                const key = tileKey(next);
                if (steps.has(key) || !within.has(key)) continue;
                steps.set(key, steps.get(tileKey(tile)) + 1);
                queue.push(next);
            }
        }
        return steps;
    }

    /**
     * Keep the tile past the one inside `door` free, for something pushed in from there.
     * @returns {boolean} False if it would block the way
     */
    reserveBeyond(door) {
        const beyond = { x: 2 * this.inside.x - door.x, y: 2 * this.inside.y - door.y };
        if (!this.has(beyond) || !this.canClose([beyond])) return false;
        this.close([beyond]);
        return true;
    }

    has(tile) {
        return this.steps.has(tileKey(tile));
    }

    /** The room's tiles within `distance` of `tile`, itself included. */
    around(tile, distance = 1) {
        return this.interior.filter(t => isNear(t, tile, distance));
    }

    /** Would the room still be in one piece, prizes in reach, without these tiles? */
    canClose(tiles) {
        const rest = new Set(this.open);
        for (const t of tiles) rest.delete(tileKey(t));
        if (!rest.has(tileKey(this.inside))) return false;
        const reached = this.stepsFrom([this.inside], rest);
        return reached.size === rest.size && this.mustReach.every(prize => reached.has(tileKey(prize))
            || CARDINAL_DIRS.some(({ dx, dy }) => reached.has(`${prize.x + dx},${prize.y + dy}`)));
    }

    close(tiles) {
        for (const t of tiles) this.open.delete(tileKey(t));
        this.use(tiles);
    }

    use(tiles) {
        for (const t of tiles) this.used.add(tileKey(t));
    }

    free() {
        return this.interior.filter(t => !this.used.has(tileKey(t)));
    }

    /**
     * Take up to `count` free tiles. `solid` ones close, and are left out where they
     * would block the way. `from` limits the choice.
     */
    take(count, { solid = false, from = this.free() } = {}) {
        const taken = [];
        for (const tile of ROT.RNG.shuffle(from.filter(t => !this.used.has(tileKey(t))))) {
            if (taken.length >= count) break;
            if (solid && !this.canClose([tile])) continue;
            if (solid) this.close([tile]);
            else this.use([tile]);
            taken.push(tile);
        }
        return taken;
    }

    /**
     * Choose where the prizes go: the first deep in the room and out in the open,
     * the rest spread out. A case that shuts can't block the way to another.
     * @returns {boolean} False if they don't fit
     */
    placePrizes(count, { solid = false } = {}) {
        const roominess = (t) => this.around(t).length;
        for (let i = 0; i < count; i++) {
            const usable = this.free().filter(t => this.steps.get(tileKey(t)) >= 2 && (!solid || this.canClose([t])));
            const spread = usable.filter(t => !this.prizes.some(prize => isNear(t, prize, 1)));
            let choices = spread.length > 0 ? spread : usable;
            if (choices.length === 0) return false;
            if (i === 0) {
                const deepest = Math.max(...choices.map(t => this.steps.get(tileKey(t))));
                choices = choices.filter(t => this.steps.get(tileKey(t)) >= deepest * 0.6);
                const roomiest = Math.max(...choices.map(roominess));
                choices = choices.filter(t => roominess(t) === roomiest);
            }
            const tile = ROT.RNG.getItem(choices);
            this.prizes.push(tile);
            this.mustReach.push(tile);
            if (solid) this.open.delete(tileKey(tile));
            this.use([tile]);
        }
        return true;
    }

    /**
     * A moat between the door and the first prize: every tile but the ones beside each.
     * @param {boolean} [winding] - Fill in at random and use what's left as the way across,
     *   instead of taking the shortest
     * @returns {{moat: {x,y}[], path: {x,y}[]}|null} `path` is the way across, from the
     *   prize's side; null if the two sides are too close together
     */
    digMoat({ winding = false } = {}) {
        const island = this.around(this.prizes[0]);
        const shore = this.around(this.inside);
        if (island.some(t => shore.some(s => isNear(t, s, 2)))) return null;
        const dry = new Set([...island, ...shore].map(tileKey));
        const moat = this.interior.filter(t => !dry.has(tileKey(t)));

        const path = winding ? this._windingPath(moat) : this._shortestPath(shore, island, dry);
        // Everything else keeps to the door's side, so nothing blocks the way there.
        this.close([...moat, ...island]);
        this.use(shore);
        this.mustReach = [];
        return { moat, path };
    }

    /** The longest of a few leftover paths: one alone is often nearly straight. */
    _windingPath(moat) {
        return Array.from({ length: 6 }, () => this._leftoverPath(moat))
            .reduce((longest, path) => (path.length > longest.length ? path : longest));
    }

    /** Fill `moat` in at random, except where that would cut the prize off: what's left. */
    _leftoverPath(moat) {
        const dry = new Set(this.interior.map(tileKey));
        const prize = tileKey(this.prizes[0]);
        // Once a tile is needed it stays needed, so one pass is enough.
        return ROT.RNG.shuffle(moat).filter(t => {
            dry.delete(tileKey(t));
            if (this.stepsFrom([this.inside], dry).has(prize)) return false;
            dry.add(tileKey(t));
            return true;
        });
    }

    _shortestPath(shore, island, dry) {
        const steps = this.stepsFrom(shore, new Set(this.interior.map(tileKey)));
        const path = [];
        let tile = [...island].sort((a, b) => steps.get(tileKey(a)) - steps.get(tileKey(b)))[0];
        while (steps.get(tileKey(tile)) > 0) {
            if (!dry.has(tileKey(tile))) path.push(tile);
            tile = CARDINAL_DIRS.map(({ dx, dy }) => ({ x: tile.x + dx, y: tile.y + dy }))
                .find(t => steps.get(tileKey(t)) === steps.get(tileKey(tile)) - 1);
        }
        return path;
    }

    /** The tiles round the first prize, or null if they'd shut in more than the prize. */
    ringPrize() {
        const [prize] = this.prizes;
        const ring = this.around(prize).filter(t => t !== prize);
        if (ring.some(t => this.used.has(tileKey(t)))) return null;
        const rest = new Set(this.open);
        for (const t of [...ring, prize]) rest.delete(tileKey(t));
        if (this.stepsFrom([this.inside], rest).size !== rest.size) return null;
        this.close([...ring, prize]);
        this.mustReach = this.mustReach.filter(t => t !== prize);
        return ring;
    }

    /** A tile with a full ring of floor to turn into a pit, for a plate only a throw can reach. */
    islandInPit() {
        for (const center of ROT.RNG.shuffle(this.free())) {
            const tiles = this.around(center);
            if (tiles.length < 9 || tiles.some(t => this.used.has(tileKey(t))) || !this.canClose(tiles)) continue;
            this.close(tiles);
            return { center, ring: tiles.filter(t => t !== center) };
        }
        return null;
    }

    /** A blob of about `size` free tiles that doesn't block the way. */
    pool(size) {
        const pool = [];
        let edge = this.take(1, { solid: true });
        while (edge.length > 0 && pool.length < size) {
            pool.push(...edge);
            const beside = pool.flatMap(t => ALL_DIRS.map(({ dx, dy }) => toTile(`${t.x + dx},${t.y + dy}`)));
            edge = this.take(Math.ceil((size - pool.length) / 2), { solid: true, from: beside.filter(t => this.has(t)) });
        }
        return pool;
    }
}
