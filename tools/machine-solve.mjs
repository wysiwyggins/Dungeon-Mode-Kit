#!/usr/bin/env node
//
// Plays every machine in data/machines.json, on the floors of prototypes/machine_showcase.
//
//   node tools/machine-solve.mjs                     # four seeds, about a minute
//   node tools/machine-solve.mjs --seeds=10
//   node tools/machine-solve.mjs --only=crypt,thief  # just these
//
// For each one it checks that whatever the machine needs can be reached while it's
// shut, opens it the way a player would, saves and restores the floor, takes the
// prize, then walks out through whatever that set off. The player can't die here;
// "hurt" is the health they would have lost, as a guide to how hard each one is.
// Exits 1 if any check fails.

import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startEngine, print, problems } from './headless.mjs';

const arg = (name) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1];
const SEEDS = Number(arg('seeds') ?? 4);
const ONLY = arg('only')?.split(',');
const PARTS = 2;    // processes each seed is split between

const key = (x, y) => `${x},${y}`;
const STEPS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const BESIDE = STEPS.slice(0, 4);

// ----------------------------------------------------------------------

async function solveAll(seed, part) {
    const engine = await startEngine('machine_showcase', { seed });
    const manager = engine.entityManager.constructor.prototype;
    const { planMachines } = manager;
    let plans;
    manager.planMachines = function (...args) { return (plans = planMachines.apply(this, args)); };
    const results = [];
    for (const [i, [id, def]] of Object.entries(engine.currentPrototype.machines).entries()) {
        // Nothing to solve in a swamp; machine-areas.mjs checks those.
        if (def.area) continue;
        if (i % PARTS !== part || (ONLY && !ONLY.includes(id))) continue;
        const result = { id, built: 0, hurt: 0, rounds: 0, failures: [] };
        results.push(result);
        problems.length = 0;
        const floor = i + 1;
        engine.currentFloor = floor;
        engine.changingFloor = false;
        engine.turnEngine?.lock();
        await engine.loadFloor(floor, 'from_above', null);
        engine.turnEngine?.lock();
        // The machine asked for comes first, then the one holding its key, and so on.
        if (plans.rooms.length) {
            result.built = 1;
            const game = new Game(engine, floor, result, `seed ${seed}`);
            try {
                await game.solve(plans.rooms);
            } catch (error) {
                game.fail(error.stack.split('\n').slice(0, 4).join(' | '));
            }
        }
        // Known: a wet footprint is never saved with the floor.
        for (const problem of new Set(problems.filter(p => !p.includes('liquid_track')))) result.failures.push(`seed ${seed}: warning: ${problem.slice(0, 300)}`);
    }
    print(JSON.stringify(results));
}

class Game {
    constructor(engine, floor, result, label) {
        Object.assign(this, { engine, floor, result, label });
    }

    get em() { return this.engine.entityManager; }
    get hero() { return this.em.player; }
    fail(text) { this.result.failures.push(`${this.label}: ${text}`); }

    at(tile, test) { return this.em.getActorsAt(tile.x, tile.y).find(a => !a.isDead && test(a)); }
    linked(id, test) { return this.em.actors.filter(a => !a.isDead && a.getAttribute('machine_id') === id && test(a)); }

    put(x, y) {
        Object.assign(this.hero, { x, y });
        this.em._solidPosCache = null;
    }

    /** One round: every creature acts, then the player's own upkeep. */
    async round() {
        const { hero } = this;
        this.result.rounds++;
        for (const actor of [...this.em.actors]) {
            if (actor !== hero && actor.personality && !actor.isDead) await actor.act();
        }
        await hero.act();
        const { health } = hero.stats;
        this.result.hurt += Math.max(0, health.max - health.current);
        health.current = health.max;
        hero.isDead = false;
    }

    /** Can the player stand here, with everything as it is? */
    canStand(x, y, { searching, risky, liquids, avoid }) {
        if (avoid?.has(key(x, y))) return false;
        const here = this.em.getActorsAt(x, y).filter(a => !a.isDead);
        const isHeld = here.some(a => a.hasAttribute('platform') && (risky || !a.hasAttribute('collapsible')));
        if (!this.engine.mapManager.floorMap[y]?.[x] && !isHeld) return false;
        if (!liquids && here.some(a => a.hasAttribute('hazard') && !a.hasAttribute('deep'))) return false;
        return !here.some(a => a !== this.hero && a.hasAttribute('solid') && !a.personality
            && (!a.hasAttribute('openable') || a.hasAttribute('locked') || (a.hasAttribute('hidden') && !searching)));
    }

    /** Everywhere the player can walk from a tile, as a map of tile to the one before it. */
    reach(from, options = {}) {
        const cameFrom = new Map([[key(from.x, from.y), null]]);
        const queue = [from];
        for (const { x, y } of queue) {
            for (const [dx, dy] of STEPS) {
                const next = { x: x + dx, y: y + dy };
                if (cameFrom.has(key(next.x, next.y)) || !this.canStand(next.x, next.y, options)) continue;
                if (dx && dy && (this.em.blocksDiagonalAt(x, next.y) || this.em.blocksDiagonalAt(next.x, y))) continue;
                cameFrom.set(key(next.x, next.y), { x, y });
                queue.push(next);
            }
        }
        return cameFrom;
    }

    canReach(from, to, options) { return this.reach(from, options).has(key(to.x, to.y)); }

    canReachBeside(from, to, options) {
        const reached = this.reach(from, options);
        return STEPS.slice(0, 4).some(([dx, dy]) => reached.has(key(to.x + dx, to.y + dy)));
    }

    /** The first step of the way to a tile, or null. */
    stepTo(to, options) {
        const reached = this.reach(this.hero, options);
        let tile = to;
        if (!reached.has(key(to.x, to.y))) return null;
        for (let before; (before = reached.get(key(tile.x, tile.y))); tile = before) {
            if (before.x === this.hero.x && before.y === this.hero.y) return tile;
        }
        return null;
    }

    /** The same, keeping off as much of `avoid` as it can. */
    stepAlong(to) {
        return this.avoid.reduce((step, avoid) => step ?? this.stepTo(to, { avoid }), null) ?? this.stepTo(to);
    }

    async solve(rooms) {
        const { em } = this;
        const [plan] = rooms;
        this.rooms = rooms;
        for (const { interior, id } of rooms) {
            if (interior.some(t => this.at(t, a => a.hasAttribute('stairway')))) this.fail(`stairway in ${id}`);
        }
        if (rooms.some(({ interior }) => interior.some(t => t.x === this.hero.x && t.y === this.hero.y))) this.fail('starts inside');
        this.start = { x: this.hero.x, y: this.hero.y };

        // Deepest first: the machine holding the key is worked to get it.
        for (const room of [...rooms].reverse()) await this.work(room, room !== plan);
        const loose = em.items.filter(i => !this.engine.mapManager.isMachineTile(i.x, i.y));
        if (loose.some(i => !Number.isFinite(i.x))) this.fail('an item is nowhere');
    }

    async saveAndRestore() {
        const { engine } = this;
        engine.saveFloorState();
        await engine.restoreFloor(this.floor, this.hero.serialize(), 'resume');
        engine.turnEngine?.lock();
    }

    async work(plan, isKeyHolder) {
        const { def, name, outside } = plan;
        const kind = def.entrance?.kind;
        const onFloor = (type) => this.em.items.find(i => [].concat(type).includes(i.type)
            && this.canReach(this.start, i, { searching: true }));

        if (!this.canReach(this.start, outside, { searching: true })) return this.fail(`${plan.id}: its door can't be reached`);
        if (kind && this.canReach(this.start, plan.inside, { risky: true })) this.fail(`${plan.id}: can be entered while shut`);

        // Leave and come back, so everything after this runs on a restored floor.
        await this.saveAndRestore();
        return this.enter(plan, isKeyHolder, kind, onFloor, `${name}_door`, plan.door);
    }

    async enter(plan, isKeyHolder, kind, onFloor, doorId, door) {
        const { em } = this;
        let { hero } = this;
        const { def, outside, name } = plan;
        const fail = (text) => this.fail(`${plan.id}: ${text}`);
        const doorActor = () => this.at(door, a => a.hasAttribute('solid') || a.hasAttribute('openable'));

        if (kind === 'key') {
            const color = doorActor()?.getAttribute('lock_color');
            const held = hero.inventory.find(i => i.type === 'key' && i.getAttribute('lock_color') === color);
            const loose = em.items.find(i => i.type === 'key' && i.getAttribute('lock_color') === color);
            const carrier = !held && !loose && em.actors.find(a => !a.isDead && a !== hero
                && a.inventory.some(i => i.type === 'key' && i.getAttribute('lock_color') === color));
            if (carrier) {
                if (!this.canReach(this.start, carrier, { searching: true })) fail('whoever has the key can\'t be reached');
                hero.holdItem(carrier.inventory.splice(carrier.inventory.findIndex(i => i.type === 'key'), 1)[0]);
            } else if (!held && !loose) return fail('no key for the door');
            if (loose && !held) {
                if (!this.canReach(this.start, loose, { searching: true })) fail('key can\'t be reached');
                hero.pickUpItem(loose);
            }
        } else if (kind === 'lever') this.pull(plan, doorId);
        else if (kind === 'plate' || kind === 'two_plates') {
            const [stone] = this.linked(doorId, a => a.hasAttribute('pushable'));
            const { route, turns } = plan.push;
            if (route.length < 4) fail('the stone starts too close to its plate');
            if (turns < def.entrance.turns) fail(`only ${turns} turns`);
            const easiest = this.fewestTurns(stone, route.at(-1));
            if (easiest !== turns) fail(`${easiest} turns would do, not ${turns}`);
            if (kind === 'two_plates') {
                const [box] = this.linked(`${name}_case`, a => a.hasAttribute('container'));
                const isShut = () => box.hasAttribute('locked') && box.hasAttribute('solid');
                Object.assign(hero, this.start);
                await this.round();
                if (isShut()) fail('the case is shut before the stone moves');
                if (!this.canReach(this.start, box, { searching: true })) fail('the case can\'t be reached');
                // Off its plate the case shuts, and back on it opens.
                const { x, y } = stone;
                Object.assign(stone, route[1]);
                await this.round();
                if (!isShut()) fail('the case stayed open without the stone');
                Object.assign(stone, { x, y });
                em.notifyTileEntered(stone, x, y);
                await this.round();
                if (isShut()) fail('the case didn\'t open again');
                const beside = BESIDE.map(([dx, dy]) => ({ x: box.x + dx, y: box.y + dy })).find(t => this.canStand(t.x, t.y, {}));
                this.put(beside.x, beside.y);
                hero.tryMove(box.x, box.y);
                if (!hero.inventory.some(i => i.type === 'key')) fail('couldn\'t take the key from the case');
            }
            Object.assign(hero, this.start);
            for (let i = 1; i < route.length; i++) {
                const from = { x: 2 * route[i - 1].x - route[i].x, y: 2 * route[i - 1].y - route[i].y };
                if (!this.canReach(hero, from, { searching: true })) return fail(`no way behind the stone at step ${i}`);
                this.put(from.x, from.y);
                hero.tryMove(stone.x, stone.y);
                if (stone.x !== route[i].x || stone.y !== route[i].y) return fail(`the stone wouldn't move at step ${i}`);
            }
            const isOpen = () => doorActor()?.hasAttribute('open');
            if (!isOpen()) fail('the stone didn\'t press its plate');
            // Off the plate the gate shuts, with a save in between; back on, it opens.
            await this.saveAndRestore();
            hero = this.hero;
            const [moved] = this.linked(doorId, a => a.hasAttribute('pushable'));
            const [x, y] = [moved.x, moved.y];
            Object.assign(moved, route.at(-2));
            await this.round();
            if (isOpen() || !doorActor()?.hasAttribute('locked')) fail('the gate stayed open without the stone');
            Object.assign(moved, { x, y });
            em.notifyTileEntered(moved, x, y);
            await this.round();
            if (!isOpen()) fail('the gate didn\'t open again');
        } else if (kind === 'throw_plate') this.throwOnPlate(doorId);
        else if (kind === 'burn') {
            if (!onFloor(['incendiary_dart', 'incinertion_potion'])) fail('nothing to burn it with');
            this.put(this.start.x, this.start.y);
            em.spawnActor('fire', outside.x, outside.y);
            for (let i = 0; i < 12 && doorActor(); i++) await this.round();
        } else if (kind === 'shatter') {
            const scroll = onFloor('scroll_of_shattering');
            if (!scroll) return fail('no scroll');
            this.put(outside.x, outside.y);
            hero.pickUpItem(scroll);
            // useItem would play the reading out in real time first.
            hero.executeItemEffect(hero.inventory.find(i => i.type === 'scroll_of_shattering'), 'cast_spell');
        } else if (kind === 'ambush') {
            this.put(outside.x, outside.y);
            await this.round();
            const woken = this.at(door, a => a.personality);
            if (!woken) fail('the statue didn\'t wake');
            woken?.die();
        } else if (kind === 'kill') {
            const [marked] = this.linked(doorId, a => a.personality);
            if (!marked) return fail('nothing to kill');
            if (!this.canReachBeside(this.start, marked, { searching: true })) fail('the creature can\'t be reached');
            marked.die();
            await this.round();
        }

        // Searched for.
        doorActor()?.reveal();

        // Walk in, bumping whatever is still in the doorway.
        this.put(outside.x, outside.y);
        for (let i = 0; i < 4 && (hero.x !== door.x || hero.y !== door.y); i++) hero.tryMove(door.x, door.y);
        if (hero.x !== door.x || hero.y !== door.y) {
            const what = doorActor();
            return fail(`couldn't get in past ${what?.type} at ${key(door.x, door.y)} from ${key(hero.x, hero.y)}`);
        }
        if (kind === 'push') hero.tryMove(plan.inside.x, plan.inside.y);
        plan.laidOut = plan.layout.prizes.map(t => em.items.find(x => x.x === t.x && x.y === t.y)?.type);
        if (def.on_step) await this.stepOnPlate(plan);
        for (let i = 0; i < plan.layout.rows.length; i++) await this.takePrize(plan, i, isKeyHolder);
        return undefined;
    }

    /**
     * The fewest changes of direction that get a stone to its plate, found by trying
     * every push there is from the start, with secret doors unfound. (push-puzzle.js works back from the plate.)
     */
    fewestTurns(stone, plate) {
        const home = { x: stone.x, y: stone.y };
        const seen = new Set();
        const isShove = (from, to) => this.canStand(to.x, to.y, {}) && !this.em.getSolidActorAt(to.x, to.y)
            && !this.em.getActorsAt(to.x, to.y).some(a => a.hasAttribute('stairway'))
            && !(from.x !== stone.x && from.y !== stone.y
                && (this.em.blocksDiagonalAt(from.x, stone.y) || this.em.blocksDiagonalAt(stone.x, from.y)));
        let layer = [{ ...home, from: this.start, d: -1 }];
        try {
            for (let turns = -1; layer.length && turns < 12; turns++) {
                const later = [];
                for (const { x, y, from, d } of layer) {
                    if (x === plate.x && y === plate.y) return turns;
                    if (seen.has(`${x},${y},${d}`)) continue;
                    seen.add(`${x},${y},${d}`);
                    Object.assign(stone, { x, y });
                    this.em._solidPosCache = null;
                    const reached = this.reach(from);
                    STEPS.forEach(([dx, dy], n) => {
                        const behind = { x: x - dx, y: y - dy };
                        const to = { x: x + dx, y: y + dy };
                        if (!reached.has(key(behind.x, behind.y)) || !isShove(behind, to)) return;
                        (n === d ? layer : later).push({ ...to, from: { x, y }, d: n });
                    });
                }
                layer = later;
            }
            return -1;
        } finally {
            Object.assign(stone, home);
            this.em._solidPosCache = null;
        }
    }

    pull(plan, machineId, from = this.start) {
        const [lever] = this.linked(machineId, a => a.hasAttribute('switchable') || a.type.includes('lever'));
        if (!lever) return this.fail(`${plan.id}: no lever`);
        const reached = this.reach(from, { searching: true });
        const beside = BESIDE.find(([dx, dy]) => reached.has(key(lever.x + dx, lever.y + dy)));
        if (!beside) return this.fail(`${plan.id}: lever can't be reached`);
        this.put(lever.x + beside[0], lever.y + beside[1]);
        lever.reveal();
        for (let i = 0; i < 3 && !lever.getAttribute('toggled'); i++) this.hero.tryMove(lever.x, lever.y);
        return undefined;
    }

    throwOnPlate(machineId, { inReach = false } = {}) {
        const [plate] = this.linked(machineId, a => a.type === 'pressure_plate');
        if (!plate) return this.fail('no plate to throw on');
        if (!inReach && this.canReach(this.start, plate, { searching: true })) this.fail('the plate can be walked to');
        const item = this.hero.inventory.find(i => i.type === 'dagger') ?? this.hero.inventory[0];
        this.hero.inventory.splice(this.hero.inventory.indexOf(item), 1);
        Object.assign(item, { owner: null, x: plate.x, y: plate.y });
        this.em.addEntity(item);
        this.em.notifyTileEntered(item, plate.x, plate.y);
        return undefined;
    }

    async stepOnPlate(plan) {
        const [plate] = this.linked(`${plan.name}_step`, a => a.type === 'pressure_plate');
        if (!plate) return this.fail(`${plan.id}: no plate`);
        const before = this.em.actors.length;
        this.put(plate.x, plate.y);
        this.em.notifyTileEntered(this.hero, plate.x, plate.y);
        for (let i = 0; i < 3; i++) await this.round();
        if (this.em.actors.length <= before) this.fail(`${plan.id}: stepping on the plate did nothing`);
        return undefined;
    }

    async takePrize(plan, i, isKeyHolder) {
        const { em, hero } = this;
        const { def, layout, name, door } = plan;
        const fail = (text) => this.fail(`${plan.id}: ${text}`);
        const row = layout.rows[i];
        const tile = layout.prizes[i];
        if (!tile) return fail('a prize had no room');
        const isWanted = !isKeyHolder || row.holds === 'held_key';

        let holder = this.at(tile, a => a.inventory.length > 0);
        if (row.held_by === 'thief') {
            const thief = em.actors.find(a => !a.isDead && a.getAttribute('covets'));
            if (!thief || !holder) return fail('no thief, or nothing to steal');
            this.put(this.start.x, this.start.y);
            for (let n = 0; n < 5; n++) await this.round();
            if (!holder.inventory.length && !thief.canSeeTarget(hero)) fail('the thief didn\'t wait to be seen');
            this.put(plan.inside.x, plan.inside.y);
            for (let n = 0; n < 12 && holder.inventory.length; n++) await this.round();
            // Too far off to have been seen, in a big room, or round a corner.
            const near = plan.interior.filter(t => this.canStand(t.x, t.y, {}) && !em.getSolidActorAt(t.x, t.y) && thief.canSeeTarget(t)
                && Math.max(Math.abs(t.x - tile.x), Math.abs(t.y - tile.y)) === 3);
            if (holder.inventory.length && near.length) this.put(near[0].x, near[0].y);
            for (let n = 0; n < 12 && holder.inventory.length; n++) await this.round();
            if (holder.inventory.length || !thief.inventory.length) return fail('the thief never took it');
        }
        if (row.held_by === 'creature' || row.held_by === 'thief') {
            holder = em.actors.find(a => !a.isDead && a.personality && a !== hero && a.inventory.some(x => !x.isDead)
                && plan.interior.some(t => t.x === a.x && t.y === a.y)) ?? holder;
            if (!holder) return fail('nobody has the prize');
            const [item] = holder.inventory.slice(-1);
            const { x, y } = holder;
            holder.die();
            const dropped = em.items.find(it => it === item || (it.type === item.type && Math.abs(it.x - x) < 3 && Math.abs(it.y - y) < 3));
            if (!dropped) return fail(`${holder.type} didn't drop its ${item.type}`);
            hero.pickUpItem(dropped);
            return undefined;
        }

        if (row.held_by === 'cage') {
            if (!holder.hasAttribute('locked')) return fail('the case isn\'t locked');
            if (row.release === 'throw_plate') this.throwOnPlate(`${name}_cage`);
            else if (row.release === 'kill') {
                for (const guard of this.linked(`${name}_cage`, a => a.personality)) guard.die();
                await this.round();
            } else this.pull(plan, `${name}_cage`);
            this.put(door.x, door.y);
        }

        // Is there a way there? A moat needs the potion, a barricade needs fire.
        const obstacles = [].concat(def.obstacle ?? []);
        const isCutOff = obstacles.some(o => (o.kind === 'moat' && !o.bridged) || o.kind === 'barricade');
        for (const obstacle of obstacles) {
            if (!obstacle.provides) continue;
            const wanted = [].concat(obstacle.provides);
            if (!em.items.some(x => wanted.includes(x.type) && this.canReach(this.start, x, { searching: true }))) {
                fail(`none of ${wanted} can be reached`);
            }
        }
        if (obstacles.some(o => o.raised_by)) {
            if (this.canReachBeside(door, tile)) fail('the way across is there already');
            this.pull(plan, `${name}_path`, door);
            const rising = () => this.linked(`${name}_path`, a => a.getAttribute('becomes'));
            for (let n = 0; n < 60 && rising().length; n++) await this.round();
            if (rising().length) fail(`${rising().length} tiles of the path never rose`);
            this.put(door.x, door.y);
        }
        const inReach = this.canReachBeside(door, tile);
        if (isCutOff && i === 0 && inReach) fail('the obstacle can be walked round');
        if (!isCutOff && !inReach) fail(`no way to the prize at ${key(tile.x, tile.y)}`);
        if (obstacles.some(o => o.kind === 'barricade')) {
            const timber = () => layout.around(tile).filter(t => this.at(t, a => a.type === 'wooden_barricade'));
            this.put(this.start.x, this.start.y);
            // A plate in plain sight sets it off; without one, bring fire.
            const plate = em.actors.find(a => !a.isDead && a.type === 'pressure_plate' && !a.hasAttribute('hidden')
                && a.getAttribute('machine_id')?.startsWith(`${name}_trap_`));
            if (plate) this.throwOnPlate(plate.getAttribute('machine_id'), { inReach: true });
            else em.spawnActor('fire', timber()[0].x, timber()[0].y);
            for (let n = 0; n < 40 && timber().length; n++) await this.round();
            for (let n = 0; n < 20; n++) await this.round();
            if (timber().length) fail(`${timber().length} pieces of the barricade never burned`);
        }

        if (!holder && !em.items.some(x => x.x === tile.x && x.y === tile.y)) {
            // Something loose may have been picked up already, by the player or by whatever lives here.
            const kind = plan.laidOut[i];
            const isAbout = em.items.some(x => x.type === kind)
                || em.actors.some(a => (kind ? a.inventory.some(x => x.type === kind) : a.personality && a.inventory.length));
            if (row.held_by || !isAbout) fail(`no prize; the ${kind} is gone`);
            return undefined;
        }
        // Walk there, to see what the room does on the way.
        // Round anything else on offer, and off the guardians' glyphs where there's a way.
        const others = plan.layout.prizes.filter(t => t !== tile).map(t => key(t.x, t.y));
        const glyphs = em.actors.filter(a => a.hasAttribute('wakes_guardians')).map(a => key(a.x, a.y));
        this.avoid = [new Set([...others, ...glyphs]), new Set(others)];
        for (let n = 0; n < 60 && !isCutOff && Math.max(Math.abs(hero.x - tile.x), Math.abs(hero.y - tile.y)) > 1; n++) {
            const way = !hero.isIncapacitated() && this.stepAlong(tile);
            if (way) hero.tryMove(way.x, way.y);
            await this.round();
        }
        const from = layout.around(tile).find(t => t !== tile && this.canStand(t.x, t.y, { risky: true })
            && [null, undefined, hero].includes(em.getSolidActorAt(t.x, t.y)) && !(t.x !== tile.x && t.y !== tile.y));
        if (!from) return fail('nowhere to stand beside the prize');
        const count = () => hero.inventory.reduce((n, x) => n + (x.count || 1), 0);
        // Finding room for everything isn't what's being tested.
        hero.setAttribute('inventory', 99);
        const before = count();
        const isTaken = () => (holder ? holder.inventory.length === 0 : count() > before);
        const held = [...holder?.inventory ?? []];
        this.put(from.x, from.y);
        for (let n = 0; n < 40 && !isTaken(); n++) {
            // Whoever is in the way, or walked off with it: it drops what it carries.
            if (n === 20) (holder?.personality ? holder : this.at(tile, a => a.personality && a !== hero))?.die();
            if (!hero.isIncapacitated()) hero.tryMove(tile.x, tile.y);
            if (!isTaken()) await this.round();
        }
        // Someone got to it first.
        if (!isTaken() && !holder && !em.items.some(x => x.x === tile.x && x.y === tile.y)) return undefined;
        if (!isTaken()) {
            this.put(from.x, from.y);
            return fail(`couldn't take the ${held[0]?.type ?? 'item'} from the ${holder?.type ?? 'floor'}`);
        }

        if (def.take_one) {
            await this.checkOffers(plan, tile, from, held[0], isWanted);
            if (!isWanted) return undefined;
        }
        if (def.on_take && (i === 0 || def.take_one)) await this.getOut(plan);
        return undefined;
    }

    /** Taking one shuts the others; putting it back opens them. Leaves the wanted one taken. */
    async checkOffers(plan, tile, from, item, isWanted) {
        const { em, hero } = this;
        const others = em.actors.filter(a => !a.isDead && a.getAttribute('offers') === `${plan.name}_offers` && (a.x !== tile.x || a.y !== tile.y));
        const shut = () => others.filter(a => a.hasAttribute('locked') && a.hasAttribute('solid')).length;
        if (shut() !== others.length) this.fail(`${plan.id}: ${shut()} of ${others.length} cases shut`);
        const plinth = this.at(tile, a => a.getAttribute('offers'));
        if (isWanted && tile === plan.layout.prizes.at(-1)) return;
        this.put(from.x, from.y);
        hero.tryMove(tile.x, tile.y);
        if (plinth.inventory.length !== 1) this.fail(`${plan.id}: couldn't put the ${item.type} back`);
        if (shut()) this.fail(`${plan.id}: ${shut()} cases stayed shut`);
        if (item.type === 'key' && plan.isKeyHolder) {
            // The key is what this room was worked for, so take it again, and stop here.
            this.put(from.x, from.y);
            hero.tryMove(tile.x, tile.y);
            plan.layout.rows.length = 1;
        }
    }

    /** Walk out, round by round, through whatever taking the prize set off. */
    async getOut(plan) {
        // With fuses lit, so that they have to survive it too.
        await this.saveAndRestore();
        const { hero, engine } = this;
        const { def, outside, door, name } = plan;
        const seals = def.on_take.some(effect => effect.do === 'seal');
        const fired = () => this.linked(`${name}_take`, a => a.getAttribute('becomes') || a.data.trap_spawn || a.data.trap_effect);
        if (seals) {
            await this.round();
            if (this.canReach(hero, outside)) this.fail(`${plan.id}: the way out didn't shut`);
            this.pull(plan, `${name}_seal`, { x: hero.x, y: hero.y });
        }
        for (let i = 0; i < 120; i++) {
            if (hero.x === outside.x && hero.y === outside.y) break;
            const step = !hero.isIncapacitated() && this.stepAlong(outside);
            if (step) hero.tryMove(step.x, step.y);
            await this.round();
            if (engine.currentFloor !== this.floor || hero._falling || engine.changingFloor) {
                return this.fail(`${plan.id}: fell on the way out`);
            }
        }
        if (hero.x !== outside.x || hero.y !== outside.y) {
            const way = this.stepTo(outside) ? 'something was in the way' : 'there is no way';
            this.fail(`${plan.id}: couldn't get out from ${key(hero.x, hero.y)} to ${key(door.x, door.y)}; ${way}`);
        }
        const left = () => fired().filter(a => a.getAttribute('becomes'));
        for (let i = 0; i < 40 && left().length; i++) await this.round();
        if (left().length) this.fail(`${plan.id}: ${left().length} ${left()[0].type} never went off`);
        return undefined;
    }
}

// ----------------------------------------------------------------------

if (arg('seed')) {
    await solveAll(Number(arg('seed')), Number(arg('part')));
    process.exit();
}

const jobs = Array.from({ length: SEEDS * PARTS }, (_, i) => [1 + Math.floor(i / PARTS), i % PARTS]);
const totals = {};
const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [seed, part] = job;
        const child = spawn(process.execPath, [fileURLToPath(import.meta.url), `--seed=${seed}`, `--part=${part}`,
            ...(ONLY ? [`--only=${ONLY}`] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
        let text = '';
        child.stdout.on('data', data => { text += data; });
        const code = await new Promise(resolve => child.on('close', resolve));
        const last = text.trim().split('\n').at(-1);
        if (code || !last?.startsWith('[')) {
            (totals.crashed ??= { failures: [] }).failures.push(`seed ${seed} part ${part}: exit ${code}`);
            print(text);
            continue;
        }
        for (const { id, built, hurt, rounds, failures } of JSON.parse(last)) {
            const total = totals[id] ??= { built: 0, tried: 0, hurt: 0, rounds: 0, failures: [] };
            total.tried++;
            total.built += built;
            total.hurt += hurt;
            total.rounds += rounds;
            total.failures.push(...failures);
        }
    }
};
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 2)) }, worker));

let failed = 0;
for (const [id, { built, tried, hurt, rounds, failures }] of Object.entries(totals)) {
    print(`${id.padEnd(20)} built ${built}/${tried}  hurt ${built ? Math.round(hurt / built) : '-'}  rounds ${built ? Math.round(rounds / built) : '-'}`);
    for (const failure of failures.slice(0, 4)) print(`    ${failure}`);
    failed += failures.length;
}
print(`${Object.keys(totals).length} machines, ${failed} failures`);
process.exit(failed ? 1 : 0);
