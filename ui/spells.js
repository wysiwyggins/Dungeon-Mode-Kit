/**
 * InterfaceManager methods: spell aiming, the identify and enchant pickers, and
 * the player's side of casting from an item (executeSpell: range, charges,
 * identification). The cast itself is DungeonEngine.castSpell.
 */

import { isAreaSpell, spellFromItem } from '../core/spells.js';
import { TILE_HEIGHT, TILE_WIDTH } from '../core/util.js';
import { MODIFIER_KEYS, SPELL_DEFAULT_TARGETS } from './interface-manager.js';

export const UISpells = {
    // ========================================================================
    // SPELL AIMING MODE (for targeted spells like fireball)
    // ========================================================================

    /**
     * Enter spell aiming mode for a targeted spell item
     * @param {Item} item - The item casting the spell
     * @param {Actor} caster - The actor using the item
     */
    enterSpellAimingMode(item, caster) {
        // Area spells (burst, sight) have nothing to aim at: cast on the spot.
        if (isAreaSpell(spellFromItem(item))) {
            this.closeItemActionMenu();
            this.castItemSpell(item, caster, null);
            return;
        }

        this.spellAimingMode = true;
        this.spellItem = item;
        this.spellCaster = caster;
        this.currentPlayer = caster;

        this.aimTargets = null;
        this.aimTargetIndex = -1;

        // Close any open menus
        this.closeItemActionMenu();
        this.removeBox('player_info');
        this.inventoryMode = false;

        // Start aimed at the nearest valid target, so zapping works without a mouse.
        const seeded = this.seedAimTarget(SPELL_DEFAULT_TARGETS);

        const im = this.engine.inputManager;
        const cycleKey = im?.getKeyForAction('cycle_target', 'Tab') || 'Tab';
        const confirmKey = im?.getKeyForAction('confirm_target', 'Enter') || 'Enter';
        this.showTextBox('spell_instructions',
            `[${cycleKey}] to target, [${confirmKey}] or click to cast. Esc to cancel.`, {
            dismissOnMove: false
        });

        // Update the spell path based on current mouse position
        this.updateSpellPath();
        if (seeded) this.announceAimTarget(seeded);
    },

    /**
     * Open the identify item picker — player selects one unidentified item to identify.
     * The scroll item and caster are stored; actual identification happens on item selection.
     */
    enterIdentifyMode(scrollItem, caster) {
        const unidentified = caster.getScrollTargets(scrollItem, 'identify');
        if (unidentified.length === 0) {
            if (scrollItem && !scrollItem.identified) {
                scrollItem.identify();
                const identifiedName = scrollItem.getDisplayName ? scrollItem.getDisplayName() : scrollItem.name;
                this.engine.inputManager?.showMessage(`It's a ${identifiedName}!`);
            }
            this.engine.inputManager?.showMessage('You have nothing to identify.');
            this.engine.inputManager?.showMessage('The scroll dissolves into ashes.');
            this.engine.playSound?.('tone1');
            caster.consumeItem(scrollItem);
            return;
        }

        this.identifyMode = true;
        this.identifyScrollItem = scrollItem;
        this.identifyCaster = caster;
        this.closeItemActionMenu();
        this.removeBox('player_info');
        this._showIdentifyPicker(unidentified);
    },

    /**
     * Render the identify item picker box.
     */
    _showIdentifyPicker(unidentified) {
        this.removeBox('identify_picker');

        const lines = ['Identify which item?', ''];
        const letters = 'abcdefghijklmnopqrstuvwxyz';
        for (let i = 0; i < unidentified.length && i < letters.length; i++) {
            const displayName = unidentified[i].getDisplayName ? unidentified[i].getDisplayName() : unidentified[i].name;
            lines.push(`  ${letters[i]}) ${displayName}`);
        }
        lines.push('');
        lines.push('  Esc) Cancel');

        const padding = 1;
        const maxLineLength = Math.max(...lines.map(l => this.stripMarkup(l).length), 14);
        const boxWidth = maxLineLength + padding * 2 + 2;
        const boxHeight = lines.length + padding * 2 + 2;
        // Centered horizontally; vertically placed in the half the player isn't in
        const { x, y } = this.placeBoxAwayFromPlayer(boxWidth, boxHeight);

        const boxContainer = this.createBox('identify_picker', x, y, boxWidth, boxHeight);
        if (!boxContainer) return;

        // Zebra-stripe the item rows
        const stripeRows = Array.from({ length: Math.min(unidentified.length, letters.length) },
            (_, i) => ({ lineIndex: 2 + i }));
        this.drawListStripes(boxContainer, stripeRows, maxLineLength, padding);
        this.setBoxOptions(boxContainer, stripeRows.map(({ lineIndex }, i) => ({
            line: lineIndex, activate: () => this.handleInventoryKey(letters[i]),
        })));

        const textStartX = (padding + 1) * TILE_WIDTH;
        const textStartY = (padding + 1) * TILE_HEIGHT;

        for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
            const charY = textStartY + lineIndex * TILE_HEIGHT;
            this.renderTextLine(boxContainer, lines[lineIndex], textStartX, charY);
        }

        this.updateBoxOverlays();
    },

    /**
     * Handle a click inside the identify picker box.
     * contentLine 0 = title, 1 = blank, 2+ = item entries (a, b, c…).
     */
    _handleIdentifyClick(contentLine) {
        const itemLine = contentLine - 2; // first two lines are header + blank
        if (itemLine < 0) return;
        const letters = 'abcdefghijklmnopqrstuvwxyz';
        this.handleInventoryKey(letters[itemLine]);
    },

    /**
     * Exit identify mode without identifying anything.
     */
    exitIdentifyMode() {
        this.identifyMode = false;
        this.identifyScrollItem = null;
        this.identifyCaster = null;
        this.removeBox('identify_picker');
        this.updateBoxOverlays();
    },

    /** Open the item picker for a scroll of enchantment ('enchant') or protection ('protect'). */
    enterEnchantMode(scrollItem, caster, kind = 'enchant') {
        const enchantable = caster.getScrollTargets(scrollItem, kind);
        if (enchantable.length === 0) {
            this.engine.inputManager?.showMessage(`You have nothing to ${kind}.`);
            this.engine.inputManager?.showMessage('The scroll dissolves into ashes.');
            this.engine.playSound?.('tone1');
            caster.consumeItem(scrollItem);
            return;
        }

        this.enchantMode = true;
        this.enchantKind = kind;
        this.enchantScrollItem = scrollItem;
        this.enchantCaster = caster;
        this.closeItemActionMenu();
        this.removeBox('player_info');
        this._showEnchantPicker(enchantable);
    },

    _showEnchantPicker(enchantable) {
        this.removeBox('enchant_picker');

        const lines = [this.enchantKind === 'protect' ? 'Protect which item?' : 'Enchant which item?', ''];
        const letters = 'abcdefghijklmnopqrstuvwxyz';
        for (let i = 0; i < enchantable.length && i < letters.length; i++) {
            const item = enchantable[i];
            const displayName = item.getDisplayName ? item.getDisplayName() : item.name;
            lines.push(`  ${letters[i]}) ${displayName}`);
        }
        lines.push('');
        lines.push('  Esc) Cancel');

        const padding = 1;
        const maxLineLength = Math.max(...lines.map(l => this.stripMarkup(l).length), 14);
        const boxWidth = maxLineLength + padding * 2 + 2;
        const boxHeight = lines.length + padding * 2 + 2;
        // Centered horizontally; vertically placed away from the player.
        const { x, y } = this.placeBoxAwayFromPlayer(boxWidth, boxHeight);

        const boxContainer = this.createBox('enchant_picker', x, y, boxWidth, boxHeight);
        if (!boxContainer) return;

        // Zebra-stripe the item rows
        const stripeRows = Array.from({ length: Math.min(enchantable.length, letters.length) },
            (_, i) => ({ lineIndex: 2 + i }));
        this.drawListStripes(boxContainer, stripeRows, maxLineLength, padding);
        this.setBoxOptions(boxContainer, stripeRows.map(({ lineIndex }, i) => ({
            line: lineIndex, activate: () => this.handleInventoryKey(letters[i]),
        })));

        const textStartX = (padding + 1) * TILE_WIDTH;
        const textStartY = (padding + 1) * TILE_HEIGHT;

        for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
            const charY = textStartY + lineIndex * TILE_HEIGHT;
            this.renderTextLine(boxContainer, lines[lineIndex], textStartX, charY);
        }

        this.updateBoxOverlays();
    },

    exitEnchantMode() {
        this.enchantMode = false;
        this.enchantKind = null;
        this.enchantScrollItem = null;
        this.enchantCaster = null;
        this.removeBox('enchant_picker');
        this.updateBoxOverlays();
    },

    /**
     * Exit spell aiming mode without casting
     */
    exitSpellAimingMode() {
        this.spellAimingMode = false;
        this.spellItem = null;
        this.spellCaster = null;

        // Hide the line path
        this.engine.renderer?.hideLinePath();

        // Remove instruction message
        this.removeTextBox('spell_instructions');

        // Re-enable normal tile highlight
        this.engine.renderer?.hideTileHighlight();

        // Restore walk path display for current hovered tile
        const inputManager = this.engine.inputManager;
        if (inputManager && inputManager.hoveredTile.x >= 0) {
            inputManager.updateWalkPath(inputManager.hoveredTile.x, inputManager.hoveredTile.y);
        }
    },

    /**
     * Update the spell path line based on current mouse position
     */
    updateSpellPath() {
        if (!this.spellAimingMode || !this.spellCaster) return;

        const inputManager = this.engine.inputManager;
        if (!inputManager) return;

        const targetX = inputManager.hoveredTile.x;
        const targetY = inputManager.hoveredTile.y;

        // Don't draw path if mouse is off-screen or on caster
        if (targetX < 0 || targetY < 0) {
            this.engine.renderer?.hideLinePath();
            return;
        }

        if (targetX === this.spellCaster.x && targetY === this.spellCaster.y) {
            this.engine.renderer?.hideLinePath();
            return;
        }

        // Check spell range (only if defined). Don't reveal the range boundary for an
        // unidentified item — the gray out-of-range flip would let the player read off
        // the exact range (and thus narrow down the item) before identifying it.
        const range = this.spellItem?.getAttribute('spell_range');
        let pathColor = 0xFF6600; // Default orange for spells

        if (range && this.spellItem?.identified) {
            const dx = targetX - this.spellCaster.x;
            const dy = targetY - this.spellCaster.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            pathColor = distance <= range ? 0xFF6600 : 0x666666; // Orange if in range, gray if out
        }

        // Detect bolt spells for pass-through targeting
        const spellEffect = this.spellItem?.getAttribute('spell_effect');
        const isBolt = spellEffect?.type === 'bolt';

        // Show the line path from caster to target
        this.engine.renderer?.showLinePath(
            this.spellCaster.x,
            this.spellCaster.y,
            targetX,
            targetY,
            isBolt ? 0xFFFF44 : pathColor,
            null,
            isBolt ? { passThrough: true } : {}
        );
    },

    /**
     * Execute the spell at the current target position
     */
    executeSpell() {
        if (!this.spellAimingMode || !this.spellCaster || !this.spellItem) {
            return;
        }

        const inputManager = this.engine.inputManager;
        if (!inputManager) {
            return;
        }

        const targetX = inputManager.hoveredTile.x;
        const targetY = inputManager.hoveredTile.y;

        // Don't cast if mouse is off-screen or on caster
        if (targetX < 0 || targetY < 0) {
            return;
        }
        if (targetX === this.spellCaster.x && targetY === this.spellCaster.y) {
            return;
        }

        // Out of range: refuse if the item is identified. Otherwise don't reveal the
        // range by rejecting the cast (that would let the player fish for the exact
        // range); cast at the last tile within it instead.
        const aimed = { x: targetX, y: targetY };
        const castAt = this.spellCaster.clampToSpellRange(this.spellItem, aimed);
        if (castAt !== aimed && this.spellItem.identified) {
            inputManager.showMessage(`Target is out of range for ${this.spellItem.getDisplayName()}.`);
            return;
        }

        const item = this.spellItem;
        const caster = this.spellCaster;
        this.exitSpellAimingMode();
        this.castItemSpell(item, caster, castAt ?? aimed);
    },

    /**
     * Cast an item's spell for the player (Actor.castFromItem) and take the turn
     * once it lands.
     * @param {Item} item
     * @param {Actor} caster
     * @param {{x: number, y: number}|null} target - Aimed tile; null for area spells
     */
    castItemSpell(item, caster, target) {
        caster.castFromItem(item, target, () => this.engine.inputManager?.onPlayerAction());
    },

    /**
     * Handle keyboard input during spell aiming mode
     *
     * Consumes every key while aiming, matching handleThrowKey. It used to fall
     * through on unrecognized keys, which let target-cycling reach the global
     * handler and start an explore preview in the middle of a cast.
     *
     * @param {string} key - The key pressed
     * @param {KeyboardEvent} [event] - The raw event, for resolving keybindings
     * @returns {boolean} True if key was handled
     */
    handleSpellAimingKey(key, event) {
        if (!this.spellAimingMode) return false;
        if (key === 'Escape') {
            this.exitSpellAimingMode();
            return true;
        }
        if (this.isCycleTargetKey(event)) {
            this.cycleAimTarget();
            return true;
        }
        if (this.isConfirmTargetKey(event)) {
            this.executeSpell();
            return true;
        }
        if (MODIFIER_KEYS.has(key)) return false;
        return true;
    },

    /**
     * Handle mouse click during spell aiming mode
     * @returns {boolean} True if click was handled
     */
    handleSpellAimingClick() {
        if (!this.spellAimingMode) return false;
        this.executeSpell();
        return true;
    },

    /**
     * Check if in spell aiming mode
     * @returns {boolean}
     */
    isSpellAiming() {
        return this.spellAimingMode;
    },
};
