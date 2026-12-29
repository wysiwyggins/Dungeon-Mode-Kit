#!/usr/bin/env node
//
// Checks that machines (data/machines.json) never cut a floor up.
//
//   node tools/machine-check.mjs                  # every biome with a map generator
//   node tools/machine-check.mjs --seeds=200      # more maps per biome (default 60)
//   node tools/machine-check.mjs --biome=caves    # just one
//
// Each biome runs in its own process. For every seed it claims a room for each
// machine, then checks the floor independently of the code that chose the room:
//   - closing every machine leaves the rest of the floor as connected as it was
//   - each room can be entered only through its door
//   - keys and levers have open ground to go on
// Exits 1 if any check fails.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const arg = (name) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1];
const SEEDS = Number(arg('seeds') ?? 60);
const biomes = require('../data/biomes.json');
const machines = require('../data/machines.json');

if (arg('biome')) checkBiome(arg('biome'));
else {
    const names = Object.keys(biomes).filter(name => biomes[name].map_generator);
    const codes = await Promise.all(names.map(name => new Promise((resolve) => {
        spawn(process.execPath, [fileURLToPath(import.meta.url), `--biome=${name}`, `--seeds=${SEEDS}`],
            { stdio: 'inherit' }).on('close', resolve);
    })));
    process.exitCode = codes.some(Boolean) ? 1 : 0;
}

function checkBiome(name) {
    const { loadArchitect } = require('./load-architect.js');
    const { Architect, ROT, out } = loadArchitect();
    const key = (x, y) => `${x},${y}`;
    const actors = require('../data/actors.json');
    let placed = 0, wanted = 0;
    const failures = [];

    // Tiles that can be stood on, counting what can be opened up by searching or shoving.
    const standable = (a) => {
        const walls = new Set([...a.pendingWallSpawns, ...a.pendingTorchSpawns, ...a.pendingBrazierSpawns,
            ...a.pendingHiddenLeverSpawns].map(t => key(t.x, t.y)));
        const hazards = new Set(a.pendingLiquidSpawns.filter(t => actors[t.type]?.attributes?.hazard).map(t => key(t.x, t.y)));
        const floor = a.floorMap.flatMap((row, y) => row.flatMap((tile, x) => (tile?.tileId ? [{ x, y }] : [])));
        return new Set([...floor, ...a.pendingBridgeSpawns, ...a.pendingCollapsingFloorSpawns]
            .map(t => key(t.x, t.y)).filter(k => !walls.has(k) && !hazards.has(k)));
    };
    const flood = (start, tiles, diagonal) => {
        const seen = new Set([start]);
        const queue = [start];
        while (queue.length) {
            const [x, y] = queue.pop().split(',').map(Number);
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
                if (!diagonal && dx && dy) continue;
                const next = key(x + dx, y + dy);
                if (tiles.has(next) && !seen.has(next)) { seen.add(next); queue.push(next); }
            }
        }
        return seen;
    };

    for (let seed = 1; seed <= SEEDS; seed++) {
        ROT.RNG.setSeed(seed);
        const a = new Architect({ width: 60, height: 50, config: { getActorData: id => actors[id] } });
        a.generateProceduralMap(structuredClone(biomes[name].map_generator));
        const before = standable(a);
        const groundBefore = a.openGround();
        const rooms = [];
        for (const def of Object.values(machines).filter(m => !m.area)) {
            wanted++;
            const room = a.claimMachineRoom(def.room);
            if (room) { rooms.push(room); placed++; }
        }
        if (!rooms.length) continue;

        const after = standable(a);
        const machineTiles = new Set(rooms.flatMap(r => [...r.interior, r.door]).map(t => key(t.x, t.y)));
        const rest = new Set([...after].filter(k => !machineTiles.has(k)));
        // Each part of the old floor must still be one part.
        const unseen = new Set(before);
        while (unseen.size) {
            const part = flood(unseen.values().next().value, before);
            for (const k of part) unseen.delete(k);
            const left = [...part].filter(k => rest.has(k));
            const reached = left.length ? flood(left[0], rest) : null;
            if (left.some(k => !reached.has(k))) failures.push(`seed ${seed}: floor split`);
        }
        const ground = a.openGround();
        // What was open ground still is, apart from the machines and the walls sealing them.
        const lost = [...groundBefore].filter(k => rest.has(k) && !ground.has(k)).length;
        if (lost) failures.push(`seed ${seed}: ${lost} tiles are no longer open ground`);
        for (const r of rooms) {
            if (!before.has(key(r.door.x, r.door.y))) failures.push(`seed ${seed}: no floor under the door at ${key(r.door.x, r.door.y)}`);
            const inside = key(r.inside.x, r.inside.y);
            const sealed = new Set(after);
            sealed.delete(key(r.door.x, r.door.y));
            if (flood(inside, sealed, true).size !== r.interior.length) failures.push(`seed ${seed}: room at ${inside} leaks`);
            if (!ground.has(key(r.outside.x, r.outside.y))) failures.push(`seed ${seed}: door at ${key(r.door.x, r.door.y)} can't be reached`);
        }
    }
    out.log(`${name.padEnd(12)} ${SEEDS} maps, ${placed} of ${wanted} machines placed, ${failures.length} failures`);
    for (const f of failures.slice(0, 5)) out.log(`  ${f}`);
    if (failures.length) process.exitCode = 1;
}
