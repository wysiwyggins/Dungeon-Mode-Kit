#!/usr/bin/env node
//
// Loads real floors with machines on them and works each one.
//
//   node tools/machine-play.mjs              # every seed and floor below
//   node tools/machine-play.mjs --seeds=10
//
// Uses the plain vaults, on the maps players get. machine-solve.mjs works every design.
//
// Checks that whatever opens a machine can be walked to from the player with every
// machine shut, that no stairway is inside one, that using it opens the door, that
// random teleports leave a machine but never land in one, and that
// all of it survives leaving the floor and coming back.

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startEngine, print } from './headless.mjs';

const arg = (name) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1];
const SEEDS = Number(arg('seeds') ?? 4);
const FLOORS = [2, 3, 6, 10, 16];

if (arg('seed')) {
    process.exitCode = await playSeed(Number(arg('seed'))) ? 1 : 0;
    process.exit();
}
let next = 1;
let failed = false;
const worker = async () => {
    while (next <= SEEDS) {
        const seed = next++;
        failed = await new Promise(resolve => spawn(process.execPath,
            [fileURLToPath(import.meta.url), `--seed=${seed}`], { stdio: 'inherit' }).on('close', resolve)) || failed;
    }
};
await Promise.all([1, 2, 3, 4].map(worker));
process.exit(failed ? 1 : 0);

async function playSeed(seed) {
    const engine = await startEngine('dungeon', { seed });
    const ids = ['locked_vault', 'lever_vault', 'hidden_lever_vault'];
    const block = { chance: 100, count: 2, from: ids.map(id => ({ id })) };
    for (const biome of Object.values(engine.currentPrototype.biomes)) biome.machines = block;
    const failures = [];
    const built = {};
    const keys = {};
    let acrossLava = 0;

    for (const floor of FLOORS) {
        const fail = (text) => failures.push(`seed ${seed} floor ${floor}: ${text}`);
        let plans;
        const { planMachines } = engine.entityManager.constructor.prototype;
        engine.entityManager.constructor.prototype.planMachines = function (...args) {
            return (plans = planMachines.apply(this, args));
        };
        engine.currentFloor = floor;
        const player = engine.entityManager.player.serialize();
        engine.turnEngine?.lock();    // or the old floor's creatures act during the load
        await engine.loadFloor(floor, 'from_above', player);
        engine.entityManager.constructor.prototype.planMachines = planMachines;

        for (const plan of plans.rooms) {
            built[plan.id] = (built[plan.id] || 0) + 1;
            // machine-solve.mjs works these, to get the key out of them.
            if (plan.isKeyHolder) continue;
            const { door, outside, interior } = plan;
            const em = () => engine.entityManager;
            const lock = () => em().actors.find(a => a.x === door.x && a.y === door.y && a.hasAttribute('openable'));
            const start = em().player;
            if (!lock()?.hasAttribute('locked')) { fail(`${plan.id} isn't locked`); continue; }
            if (interior.some(t => em().getActorsAt(t.x, t.y).some(a => a.hasAttribute('stairway')))) fail(`stairway in ${plan.id}`);
            const reached = walkable(engine, start, true);
            const hole = interior.find(t => reached.has(`${t.x},${t.y}`));
            if (hole) fail(`${plan.id} can be entered while shut, around ${hole.x},${hole.y}, player ${start.x},${start.y}`);
            const chest = em().actors.find(a => a.type === 'wooden_chest' && interior.some(t => t.x === a.x && t.y === a.y));
            if (!chest?.inventory.length) fail(`${plan.id} has no prize`);
            // Some floors start the player across lava from everything else. That's the
            // map's doing (machine-check.mjs proves machines don't split floors), so
            // there's nothing to solve on foot.
            if (!reached.has(`${outside.x},${outside.y}`)) {
                if (walkable(engine, start, true, true).has(`${outside.x},${outside.y}`)) acrossLava++;
                else fail(`${plan.id}'s door can't be reached`);
                continue;
            }

            // Leave and come back before solving it.
            engine.turnEngine?.lock();
            engine.saveFloorState();
            await engine.restoreFloor(floor, em().player.serialize(), 'resume');
            engine.turnEngine?.lock();
            if (!lock()?.hasAttribute('locked') || !engine.mapManager.isMachineTile(door.x, door.y)) fail(`${plan.id} lost its lock on return`);

            const hero = em().player;
            hero.stats.health.current = hero.stats.health.max;
            const put = (x, y) => em().moveEntity ? em().moveEntity(hero, x, y) : Object.assign(hero, { x, y });
            const kind = plan.def.entrance.kind;
            if (kind === 'key') {
                // On the floor, carried by a creature, or in another machine.
                const fits = (i) => i.type === 'key' && i.getAttribute('lock_color') === lock().getAttribute('lock_color');
                const holder = em().actors.find(a => !a.isDead && a.inventory.some(fits));
                const key = em().items.find(fits) ?? holder?.inventory.find(fits);
                if (!key) { fail(`${plan.id} has no key`); continue; }
                const at = plan.keyHolder?.outside ?? holder ?? key;
                if (!reached.has(`${at.x},${at.y}`)) fail(`${plan.id}'s key can't be reached`);
                if (holder) hero.holdItem(holder.inventory.splice(holder.inventory.indexOf(key), 1)[0]);
                else hero.pickUpItem(key);
                const where = plan.keyHolder ? 'machine' : holder ? 'creature' : 'floor';
                keys[where] = (keys[where] || 0) + 1;
            } else {
                const lever = em().actors.find(a => a.hasAttribute('switchable') && a.getAttribute('machine_id') === `${plan.name}_door`);
                if (!lever) { fail(`${plan.id} has no lever`); continue; }
                const beside = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dy]) => reached.has(`${lever.x + dx},${lever.y + dy}`));
                if (!beside) { fail(`${plan.id}'s lever can't be reached`); continue; }
                put(lever.x + beside[0], lever.y + beside[1]);
                lever.reveal();    // as searching would
                hero.tryMove(lever.x, lever.y);
            }

            // A random teleport leaves a shut machine, and never lands in one.
            const inside = interior.find(t => !em().getSolidActorAt(t.x, t.y));
            for (let i = 0; i < 40; i++) {
                put(inside.x, inside.y);
                if (i % 2) hero.executeItemEffect(null, 'teleport');
                else engine.applyEffectToTarget(hero, { teleport_target: true }, hero, null, { quiet: true });
                if (engine.mapManager.isMachineTile(hero.x, hero.y)) { fail(`a teleport landed in ${plan.id}`); break; }
            }
            put(outside.x, outside.y);
            for (let i = 0; i < 2 && !lock()?.hasAttribute('open'); i++) hero.tryMove(door.x, door.y);
            if (!lock()?.hasAttribute('open')) fail(`${plan.id} didn't open`);
        }
    }
    print(`seed ${seed}: ${JSON.stringify(built)}, keys ${JSON.stringify(keys)}, ${acrossLava} across lava, ${failures.length} failures`);
    failures.slice(0, 6).forEach(f => print(`  ${f}`));
    return failures.length;
}

/** Everywhere the player can walk, opening unlocked doors, and secret ones if `searching`. */
function walkable(engine, start, searching = false, lava = false) {
    const em = engine.entityManager;
    const floor = engine.mapManager.floorMap;
    const seen = new Set([`${start.x},${start.y}`]);
    const queue = [[start.x, start.y]];
    while (queue.length) {
        const [x, y] = queue.pop();
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx, ny = y + dy, id = `${nx},${ny}`;
            if (seen.has(id)) continue;
            if (dx && dy && (em.blocksDiagonalAt(x, ny) || em.blocksDiagonalAt(nx, y))) continue;
            const here = em.getActorsAt(nx, ny).filter(a => !a.isDead);
            if (!floor[ny]?.[nx] && !here.some(a => a.hasAttribute('platform'))) continue;
            if (!lava && here.some(a => a.hasAttribute('hazard') && !a.hasAttribute('deep'))) continue;
            if (here.some(a => a.hasAttribute('solid') && !a.personality && (!a.hasAttribute('openable') || a.hasAttribute('locked')
                    || (a.hasAttribute('hidden') && !searching)))) continue;
            seen.add(id);
            queue.push([nx, ny]);
        }
    }
    return seen;
}
