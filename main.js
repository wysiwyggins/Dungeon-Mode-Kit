/**
 * Dungeon Mode Kit - entry point. Game pages load this one module (after the
 * lib/ scripts); it pulls in the rest of the engine through its imports and
 * exposes initializeGame() plus the console debug helpers on window.
 */

import { DungeonEngine } from './engine/dungeon-engine.js';
import { Item } from './engine/item.js';
import { Prototype } from './engine/prototype.js';
import { isWorkspacePrototype, ensureWorkspaceServer } from './core/workspace-playtest.js';
import { clearScores } from './core/headstones.js';
import { readSavedGame, removeSavedGame, savedGamesSupported } from './core/saved-games.js';

// ============================================================================
// INITIALIZATION
// ============================================================================

let engine = null;

/**
 * Start a prototype in the engine, first asking whether to continue its saved
 * game if it has one. Returns once the question is up; the answer does the loading.
 * One saved game per launched prototype (core/saved-games.js); startNew (?new,
 * the editors' Playtest link, or ?seed=) starts a new run, which replaces it.
 */
async function startPrototype(prototypeName, { startNew = false } = {}) {
    // An editor workspace (ws~<name>) is served from browser storage by a
    // service worker, which has to control the page before anything loads.
    if (isWorkspacePrototype(prototypeName)) await ensureWorkspaceServer();

    engine.saveKey = prototypeName;
    const saved = startNew ? null : await readSavedGame(prototypeName);
    // Saves belong to the origin, so localhost and 127.0.0.1 (or another port) don't share them.
    console.log(startNew
        ? `Saved game "${prototypeName}": starting a new run (?new or ?seed=), which replaces any save.`
        : saved
            ? `Saved game "${prototypeName}" found at ${location.origin}: floor ${saved.currentFloor}, saved ${saved.savedAt}.`
            : `No saved game "${prototypeName}" at ${location.origin}${savedGamesSupported() ? '' : ' (this page can\'t use browser storage)'}.`);
    if (saved) {
        try {
            await engine.askToContinue(saved, {
                onContinue: () => continueSavedGame(prototypeName, saved),
                onNew: () => engine.startNewRun(prototypeName),
            });
        } catch (e) {
            await replaceUnusableSave(prototypeName, e);
        }
        return;
    }
    await engine.loadPrototype(prototypeName);
}

async function continueSavedGame(prototypeName, saved) {
    engine.cleanup();
    try {
        await engine.resumeGame(saved);
    } catch (e) {
        await replaceUnusableSave(prototypeName, e);
    }
}

/**
 * A save from an older version of the prototype's data, say. It can't be fixed,
 * so drop it, say so and start a new game rather than failing every load.
 */
async function replaceUnusableSave(prototypeName, error) {
    console.error('Saved game could not be resumed:', error);
    await removeSavedGame(prototypeName);
    window.alert(`Your saved game couldn't be loaded (${error.message}), so a new game will start.`);
    await engine.startNewRun(prototypeName);
}

async function initializeGame() {
    const gameContainer = document.getElementById('game');
    
    try {
        console.log('Starting game initialization...');
        
        // Clear any existing content
        gameContainer.innerHTML = '';
        
        // Parse URL parameters early — needed for seed before any RNG consumption
        const urlParams = new URLSearchParams(window.location.search);

        // Seed the RNG before anything else (loadGlobalData, map generation, etc.)
        const urlSeed = urlParams.get('seed');
        const seed = urlSeed ? Number(urlSeed) : Date.now();
        ROT.RNG.setSeed(seed);
        console.log(`RNG seeded: ${seed}${urlSeed ? ' (from URL)' : ' (generated)'}`);

        engine = new DungeonEngine();
        window.engine = engine; // module scope isn't visible from the devtools console

        engine.currentSeed = seed;
        await engine.initialize();

        // Determine which prototype to load (priority order):
        // 1. URL parameter: ?prototype=labyrinth
        // 2. Data attribute on game container: <div id="game" data-prototype="labyrinth">
        // 3. Global config object: window.DUNGEON_CONFIG = { prototype: 'labyrinth' }
        // 4. Default: 'default'
        const urlPrototype = urlParams.get('prototype');
        const dataPrototype = gameContainer.dataset.prototype;
        const configPrototype = window.DUNGEON_CONFIG?.prototype;

        // Normalize prototype name - extract just the name if a full path was provided
        const normalizePrototypeName = (name) => {
            if (!name) return null;
            // Remove leading slashes and any path prefix, keep only the last segment
            return name.replace(/^\/+/, '').split('/').pop();
        };

        const rawPrototype = urlPrototype || dataPrototype || configPrototype || 'default';
        const firstPrototype = normalizePrototypeName(rawPrototype);
        console.log(`Loading prototype: ${firstPrototype} (source: ${urlPrototype ? 'URL' : dataPrototype ? 'data-attribute' : configPrototype ? 'config' : 'default'})`);

        await startPrototype(firstPrototype, { startNew: urlParams.has('new') || !!urlSeed });

        // Save when the player leaves: hiding the tab is the last reliable moment.
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') engine.autosave();
        });
        window.addEventListener('pagehide', () => engine.autosave());
        
        console.log('Game initialized successfully');
    } catch (error) {
        console.error('Failed to initialize game:', error);
        gameContainer.innerHTML = `
            <div style="color: red; padding: 20px; font-family: monospace;">
                <h2>Failed to Initialize Game</h2>
                <p><strong>Error:</strong> ${error.message}</p>
                <pre style="background: #f5f5f5; padding: 10px; overflow: auto;">${error.stack}</pre>
                <button onclick="initializeGame()" style="margin-top: 10px; padding: 10px 20px; cursor: pointer;">
                    Try Again
                </button>
            </div>
        `;
    }
}

// Manual initialization - uncomment to enable auto-start
// if (document.readyState === 'loading') {
//     document.addEventListener('DOMContentLoaded', initializeGame);
// } else {
//     initializeGame();
// }

// For debugging: expose initialization function to console
window.initializeGame = initializeGame;

// Level loading utilities for developer console
// This confuses the terms 'level' and 'prototype,' since originally there were only single floor prototypes which we could assign depth to, now there are multi floor prototypes.
// we should have a loadPrototype debug function and a loadFloor for a floor in that prototype
const levelsByDepth = [
    { name: 'test', description: 'Test Prototype' },
    { name: 'labyrinth', description: 'Cretan Labyrinth' }
];

window.loadLevel = async (levelIdentifier) => {
    if (!engine) {
        console.error('Engine not initialized. Run initializeGame() first.');
        return;
    }

    let prototypeName;

    // Check if it's a number (depth) or string (name)
    if (typeof levelIdentifier === 'number') {
        const depth = levelIdentifier;
        if (depth < 0 || depth >= levelsByDepth.length) {
            console.error(`Invalid depth: ${depth}. Valid range: 0-${levelsByDepth.length - 1}`);
            window.listLevels();
            return;
        }
        prototypeName = levelsByDepth[depth].name;
        console.log(`Loading depth ${depth}: ${prototypeName}`);
    } else {
        prototypeName = levelIdentifier;
        console.log(`Loading level: ${prototypeName}`);
    }

    // Save the game being left, then switch to the new prototype's own save
    // (or a new run), the same way the page does when it opens one.
    await engine.autosave();
    engine.cleanup();
    engine.resetRunFlags();
    await startPrototype(prototypeName);

    // Keep the address in step so reloading the page reopens this prototype.
    const url = new URL(window.location.href);
    url.searchParams.set('prototype', prototypeName);
    url.searchParams.delete('new');
    url.searchParams.delete('seed');
    history.replaceState(null, '', url);
};

window.listLevels = () => {
    const levels = levelsByDepth.map((level, depth) => ({
        depth,
        name: level.name,
        description: level.description
    }));
    console.table(levels);
    console.log('Use loadLevel(depth) or loadLevel("name") to load a level');
    return levels;
};

window.giveItem = (itemType, count = 1) => {
    if (!engine) {
        console.error('Engine not initialized.');
        return;
    }
    const player = engine.entityManager.player;
    if (!player) {
        console.error('No player found.');
        return;
    }
    const itemData = engine.currentPrototype.getItemData(itemType);
    if (!itemData) {
        console.error(`Item type '${itemType}' not found.`);
        return;
    }
    for (let i = 0; i < count; i++) {
        // Re-resolve each time so `giveItem('potion', 3)` rolls three potions
        // rather than three copies of one.
        const rolled = engine.currentPrototype.getItemData(itemType) || itemData;
        const item = new Item(-1, -1, rolled.id || itemType, rolled, engine);
        item.owner = player;
        player.inventory.push(item);
    }
    console.log(`Gave ${count}x ${itemData.name || itemType} to ${player.name}`);
};

// Forget the current prototype's headstones and best score in this browser.
window.clearHeadstones = () => {
    const name = engine?.currentPrototype?.name;
    if (!name) {
        console.error('Engine not initialized.');
        return;
    }
    clearScores(name);
    console.log(`Headstones and best score cleared for "${name}".`);
};

window.goToFloor = async (floorNumber) => {
    if (!engine) {
        console.error('Engine not initialized.');
        return;
    }
    const totalFloors = engine.getTotalFloors();
    if (floorNumber < 1 || floorNumber > totalFloors) {
        console.error(`Invalid floor: ${floorNumber}. Valid range: 1-${totalFloors}`);
        return;
    }
    const prototypeName = engine.currentPrototype.name;
    engine.cleanup();
    const prototypeConfig = await engine.loadPrototypeConfig(prototypeName);
    engine.currentPrototype = new Prototype(prototypeName, prototypeConfig, engine);
    await engine.currentPrototype.loadAssets();
    engine.currentFloor = floorNumber;
    engine.floorStates.clear();
    engine.pendingFallenActors.clear();
    engine.pendingFallenItems.clear();
    engine.pendingStairFollowers.clear();
    engine.sealedDownFloors.clear();
    engine.mappedFloors.clear();
    await engine.loadFloor(floorNumber, 'from_above');
    console.log(`Jumped to floor ${floorNumber}/${totalFloors}`);
};

// Debug: render the win screen directly with an arbitrary message, without
// having to satisfy any win conditions. Routes through the same
// RenderSystem.showWinScreen() path the real win uses, so it exercises the
// line-wrapping. Pass a long string to test wrapping; omit for a default one.
window.testWinScreen = (message) => {
    if (!engine) {
        console.error('Engine not initialized.');
        return;
    }
    if (!engine.renderer) {
        console.error('Renderer not ready.');
        return;
    }
    const text = message ??
        'You have triumphed over the endless dark and carried the amulet of yendor back into the light of day, and this sentence is deliberately far wider than the viewport so the wrapping can be seen.';
    // Mirror buildWinScreenLines: a single message line (wrapping happens in showWinScreen).
    engine.renderer.showWinScreen(engine.viewportWidth, engine.viewportHeight, [text]);
    console.log(`Win screen rendered with message (${text.length} chars). Call location.reload() to dismiss.`);
};

// Debug: open the book view with `count` generated entries, to try pagination.
// Every third entry has an icon, some are colored, and entry 7 is long enough
// to be cut off. Esc closes; arrow keys or the corner buttons turn pages.
window.testBook = async (count = 60) => {
    if (!engine?.interfaceManager || !engine.renderer) {
        console.error('Engine not initialized.');
        return;
    }
    const entries = Array.from({ length: count }, (_, i) => {
        const n = i + 1;
        let text = `Entry ${n}`;
        if (n % 5 === 0) text = `Entry ${n} [c=#C77A1F](amber)[/c]`;
        if (n === 7) text = `Entry ${n} has a name far too long to fit on one page of the book`;
        return n % 3 === 0 ? { text, tile: n % 2 ? 'WHITE_KEY' : 'SKULL' } : text;
    });
    await engine.interfaceManager.openBook(entries, {
        onClose: () => console.log('Book closed.')
    });
    const book = engine.interfaceManager.book;
    if (book) {
        console.log(`Book open: ${count} entries, ${book.perPage} per page, `
            + `${engine.interfaceManager.bookSpreadCount()} spread(s).`);
    }
};

// Debug: open the text input window. Takes the same options as
// InputManager.openTextInput; with none, a name prompt with Submit/Cancel.
//   testTextInput({ prompt: 'Epitaph', maxLength: 60, width: 24, buttons: ['submit'] })
//   testTextInput({ buttons: [] })   // keyboard only: Enter / Esc
// window.testTextInput = async (options = {}) => {
//     if (!engine?.inputManager) {
//         console.error('Engine not initialized.');
//         return;
//     }
//     const result = await engine.inputManager.openTextInput({
//         prompt: 'Enter a name',
//         buttons: ['submit', 'cancel'],
//         ...options
//     });
//     console.log(result === null ? 'Text input cancelled.' : `Text input submitted: "${result}"`);
//     return result;
// };

console.log('Dungeon Mode Kit loaded. Call initializeGame() to start.');
console.log('Level utilities: listLevels(), loadLevel("prototypeName"), giveItem("itemType", count), goToFloor(n), clearHeadstones()');
console.log('Debug: testWinScreen("optional custom message") — render the win screen to test line-wrapping.');
console.log('Debug: testBook(count) — open the book view with generated entries to test pagination.');
// console.log('Debug: testTextInput({ prompt, maxLength, width, buttons }) — open the text input window.');
