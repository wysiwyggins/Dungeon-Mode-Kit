/**
 * InterfaceManager methods: the book view, a full-canvas two-page spread that
 * lists entries in two columns and turns pages when they don't all fit.
 *
 * The book's background is assets/tilemaps/book.tmj, stretched to the canvas:
 * source column 1 is the left page body, column 4 the right, and row 2 the
 * body height (row 0 is padding, row 1 the top edge). Page-turn buttons are
 * their own tilemaps: book_page_button_right.tmj (forward) in the bottom-right
 * corner and book_page_button_left.tmj (back) in the bottom-left, each padded
 * one tile from the edges. Every page leaves the buttons' rows empty, so a page
 * holds the same number of entries whether or not a button shows.
 *
 * Turning a page wipes diagonally across one column, then the other, showing
 * the new entries behind the same edge that clears the old ones.
 *
 * One book is open at a time; its state lives in `this.book`.
 */

import { TILE_HEIGHT, TILE_WIDTH } from '../core/util.js';
import { buildSlicedTilemap, loadTilemap, stretchSpan } from './sliced-tilemap.js';

const BOOK_BOX_ID = 'book';
const BOOK_MAP = 'book';
const BOOK_STRETCH_COLUMNS = [1, 4];
const LEFT_PAGE_COLUMN = 1;
const RIGHT_PAGE_COLUMN = 4;
const BODY_ROW = 2;
const BOOK_STRETCH_ROWS = [BODY_ROW];
const FORWARD_BUTTON_MAP = 'book_page_button_right';
const BACK_BUTTON_MAP = 'book_page_button_left';
const BUTTON_MARGIN = 1; // tiles between a button and the box's edges
const ICON_COLUMNS = 2;  // an icon and a space before the entry's text

// How each column wipes when a page turns, by direction, as [left, right]:
// `order` 0 goes first, and the wipe starts in the corner `fromRight`/`fromBottom`
// name and ends in the opposite one.
const WIPES = {
    1: [
        { order: 1, fromRight: true, fromBottom: false },
        { order: 0, fromRight: true, fromBottom: true }
    ],
    [-1]: [
        { order: 0, fromRight: false, fromBottom: true },
        { order: 1, fromRight: false, fromBottom: false }
    ]
};
const WIPE_STEP = 16; // ms between steps

export const UIBook = {
    /**
     * Open the book over the whole canvas.
     * @param {Array<string|{text?: string, right?: string, item?: Object, tile?: string|{x:number,y:number}, tint?: number, flipH?: boolean, flipV?: boolean, wrap?: boolean, keepWithNext?: boolean, pageBreak?: boolean}>} entries
     *   In reading order (left page, then right, then the next spread). Each
     *   takes one line and is cut to fit, unless `wrap` lets it take more.
     *   A string is plain markup text; an object may lead with an
     *   icon, either an Item (`item`) or a sprite-library tile (`tile`), and
     *   may carry `right` text drawn flush with the page's right edge.
     *   `keepWithNext` keeps an entry on the same page as the one after it.
     *   `{ pageBreak: true }` starts the next entry on a fresh page.
     * @param {object} [options]
     * @param {number} [options.fillColor] - Backing color behind the tiles
     * @param {string} [options.closeAction] - An action name; keys bound to it
     *   close the book (so the key that opened it also shuts it)
     * @param {Function} [options.onClose] - Called once the book closes
     * @returns {Promise<PIXI.Container|null>}
     */
    async openBook(entries, options = {}) {
        if (this.book) this.closeBook({ silent: true });

        const [box, forwardMap, backMap] = await Promise.all([
            this.createTilemapBox(BOOK_BOX_ID, BOOK_MAP, {
                stretchColumns: BOOK_STRETCH_COLUMNS,
                stretchRows: BOOK_STRETCH_ROWS,
                fillColor: options.fillColor
            }),
            loadTilemap(FORWARD_BUTTON_MAP),
            loadTilemap(BACK_BUTTON_MAP)
        ]);
        if (!box) return null;

        const boxHeight = box._boxHeight;
        const body = stretchSpan(box._rows, BODY_ROW);
        // Stop above the button area so entries never run under a button.
        const buttonTop = boxHeight - BUTTON_MARGIN - Math.max(forwardMap.height, backMap.height);
        const bodyEnd = Math.min(body.start + body.length, buttonTop);

        const perPage = Math.max(1, bodyEnd - body.start);
        const columns = [
            stretchSpan(box._cols, LEFT_PAGE_COLUMN),
            stretchSpan(box._cols, RIGHT_PAGE_COLUMN)
        ];
        const pageWidth = Math.min(...columns.map(c => c.length));
        const lines = (entries || []).flatMap(entry => this._wrapBookEntry(entry, pageWidth));
        this.book = {
            pages: this._layoutBookPages(lines, perPage),
            spread: 0,
            perPage,
            columns,
            top: body.start,
            forwardMap,
            backMap,
            buttons: [],
            wipe: null, // the page turn in progress
            closeAction: options.closeAction || null,
            onClose: options.onClose || null
        };

        this.closeActorInfo?.();
        this.renderBookSpread();
        this.updateBoxOverlays();
        return box;
    },

    /**
     * Break a `wrap` entry's text into as many one-line entries as it needs. The
     * lines after the first line up under the text, not the icon, and all of them
     * stay on one page. Any other entry comes back as it is.
     * @param {string|Object} entry
     * @param {number} width - Page width in columns
     * @returns {Array<string|Object>}
     */
    _wrapBookEntry(entry, width) {
        if (!entry?.wrap || !entry.text) return [entry];
        const indent = entry.item || entry.tile ? ICON_COLUMNS : 0;
        const texts = this.wrapText(String(entry.text), Math.max(1, width - indent));
        return texts.map((text, i) => ({
            ...(i === 0 ? entry : { indent }),
            text,
            keepWithNext: i < texts.length - 1 || entry.keepWithNext
        }));
    },

    /**
     * Split one-line entries into pages of up to `perPage` lines, honoring page
     * breaks and `keepWithNext` (unless the kept lines would overfill a page).
     * A break at the top of a page does nothing, so it never leaves a blank page.
     * @returns {Array<Array>} At least one (possibly empty) page
     */
    _layoutBookPages(entries, perPage) {
        const pages = [[]];
        entries.forEach((entry, i) => {
            let page = pages[pages.length - 1];
            if (entry?.pageBreak) {
                if (page.length) pages.push([]);
                return;
            }
            // How many lines must land on this page together, starting here.
            let run = 1;
            while (entries[i + run - 1]?.keepWithNext && i + run < entries.length) run++;
            const splitsRun = run <= perPage && page.length + run > perPage;
            if (page.length >= perPage || (page.length && splitsRun)) {
                page = [];
                pages.push(page);
            }
            // A blank spacer has nothing to separate at the top of a later page.
            if (entry === '' && !page.length && pages.length > 1) return;
            page.push(entry);
        });
        return pages;
    },

    /** How many two-page spreads the open book has (at least one). */
    bookSpreadCount() {
        if (!this.book) return 0;
        return Math.max(1, Math.ceil(this.book.pages.length / 2));
    },

    /** Draw the current spread's entries and page-turn buttons. */
    renderBookSpread() {
        const book = this.book;
        const box = this.boxes.get(BOOK_BOX_ID);
        if (!book || !box) return;

        if (box._bookPage) {
            box.removeChild(box._bookPage);
            box._bookPage.destroy({ children: true });
        }
        const layer = new PIXI.Container();
        box._bookPage = layer;
        box.addChild(layer);

        // One container per column, so a page turn can wipe each its own way.
        layer._columns = book.columns.map((column, side) => {
            const container = new PIXI.Container();
            layer.addChild(container);
            const pageEntries = book.pages[book.spread * 2 + side] || [];
            pageEntries.forEach((entry, row) => {
                this._renderBookEntry(container, entry, column, book.top + row);
            });
            return container;
        });

        // Page-turn buttons, forward bottom-right and back bottom-left.
        book.buttons = [];
        layer._buttons = new PIXI.Container();
        layer.addChild(layer._buttons);
        const addButton = (dir, map, bx) => {
            const by = box._boxHeight - BUTTON_MARGIN - map.height;
            const button = buildSlicedTilemap(this.engine, map, { width: map.width, height: map.height });
            button.x = bx * TILE_WIDTH;
            button.y = by * TILE_HEIGHT;
            layer._buttons.addChild(button);
            book.buttons.push({ dir, x: bx, y: by, width: map.width, height: map.height });
        };
        if (book.spread > 0) {
            addButton(-1, book.backMap, BUTTON_MARGIN);
        }
        if (book.spread < this.bookSpreadCount() - 1) {
            addButton(1, book.forwardMap, box._boxWidth - BUTTON_MARGIN - book.forwardMap.width);
        }
    },

    /**
     * Draw one entry on a page row: an optional icon, then its text, cut to fit.
     * @param {PIXI.Container} layer
     * @param {string|Object} entry
     * @param {{start: number, length: number}} page - The page's columns (box-local)
     * @param {number} row - Box-local tile row
     */
    _renderBookEntry(layer, entry, page, row) {
        const data = typeof entry === 'string' ? { text: entry } : (entry || {});
        const px = page.start * TILE_WIDTH;
        const py = row * TILE_HEIGHT;

        let textCol = data.indent || 0;
        if (data.item) {
            this.renderItemTile(layer, data.item, px, py);
            textCol = ICON_COLUMNS;
        } else if (data.tile) {
            const coords = this.spriteLibrary?.resolveTile(data.tile);
            if (coords) {
                const sprite = new PIXI.Sprite(this.engine.renderer.getTileTexture(
                    coords.x * TILE_WIDTH, coords.y * TILE_HEIGHT));
                // Flips turn around the tile's center, so it stays in its cell.
                sprite.anchor.set(0.5, 0.5);
                sprite.x = px + TILE_WIDTH / 2;
                sprite.y = py + TILE_HEIGHT / 2;
                sprite.scale.set(data.flipH ? -1 : 1, data.flipV ? -1 : 1);
                if (data.tint !== undefined) sprite.tint = data.tint;
                layer.addChild(sprite);
            }
            textCol = ICON_COLUMNS;
        }

        let room = page.length - textCol;
        if (data.right !== undefined && data.right !== null) {
            const right = this.fitBookText(String(data.right), Math.max(0, room));
            const rightLen = this.stripMarkup(right).length;
            this.renderTextLine(layer, right, px + (page.length - rightLen) * TILE_WIDTH, py);
            room -= rightLen + 1; // keep a space between the two
        }
        if (room <= 0 || !data.text) return;
        const text = this.fitBookText(String(data.text), room);
        this.renderTextLine(layer, text, px + textCol * TILE_WIDTH, py);
    },

    /**
     * Fit markup text to `room` columns. Too long, it falls back to cut plain
     * text, since cutting markup could break a color tag.
     */
    fitBookText(text, room) {
        const plain = this.stripMarkup(text);
        return plain.length > room ? this.truncateText(plain, room) : text;
    },

    /**
     * Turn to the next (1) or previous (-1) spread, if there is one.
     * @param {number} dir
     * @returns {boolean} Whether the page turned
     */
    turnBookPage(dir) {
        if (!this.book) return false;
        const next = Math.max(0, Math.min(this.book.spread + dir, this.bookSpreadCount() - 1));
        if (next === this.book.spread) return false;
        this._finishBookWipe();
        this.book.spread = next;

        // Hold on to the old page, less its buttons, for the new one to wipe away.
        const box = this.boxes.get(BOOK_BOX_ID);
        const oldLayer = box?._bookPage;
        if (oldLayer) {
            box._bookPage = null;
            oldLayer._buttons.visible = false;
        }
        this.renderBookSpread();
        if (oldLayer) this._startBookWipe(box, oldLayer, box._bookPage, dir);
        this.engine.playSound?.('bow');
        return true;
    },

    /**
     * Wipe from one drawn page to another, tile by tile. `bookWipeTime` is the ms
     * each column takes; 0 changes the page at once.
     * @param {PIXI.Container} box
     * @param {PIXI.Container} oldLayer - Destroyed when the wipe ends
     * @param {PIXI.Container} newLayer
     * @param {number} dir - 1 forward, -1 back
     */
    _startBookWipe(box, oldLayer, newLayer, dir) {
        const book = this.book;
        // When each entry sprite switches, from 0 (the start of the turn) to 1.
        const timed = (layer) => layer._columns.flatMap((container, side) => {
            const { order, fromRight, fromBottom } = WIPES[dir][side];
            const { start, length } = book.columns[side];
            return container.children.map(sprite => {
                // Flipped icons sit at their cell's center, so round down.
                let across = (Math.floor(sprite.x / TILE_WIDTH) - start) / Math.max(1, length - 1);
                let down = (Math.floor(sprite.y / TILE_HEIGHT) - book.top) / Math.max(1, book.perPage - 1);
                if (fromRight) across = 1 - across;
                if (fromBottom) down = 1 - down;
                return { sprite, at: (order + (across + down) / 2) / 2 };
            });
        });

        const wipe = { oldLayer, oldSprites: timed(oldLayer), newSprites: timed(newLayer), timer: null };
        book.wipe = wipe;
        const duration = this.bookWipeTime * 2;
        const startedAt = performance.now();
        const step = () => {
            if (box.destroyed || book.wipe !== wipe) return;
            const elapsed = performance.now() - startedAt;
            if (elapsed >= duration) {
                this._finishBookWipe();
                return;
            }
            const progress = elapsed / duration;
            for (const { sprite, at } of wipe.oldSprites) sprite.visible = at > progress;
            for (const { sprite, at } of wipe.newSprites) sprite.visible = at <= progress;
            wipe.timer = setTimeout(step, WIPE_STEP);
        };
        step();
    },

    /** Jump to the end of a page turn, if one is in progress. */
    _finishBookWipe() {
        const wipe = this.book?.wipe;
        if (!wipe) return;
        clearTimeout(wipe.timer);
        this.book.wipe = null;
        if (wipe.oldLayer.destroyed) return; // the box went away mid-turn
        for (const { sprite } of wipe.newSprites) sprite.visible = true;
        wipe.oldLayer.parent?.removeChild(wipe.oldLayer);
        wipe.oldLayer.destroy({ children: true });
    },

    /**
     * Close the book.
     * @param {object} [options]
     * @param {boolean} [options.silent] - Skip onClose (reopening replaces the book)
     */
    closeBook({ silent = false } = {}) {
        if (!this.book) return;
        this._finishBookWipe();
        const onClose = this.book.onClose;
        this.book = null;
        this.removeBox(BOOK_BOX_ID);
        this.updateBoxOverlays();
        if (!silent && onClose) onClose();
    },

    /**
     * Keys while the book is open. It's modal: every key is consumed.
     * @param {string} key
     * @returns {boolean} true when the book is open
     */
    handleBookKey(key) {
        if (!this.book) return false;
        const action = this.engine.inputManager?.keyMap?.[key];
        if (key === 'Escape' || (this.book.closeAction && action === this.book.closeAction)) {
            this.closeBook();
        } else if (key === 'ArrowRight' || key === '>') {
            this.turnBookPage(1);
        } else if (key === 'ArrowLeft' || key === '<') {
            this.turnBookPage(-1);
        }
        return true;
    },

    /**
     * Clicks while the book is open: a page-turn button turns the page. Every
     * click is consumed so nothing reaches the map underneath.
     * @param {number} tileX - Global tile X
     * @param {number} tileY - Global tile Y
     * @returns {boolean} true when the book is open
     */
    handleBookClick(tileX, tileY) {
        if (!this.book) return false;
        const box = this.boxes.get(BOOK_BOX_ID);
        if (!box) return true;
        const lx = tileX - box._boxX;
        const ly = tileY - box._boxY;
        const hit = this.book.buttons.find(b =>
            lx >= b.x && lx < b.x + b.width && ly >= b.y && ly < b.y + b.height);
        if (hit) this.turnBookPage(hit.dir);
        return true;
    }
};
