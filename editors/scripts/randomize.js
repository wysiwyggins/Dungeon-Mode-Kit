/* =========================================================================
   randomize.js — what the Randomize buttons roll
   -------------------------------------------------------------------------
   Plain functions that return new settings; nothing here touches the page.
   The button itself is randomizeButton() in proto-widgets.js. Ranges stay near
   the engine's own defaults (architect/procedural.js), so a roll is a usable
   starting point rather than an extreme.

   Shared by the prototype and biome editors (mapGeneratorBody is).
   ========================================================================= */
"use strict";

const Randomize = (() => {
    const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
    // A random multiple of `increment` above min, up to max.
    const randomStep = (min, max, increment) =>
        min + increment * randomInt(0, Math.round((max - min) / increment));
    const chance = (probability) => Math.random() < probability;
    // [min, max] with each end rolled in its own window.
    const randomRange = (minWindow, maxWindow) => [randomInt(...minWindow), randomInt(...maxWindow)];

    function sample(list, count) {
        const remaining = [...list];
        const picked = [];
        while (remaining.length && picked.length < count) {
            picked.push(remaining.splice(randomInt(0, remaining.length - 1), 1)[0]);
        }
        return picked;
    }

    function spawnTable(ids, maxCount) {
        const table = {};
        for (const id of sample(ids, randomInt(3, 5))) {
            const min = randomInt(1, 2);
            const max = randomInt(min, maxCount);
            table[id] = { chance: randomStep(30, 100, 10), min, max };
        }
        return table;
    }

    /* The map generators' options, minus size and wall types (the button keeps
       those). A type that isn't here has nothing to roll. */
    const MAP_OPTIONS = {
        dungeon() {
            const options = {
                corridorChance: randomStep(15, 60, 5),
                corridorLength: randomRange([2, 4], [6, 10]),
                loopMinDistance: randomInt(12, 28),
                maxLoops: randomInt(2, 8),
                roomWeights: {
                    rectangle: randomStep(10, 50, 5), cross: randomStep(5, 40, 5),
                    circular: randomStep(5, 30, 5), cavern: randomStep(5, 40, 5),
                },
            };
            if (chance(0.4)) {
                options.lakes = { count: randomRange([1, 1], [1, 3]), types: ['water'], minSize: randomInt(10, 20), maxSize: randomInt(40, 70) };
                options.bridges = { max: randomInt(1, 3) };
            }
            return options;
        },
        palladian: () => ({
            bayColumns: [3, chance(0.5) ? 5 : 7],
            bayRows: [2, randomInt(3, 4)],
            bayWidth: randomRange([4, 5], [8, 11]),
            bayHeight: randomRange([4, 5], [7, 9]),
            centralBias: randomStep(110, 200, 10),
            mergeChance: randomStep(20, 70, 5),
            sanctumChance: randomStep(40, 100, 10),
            porticoStyle: sample(['prostyle', 'in_antis'], 1)[0],
        }),
        digger: () => ({
            roomWidth: randomRange([3, 5], [7, 12]),
            roomHeight: randomRange([3, 4], [5, 8]),
            corridorLength: randomRange([2, 4], [6, 10]),
            dugPercentage: randomStep(20, 45, 5) / 100,
        }),
        cellular: () => ({
            probability: randomStep(40, 50, 5) / 100,
            iterations: randomInt(3, 6),
        }),
    };

    return {
        creatures: (ids) => spawnTable(ids, 4),
        items: (ids) => spawnTable(ids, 3),
        catalog(categories) {
            const catalog = {};
            for (const category of sample(categories, randomInt(3, 5))) catalog[category] = { weight: randomStep(10, 60, 10) };
            return catalog;
        },
        budget: () => ({ base: randomInt(1, 4), extra_chance: randomStep(20, 70, 10), max_extra: randomInt(1, 4) }),
        canRollMap: (type) => type in MAP_OPTIONS,
        mapOptions: (type) => MAP_OPTIONS[type](),
        traps() { const min = randomInt(0, 2); return { min, max: min + randomInt(1, 4) }; },
        fungus() { const min = randomInt(1, 4); return { min, max: min + randomInt(1, 5), tall_chance: randomStep(0, 50, 5) / 100 }; },
    };
})();
