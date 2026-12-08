/**
 * Sliced tilemaps: small Tiled maps (assets/tilemaps/*.tmj) drawn stretched to an
 * arbitrary size, like a 9-slice. Named columns and rows repeat to fill the space;
 * every other column and row is drawn once at its natural size.
 */

import { BASE_PATH } from '../core/util.js';

const tilemapCache = new Map();

/**
 * Fetch and parse a tilemap from assets/tilemaps/, once per name.
 * @param {string} name - File name without the .tmj extension (e.g. 'book')
 * @returns {Promise<Object>} The parsed Tiled map
 */
export async function loadTilemap(name) {
    if (!tilemapCache.has(name)) {
        const promise = fetch(`${BASE_PATH}/assets/tilemaps/${name}.tmj`)
            .then(res => {
                if (!res.ok) throw new Error(`Tilemap '${name}' not found (${res.status})`);
                return res.json();
            })
            .catch(err => {
                tilemapCache.delete(name); // let a later call retry
                throw err;
            });
        tilemapCache.set(name, promise);
    }
    return tilemapCache.get(name);
}

/**
 * Map each index along one axis of the stretched output to a source index.
 * Fixed indices appear once; the leftover space is split evenly among the
 * stretch indices (each at least once), with any remainder going to the later
 * ones. A target smaller than the source clamps to the source's natural size.
 *
 * @param {number} srcLen - Source length in tiles
 * @param {number} targetLen - Desired length in tiles
 * @param {number[]} stretch - Source indices that repeat
 * @returns {number[]} Source index for each target index
 */
export function sliceIndices(srcLen, targetLen, stretch) {
    const stretchSet = new Set(stretch.filter(i => i >= 0 && i < srcLen));
    const fixed = srcLen - stretchSet.size;
    const count = stretchSet.size;
    const fill = Math.max(count, targetLen - fixed);
    const base = count ? Math.floor(fill / count) : 0;
    const remainder = count ? fill - base * count : 0;

    const out = [];
    let ordinal = 0;
    for (let i = 0; i < srcLen; i++) {
        if (!stretchSet.has(i)) {
            out.push(i);
            continue;
        }
        // The last `remainder` stretch indices each take one extra.
        const repeats = base + (ordinal >= count - remainder ? 1 : 0);
        for (let r = 0; r < repeats; r++) out.push(i);
        ordinal++;
    }
    return out;
}

/**
 * Build a container of tile sprites showing `map` stretched to width×height tiles.
 *
 * @param {Object} engine - The engine (for its renderer and Tiled GID parser)
 * @param {Object} map - Parsed Tiled map
 * @param {Object} options
 * @param {number} options.width - Output width in tiles
 * @param {number} options.height - Output height in tiles
 * @param {number[]} [options.stretchColumns] - Source columns that repeat horizontally
 * @param {number[]} [options.stretchRows] - Source rows that repeat vertically
 * @param {boolean} [options.flipH] - Mirror the whole map left to right (e.g. a
 *   forward button reused as a back button)
 * @returns {PIXI.Container} With `_cols`/`_rows`: the source index of each target
 *   column/row, and `_tileWidth`/`_tileHeight`
 */
export function buildSlicedTilemap(engine, map, { width, height, stretchColumns = [], stretchRows = [], flipH = false }) {
    const renderer = engine.renderer;
    const cols = sliceIndices(map.width, width, stretchColumns);
    const rows = sliceIndices(map.height, height, stretchRows);
    if (flipH) cols.reverse();

    const container = new PIXI.Container();
    for (const layer of map.layers || []) {
        if (layer.type !== 'tilelayer' || layer.visible === false) continue;
        const layerContainer = new PIXI.Container();
        layerContainer.alpha = layer.opacity ?? 1;
        for (let y = 0; y < rows.length; y++) {
            for (let x = 0; x < cols.length; x++) {
                const raw = layer.data[rows[y] * layer.width + cols[x]];
                if (!raw) continue;
                const tile = engine.mapManager.parseTileGID(raw);
                // Mirroring a diagonally flipped tile flips it vertically, as in Tiled.
                if (flipH) {
                    if (tile.flipD) tile.flipV = !tile.flipV;
                    else tile.flipH = !tile.flipH;
                }
                if (tile.tileId > 0) {
                    layerContainer.addChild(renderer.createTileSprite(tile, x, y));
                }
            }
        }
        container.addChild(layerContainer);
    }

    container._cols = cols;
    container._rows = rows;
    container._tileWidth = cols.length;
    container._tileHeight = rows.length;
    return container;
}

/**
 * The run of target cells a stretched source index fills.
 * @param {number[]} mapping - A `_cols` or `_rows` array from buildSlicedTilemap
 * @param {number} srcIndex - The source column or row
 * @returns {{start: number, length: number}} length 0 if it doesn't appear
 */
export function stretchSpan(mapping, srcIndex) {
    const start = mapping.indexOf(srcIndex);
    if (start < 0) return { start: 0, length: 0 };
    return { start, length: mapping.lastIndexOf(srcIndex) - start + 1 };
}
