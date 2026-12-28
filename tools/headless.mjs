// Runs the real engine in Node, for checks that need a loaded floor and real turns.
// Graphics, sound and the page are stubs that accept anything.
//
//   import { startEngine } from './headless.mjs';
//   const engine = await startEngine('dungeon', { seed: 3 });
//   engine.inputManager.onPlayerAction()   // take a turn
//
// `machines`, `config` and `actors` replace or add to what's loaded from disk.

/* global ROT */

import { readFile, access } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

/** An object that can be called, constructed, read and written to any depth. */
function stub() {
    const own = new Map();
    return new Proxy(function () {}, {
        get(_, key) {
            if (own.has(key)) return own.get(key);
            if (key === Symbol.toPrimitive) return () => 0;
            if (key === Symbol.iterator) return function* () {};
            if (key === 'then') return undefined;
            if (key === 'length') return 0;
            const child = stub();
            own.set(key, child);
            return child;
        },
        set(_, key, value) { own.set(key, value); return true; },
        has: () => true,
        apply: () => stub(),
        construct: () => stub(),
    });
}

const quiet = { log: console.log, warn: console.warn, error: console.error };
export const print = quiet.log.bind(console);
/** Warnings and errors since the last startEngine. */
export const problems = [];

function setUpGlobals() {
    if (globalThis.ROT) return;
    globalThis.ROT = require(path.join(ROOT, 'lib/rot.js'));
    globalThis.PIXI = stub();
    globalThis.PIXI.Loader.shared.loading = false;
    globalThis.PIXI.Loader.shared.load = (done) => done?.();
    globalThis.document = stub();
    globalThis.window = globalThis;
    globalThis.innerWidth = 1600;
    globalThis.innerHeight = 1200;
    globalThis.location = { search: '', origin: 'headless', pathname: '/' };
    globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
    for (const name of ['Howl', 'Howler', 'createjs', 'Image', 'inkjs']) globalThis[name] = stub();
    globalThis.addEventListener = () => {};
    globalThis.removeEventListener = () => {};
    globalThis.requestAnimationFrame = (fn) => setImmediate(() => fn(performance.now()));
    globalThis.cancelAnimationFrame = () => {};
    globalThis.fetch = async (url, options = {}) => {
        // BASE_PATH is worked out from core/util.js's own file:// address.
        const file = path.resolve(ROOT, decodeURIComponent(String(url).split('?')[0].replace(/^file:\/\//, '')));
        try {
            await access(file);
        } catch {
            return { ok: false, status: 404, json: async () => { throw new Error(`404 ${file}`); } };
        }
        if (options.method === 'HEAD') return { ok: true, status: 200 };
        const text = await readFile(file, 'utf8');
        return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
    };
    const note = (...args) => {
        const text = args.map(String).join(' ');
        if (!text.includes('MODULE_TYPELESS')) problems.push(text);
    };
    console.log = () => {};
    console.warn = note;
    console.error = note;
}

export async function startEngine(prototype, { seed = 1, machines, actors, config } = {}) {
    setUpGlobals();
    problems.length = 0;
    const { DungeonEngine } = await import('../engine/dungeon-engine.js');
    DungeonEngine.prototype.revealFloor = function (startGameplay) { startGameplay(); };
    ROT.RNG.setSeed(seed);
    Math.random = () => ROT.RNG.getUniform();

    const engine = new DungeonEngine({});
    await engine.initialize();
    Object.assign(engine.globalMachines, machines);
    Object.assign(engine.globalActors, actors);
    if (config) {
        const load = engine.loadPrototypeConfig;
        engine.loadPrototypeConfig = async function (name) { return { ...await load.call(this, name), ...config }; };
    }
    ROT.RNG.setSeed(seed);
    await engine.loadPrototype(prototype);
    return engine;
}
