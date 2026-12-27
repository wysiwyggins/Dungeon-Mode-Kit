/**
 * What a scored prototype keeps in this browser between runs: its best score, and
 * the headstones players have inscribed on reaching one. Kept in localStorage under
 * the prototype's name, so a workspace playtest ("ws~<name>") has its own.
 * Storage can be switched off, as in some embedded pages; everything here then
 * reads as empty and reports that it wasn't saved.
 */

const DEFAULT_MAX = 10;

const bestKey = (prototype) => `dmk.best.${prototype}`;
const stonesKey = (prototype) => `dmk.headstones.${prototype}`;

export function readBestScore(prototype) {
    try {
        return Number(localStorage.getItem(bestKey(prototype))) || 0;
    } catch {
        return 0;
    }
}

/** @returns {boolean} Whether it was saved */
export function writeBestScore(prototype, score) {
    try {
        localStorage.setItem(bestKey(prototype), String(score));
        return true;
    } catch {
        return false;
    }
}

/**
 * The prototype's headstones, best score first.
 * @returns {Array<{name: string, epitaph: string, score: number, floor: number,
 *   x: number, y: number, width: number, height: number, date: string}>}
 */
export function readHeadstones(prototype) {
    try {
        const stones = JSON.parse(localStorage.getItem(stonesKey(prototype)));
        return Array.isArray(stones) ? stones.filter(s => s?.name) : [];
    } catch {
        return [];
    }
}

/**
 * Add a headstone, dropping the lowest scores past `max`.
 * @returns {boolean} Whether it was saved
 */
export function addHeadstone(prototype, stone, max = DEFAULT_MAX) {
    const stones = [stone, ...readHeadstones(prototype)]
        .sort((a, b) => b.score - a.score)
        .slice(0, max);
    try {
        localStorage.setItem(stonesKey(prototype), JSON.stringify(stones));
        return true;
    } catch {
        return false;
    }
}

/** Forget the prototype's headstones and its best score. */
export function clearScores(prototype) {
    try {
        localStorage.removeItem(stonesKey(prototype));
        localStorage.removeItem(bestKey(prototype));
    } catch { /* nothing was kept */ }
}
