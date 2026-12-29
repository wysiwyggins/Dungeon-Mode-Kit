#!/usr/bin/env node
//
// Checks machines with an `area` (swamps, camps), and the `at_least_every` setting.
//
//   node tools/machine-areas.mjs               # every biome, ten seeds
//   node tools/machine-areas.mjs --seeds=30
//   node tools/machine-areas.mjs --show=swamp  # print one on its showcase floor
//
// Each floor gets two rooms and every area machine. It checks that the areas leave the
// rest of the floor as connected as it was, that nothing dangerous or solid lands on a
// doorway, stairway or item, and that everything they name exists.
// Exits 1 if any check fails.

/* global ROT */

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startEngine, print, problems } from './headless.mjs';

const require = createRequire(import.meta.url);
const arg = (name) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1];
const SEEDS = Number(arg('seeds') ?? 10);
const library = require('../data/machines.json');
const biomes = require('../data/biomes.json');
const areaIds = Object.keys(library).filter(id => library[id].area);
const key = (t) => `${t.x},${t.y}`;
const STEPS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const EVERY = 3;

// The engine's timers would keep the process alive.
if (arg('show')) { await show(arg('show')); process.exit(); }
else if (arg('biome')) process.exit(await checkBiome(arg('biome')));
else {
    const names = Object.keys(biomes).filter(name => biomes[name].map_generator);
    const codes = await Promise.all(names.map(name => new Promise((resolve) => {
        spawn(process.execPath, [fileURLToPath(import.meta.url), `--biome=${name}`, `--seeds=${SEEDS}`],
            { stdio: 'inherit' }).on('close', resolve);
    })));
    process.exitCode = codes.some(Boolean) ? 1 : 0;
}

async function loadFloor(engine, floor) {
    engine.currentFloor = floor;
    engine.changingFloor = false;
    engine.turnEngine?.lock();
    await engine.loadFloor(floor, 'from_above', null);
    engine.turnEngine?.lock();
}

/** What a wary player won't walk through. */
function isBlock(a) {
    if (a.hasAttribute('stairway') || a.hasAttribute('controlled')) return false;
    return (a.hasAttribute('solid') && !a.hasAttribute('openable') && !a.personality) || a.hasAttribute('hazard');
}

function openTiles(em) {
    const map = em.engine.mapManager;
    const shut = new Set(em.actors.filter(a => !a.isDead && isBlock(a)).map(key));
    const open = new Set();
    for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
            if (map.floorMap[y]?.[x]?.tileId > 0 && !shut.has(`${x},${y}`)) open.add(`${x},${y}`);
        }
    }
    return open;
}

/** Number each connected part of a set of tiles. `floor` is what a diagonal step can pass beside. */
function partsOf(open, floor) {
    const part = new Map();
    let count = 0;
    for (const start of open) {
        if (part.has(start)) continue;
        part.set(start, ++count);
        const queue = [start];
        for (const k of queue) {
            const [x, y] = k.split(',').map(Number);
            for (const [dx, dy] of STEPS) {
                if (dx && dy && !(floor.has(`${x + dx},${y}`) && floor.has(`${x},${y + dy}`))) continue;
                const next = `${x + dx},${y + dy}`;
                if (open.has(next) && !part.has(next)) { part.set(next, count); queue.push(next); }
            }
        }
    }
    return part;
}

async function checkBiome(name) {
    const failures = [];
    const built = Object.fromEntries(areaIds.map(id => [id, 0]));
    const treasure = [];
    const engine = await startEngine('dungeon', { seed: 1 });
    const manager = engine.entityManager.constructor.prototype;
    const { _buildAreas, _buildArea } = manager;
    let before, areas;
    manager._buildAreas = function (...args) { before = openTiles(this); areas = []; return _buildAreas.apply(this, args); };
    manager._buildArea = function (plan, ground) {
        built[plan.id]++;
        areas.push(plan);
        return _buildArea.call(this, plan, ground);
    };
    const config = { ...engine.getFloorConfig(1), ...biomes[name], machines: null };
    engine.getFloorConfig = () => config;

    for (let seed = 1; seed <= SEEDS; seed++) {
        ROT.RNG.setSeed(seed);
        problems.length = 0;
        const fail = (text) => failures.push(`seed ${seed}: ${text}`);
        config.machines = [{ count: 2, from: ['lever_vault', 'locked_vault', 'lava_causeway', 'weighted_gate'] },
            ...areaIds.map(id => ({ from: [id] }))];
        await loadFloor(engine, 1 + (seed % 4));
        const em = engine.entityManager;

        // Only what the areas put down can have changed what's connected.
        const inArea = new Set(areas.flatMap(plan => plan.interior.map(key)));
        const now = openTiles(em);
        const after = partsOf(new Set([...before].filter(k => !inArea.has(k) || now.has(k))), before);
        const joined = new Map();
        for (const [k, part] of partsOf(before, before)) {
            if (!after.has(k)) continue;
            if (!joined.has(part)) joined.set(part, after.get(k));
            else if (joined.get(part) !== after.get(k)) { fail(`cut in two at ${k}`); break; }
        }
        for (const { id, interior } of areas) {
            for (const t of interior) {
                const here = em.getActorsAt(t.x, t.y).filter(a => !a.isDead);
                const isWet = here.some(isBlock);
                if (isWet && here.some(a => a.hasAttribute('stairway'))) fail(`${id}: stairway blocked`);
                if (isWet && em.items.some(i => i.x === t.x && i.y === t.y)) fail(`${id}: item on something it shouldn't be`);
                if (here.some(a => a.hasAttribute('openable') && !a.hasAttribute('holds'))) fail(`${id}: ${here.map(a => a.type)} inside`);
            }
        }
        for (const problem of new Set(problems.filter(p => /machine|area|patch|not found|no actor/i.test(p)))) fail(problem.slice(0, 200));

        // The infernal generator makes no rooms to put treasure in.
        if (engine.mapManager.diggerRooms?.length) treasure.push(...await checkTreasureOwed(engine, config, seed, fail));
    }
    const counts = Object.entries(built).map(([id, n]) => `${id} ${n}/${SEEDS}`).join(', ');
    print(`${name}: ${counts}; longest wait for treasure ${Math.max(0, ...treasure)} floors; ${failures.length} failures`);
    for (const failure of failures.slice(0, 12)) print(`  ${failure}`);
    return failures.length ? 1 : 0;
}

/** Floors in a row with no luck at all, saving halfway. Returns the gaps between treasure rooms. */
async function checkTreasureOwed(engine, config, seed, fail) {
    config.machines = { chance: 0, at_least_every: EVERY, from: ['pond', 'locked_vault'] };
    engine.currentPrototype.lastTreasureFloor = 0;
    const gaps = [];
    let last = 0;
    for (let floor = 1; floor <= 7; floor++) {
        // Only planning matters here, so a floor is made once and its rooms freed each time.
        const saved = JSON.parse(JSON.stringify(engine.currentPrototype.serializeRunState()));
        engine.currentPrototype.lastTreasureFloor = 0;
        engine.currentPrototype.restoreRunState(saved);
        await loadFloor(engine, floor);
        const now = engine.currentPrototype.lastTreasureFloor;
        if (now === last) {
            if (floor - last > EVERY + 2) fail(`no treasure room for ${floor - last} floors`);
            continue;
        }
        if (now - last < EVERY) fail(`a treasure room after only ${now - last} floors, with no luck`);
        gaps.push(now - last);
        last = now;
    }
    return gaps;
}

/** The floor round a machine, as text. */
async function show(id) {
    const engine = await startEngine('machine_showcase', { seed: Number(arg('seed') ?? 1) });
    const manager = engine.entityManager.constructor.prototype;
    const plans = [];
    for (const name of ['_buildArea', '_buildMachine']) {
        const build = manager[name];
        manager[name] = function (plan, ...rest) { plans.push(plan); return build.call(this, plan, ...rest); };
    }
    await loadFloor(engine, Object.keys(library).indexOf(id) + 1);
    const em = engine.entityManager;
    const [plan] = plans;
    if (!plan) return print('not built');
    const xs = plan.interior.map(t => t.x), ys = plan.interior.map(t => t.y);
    const letters = { mud: ',', moss: '"', log: '=', ashes: ':', rubble: '`', water: '~', deep_water: '≈', lava: '^', dry_grass: 'w' };
    const map = engine.mapManager;
    for (let y = Math.min(...ys) - 2; y <= Math.max(...ys) + 2; y++) {
        let line = '';
        for (let x = Math.min(...xs) - 2; x <= Math.max(...xs) + 2; x++) {
            const actors = em.getActorsAt(x, y).filter(a => !a.isDead);
            const top = actors.find(a => a.personality && a.hasAttribute('sentient')) ?? actors.find(a => a.type !== 'machine_marker');
            const thing = em.entities.find(e => e.x === x && e.y === y && letters[e.type ?? e.name]);
            line += top ? letters[top.type] ?? (top.getAttribute('paint_tile') ? '#' : top.type[0].toUpperCase())
                : em.items.some(i => i.x === x && i.y === y) ? '!'
                    : thing ? letters[thing.type ?? thing.name] : map.floorMap[y]?.[x]?.tileId > 0 ? '.' : ' ';
        }
        print(line);
    }
}
