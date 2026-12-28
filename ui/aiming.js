/**
 * InterfaceManager methods: aim targets (seeding and cycling), the spike and
 * dig direction pickers, and firing a launcher.
 */

import { ALL_DIRS, CARDINAL_DIRS, resolveTemplate } from '../core/util.js';
import { collectAimTargets, getAimTargetTokens } from '../input.js';
import { SPELL_DEFAULT_TARGETS, THROW_DEFAULT_TARGETS } from './interface-manager.js';

export const UIAiming = {
    /**
     * Clear targeting highlights (walk path, line path, tile highlight)
     * Called when opening UI boxes to avoid visual clutter
     */
    clearTargetingHighlights() {
        this.engine.renderer?.hideWalkPath();
        this.engine.renderer?.hideLinePath();
        this.engine.renderer?.hideTileHighlight();
    },

    // ========================================================================
    // AIM TARGETING (shared by throw and spell aiming)
    // ========================================================================

    /**
     * Which item is currently being aimed, and what it targets by default.
     * Throwing offers traps as well as enemies so a thrown object can spring one
     * from a safe distance; a zap is enemies-only unless the item says otherwise.
     * @returns {{item: Object, defaults: string[], origin: Object}|null}
     */
    getAimContext() {
        if (this.throwAimingMode) {
            return {
                item: this.throwItem,
                defaults: THROW_DEFAULT_TARGETS,
                origin: this.engine.entityManager?.player
            };
        }
        if (this.spellAimingMode) {
            return {
                item: this.spellItem,
                defaults: SPELL_DEFAULT_TARGETS,
                origin: this.spellCaster
            };
        }
        return null;
    },

    /**
     * Aim at a target by writing its position into hoveredTile.
     *
     * Both aiming modes read their target solely from inputManager.hoveredTile, so
     * pointing them somewhere is just a matter of setting it. A later mouse move
     * overwrites this, which is intended — the mouse always wins.
     *
     * @param {{x: number, y: number}} target - The chosen target
     */
    applyAimTarget(target) {
        const inputManager = this.engine.inputManager;
        if (!inputManager || !target) return;
        inputManager.hoveredTile.x = target.x;
        inputManager.hoveredTile.y = target.y;
    },

    /**
     * Point at the nearest valid target when an aiming mode opens.
     * @param {string[]} defaults - Fallback tokens when the item declares no target_filter
     * @returns {Object|null} The seeded target, or null if there was nothing to aim at
     */
    seedAimTarget(defaults) {
        const ctx = this.getAimContext();
        if (!ctx) return null;

        const tokens = getAimTargetTokens(ctx.item, defaults);
        const targets = collectAimTargets(this.engine, tokens, ctx.origin);
        if (targets.length === 0) return null;

        this.aimTargets = targets;
        this.aimTargetIndex = 0;
        this.applyAimTarget(targets[0]);
        return targets[0];
    },

    /**
     * Advance to the next target, wrapping around. Rebuilds the candidate list each
     * press so a target that died or walked out of sight since the last press drops
     * out, matching how cycleTarget handles travel targets.
     *
     * @returns {boolean} True if a target was selected
     */
    cycleAimTarget() {
        const ctx = this.getAimContext();
        if (!ctx) return false;

        const tokens = getAimTargetTokens(ctx.item, ctx.defaults);
        const targets = collectAimTargets(this.engine, tokens, ctx.origin);
        if (targets.length === 0) {
            this.engine.inputManager?.showMessage('No targets in view.');
            return false;
        }

        // Keep the cycle anchored to the actor we were last pointing at, so a list
        // that reordered (something moved closer) doesn't jump us back to the start.
        const current = this.aimTargets?.[this.aimTargetIndex]?.entity;
        const resumeAt = current ? targets.findIndex(t => t.entity === current) : -1;
        const index = (resumeAt >= 0 ? resumeAt + 1 : 0) % targets.length;

        this.aimTargets = targets;
        this.aimTargetIndex = index;
        this.applyAimTarget(targets[index]);

        // Redraw through the mode's own path renderer.
        if (this.throwAimingMode) this.updateThrowPath();
        else if (this.spellAimingMode) this.updateSpellPath();

        this.announceAimTarget(targets[index]);
        return true;
    },

    /**
     * Report the current aim target and its position in the cycle.
     * @param {Object} target - The selected target
     */
    announceAimTarget(target) {
        const total = this.aimTargets?.length || 1;
        // Tile targets carry no entity — name the spot instead of saying "target".
        const label = target.entity?.name || `spot (${target.x}, ${target.y})`;
        this.engine.inputManager?.showMessage(`Target: ${label} (${this.aimTargetIndex + 1}/${total})`);
    },

    /**
     * Was this key press the "cycle target" action?
     *
     * Resolved through the keymap rather than compared to a literal, so a player who
     * rebinds target cycling off Tab still gets it inside the aiming modes.
     *
     * @param {KeyboardEvent} [event] - The raw keydown event
     * @returns {boolean}
     */
    isCycleTargetKey(event) {
        if (!event) return false;
        return this.engine.inputManager?.getActionForKey(event) === 'cycle_target';
    },

    /**
     * Was this key press the "confirm target" action? (Enter by default.)
     *
     * The keyboard equivalent of clicking the aimed tile, so a throw or a zap can be
     * completed without reaching for the mouse. Resolved through the keymap for the
     * same reason as isCycleTargetKey — the binding is the player's to change.
     *
     * @param {KeyboardEvent} [event] - The raw keydown event
     * @returns {boolean}
     */
    isConfirmTargetKey(event) {
        if (!event) return false;
        return this.engine.inputManager?.getActionForKey(event) === 'confirm_target';
    },

    // ========================================================================
    // SPIKE DIRECTION PICKER (J key / Jam use_verb)
    // ========================================================================

    enterSpikeDirectionMode(item, caster) {
        const dirs = [
            { dx: 0, dy: -1, name: 'north' },
            { dx: 0, dy: 1, name: 'south' },
            { dx: -1, dy: 0, name: 'west' },
            { dx: 1, dy: 0, name: 'east' }
        ];

        const adjacentDoors = [];
        for (const dir of dirs) {
            const tx = caster.x + dir.dx;
            const ty = caster.y + dir.dy;
            const actors = this.engine.entityManager.getActorsAt(tx, ty);
            for (const actor of actors) {
                // `hidden` first: an undiscovered secret door satisfies every other
                // condition here, so without it the picker offers a door the player
                // has no reason to know exists — and with only one neighbour it
                // silently auto-spikes it, spending a spike on an invisible door.
                if (actor.hasAttribute('openable') &&
                    !actor.hasAttribute('hidden') &&
                    !actor.hasAttribute('open') &&
                    !actor.hasAttribute('locked') &&
                    !actor.hasAttribute('spiked')) {
                    adjacentDoors.push({ actor, dir });
                }
            }
        }

        if (adjacentDoors.length === 0) {
            this.engine.inputManager?.showMessage('There is nothing here to spike.');
            return;
        }

        if (adjacentDoors.length === 1) {
            this.applySpikeToDirection(item, caster, adjacentDoors[0]);
            return;
        }

        this.spikeDirectionMode = true;
        this.spikeItem = item;
        this.spikeCaster = caster;
        this.spikeAdjacentDoors = adjacentDoors;

        this.closeItemActionMenu();
        this.removeBox('player_info');
        this.inventoryMode = false;

        this.showTextBox('spike_instructions',
            'Spike which door? (movement keys, Esc to cancel)',
            { dismissOnMove: false }
        );
    },

    applySpikeToDirection(item, caster, doorInfo) {
        this.exitSpikeDirectionMode();

        const success = doorInfo.actor.spike();
        if (success) {
            if (item.count > 1) {
                item.count--;
            } else {
                caster.inventory = caster.inventory.filter(i => i !== item);
            }
            this.engine.inputManager?.onPlayerAction();
        }
    },

    exitSpikeDirectionMode() {
        this.spikeDirectionMode = false;
        this.spikeItem = null;
        this.spikeCaster = null;
        this.spikeAdjacentDoors = null;
        this.removeTextBox('spike_instructions');
    },

    handleSpikeDirectionKey(key) {
        if (!this.spikeDirectionMode) return false;

        if (key === 'Escape') {
            this.exitSpikeDirectionMode();
            return true;
        }

        // Resolve through the player's actual movement bindings rather than a private
        // copy, so rebinding movement in keybindings.json steers this prompt too.
        const inputMgr = this.engine.inputManager;
        const action = inputMgr?.keyMap?.[key];
        const dir = action ? inputMgr.directions?.[action] : null;
        if (!dir) return true;

        const match = this.spikeAdjacentDoors?.find(
            d => d.dir.dx === dir.dx && d.dir.dy === dir.dy
        );

        if (match) {
            this.applySpikeToDirection(this.spikeItem, this.spikeCaster, match);
        } else {
            this.engine.inputManager?.showMessage("There's no door in that direction.");
        }

        return true;
    },

    handleSpikeDirectionClick() {
        if (!this.spikeDirectionMode || !this.spikeCaster) return false;

        const inputManager = this.engine.inputManager;
        if (!inputManager) return false;

        const tx = inputManager.hoveredTile.x;
        const ty = inputManager.hoveredTile.y;

        const match = this.spikeAdjacentDoors?.find(
            d => d.actor.x === tx && d.actor.y === ty
        );

        if (match) {
            this.applySpikeToDirection(this.spikeItem, this.spikeCaster, match);
        }

        return true;
    },

    // ========================================================================
    // ADJACENT TARGET PICKER (the Dig verb, and any item that acts on what's next to you)
    // ========================================================================

    /**
     * Pick something within one tile of `caster`, its own tile included, and act on
     * it. A lone candidate needs no prompt. `onPick` does the work and spends the
     * turn, so finding nothing or cancelling is free.
     * @param {Object} options
     * @param {Actor} options.caster
     * @param {string} options.verb - Used in the prompt: "Dig where?"
     * @param {function(Entity): boolean} [options.isTarget]
     * @param {Array<{target: {x: number, y: number}, dir: Object}>} [options.candidates] -
     *   What to pick from, in place of the entities `isTarget` accepts (e.g. bare tiles)
     * @param {function(Entity): void} options.onPick
     */
    enterAdjacentMode({ caster, verb, isTarget, candidates, onPick }) {
        // executeUseItem leaves the turn to onPick.
        this.adjacentUseStarted = true;

        // The user's own tile first, so a lone target underfoot needs no prompt.
        candidates ??= [{ dx: 0, dy: 0 }, ...ALL_DIRS].flatMap(dir => {
            const x = caster.x + dir.dx;
            const y = caster.y + dir.dy;
            return this.engine.entityManager.entities
                .filter(e => e.x === x && e.y === y && e !== caster && !e.isDead && isTarget(e))
                .map(target => ({ target, dir }));
        });

        if (candidates.length === 0) {
            this.engine.inputManager?.showMessage(`There is nothing here to ${verb.toLowerCase()}.`);
            return;
        }
        if (candidates.length === 1) {
            onPick(candidates[0].target);
            return;
        }

        this.adjacentMode = { caster, verb, candidates, onPick };
        this.closeItemActionMenu();
        this.removeBox('player_info');
        this.inventoryMode = false;

        const here = candidates.some(c => c.dir.dx === 0 && c.dir.dy === 0);
        const what = verb.charAt(0).toUpperCase() + verb.slice(1);
        this.showTextBox('adjacent_instructions',
            here
                ? `${what} where? (movement keys, wait key for here, Esc to cancel)`
                : `${what} where? (movement keys, Esc to cancel)`,
            { dismissOnMove: false }
        );
    },

    exitAdjacentMode() {
        this.adjacentMode = null;
        this.removeTextBox('adjacent_instructions');
    },

    /** Act on the candidate `matches` accepts and close the prompt; false if there's none. */
    pickAdjacent(matches) {
        const { candidates, onPick } = this.adjacentMode;
        const match = candidates.find(matches);
        if (!match) return false;
        this.exitAdjacentMode();
        onPick(match.target);
        return true;
    },

    handleAdjacentKey(key) {
        if (!this.adjacentMode) return false;

        if (key === 'Escape') {
            this.exitAdjacentMode();
            return true;
        }

        // Resolve through the player's actual bindings so rebinding movement (or wait)
        // in keybindings.json steers this prompt too.
        const inputMgr = this.engine.inputManager;
        const action = inputMgr?.keyMap?.[key];
        if (!action) return true;

        // The user's own tile has no direction key, so the wait binding selects it.
        const dir = action === 'wait'
            ? { dx: 0, dy: 0 }
            : inputMgr.directions?.[action];
        if (!dir) return true;

        const { verb } = this.adjacentMode;
        if (!this.pickAdjacent(c => c.dir.dx === dir.dx && c.dir.dy === dir.dy)) {
            this.engine.inputManager?.showMessage(`There's nothing to ${verb.toLowerCase()} that way.`);
        }
        return true;
    },

    handleAdjacentClick() {
        const tile = this.engine.inputManager?.hoveredTile;
        if (!this.adjacentMode || !tile) return false;
        this.pickAdjacent(c => c.target.x === tile.x && c.target.y === tile.y);
        return true;
    },

    /**
     * The Dig verb: any `breakable` in reach, including one underfoot (a grave is
     * walkable, so standing on it is the common case) and solid walls, which it digs
     * exactly as bumping them while equipped would.
     *
     * The tool comes from the inventory, not the equipment slot, so it's passed
     * explicitly: its own mining_power, dig_chance and condition are the ones that
     * count. Digging wears `condition` inside applyCollisionEffects.
     */
    enterDigMode(item, caster) {
        if (!caster) return;
        this.enterAdjacentMode({
            caster,
            verb: 'dig',
            isTarget: target => !!target.applyCollisionEffects && !!target.hasAttribute('breakable'),
            onPick: (target) => {
                const result = caster.applyCollisionEffects(target, item);
                if (result?.attackAttempted) this.engine.inputManager?.onPlayerAction();
            },
        });
    },

    /**
     * Put an actor on a tile beside `caster`, for the `place_actor` use action. The
     * item's attributes say what and where: `places` (actor id), `place_on` (`floor`
     * or `pit`), `also_uses` (an item id spent with it) and `no_place_message`.
     * A refusal costs nothing.
     */
    enterPlaceMode(item, caster) {
        if (!caster) return;
        // Before the checks, so a refusal doesn't spend the turn (see executeUseItem).
        this.adjacentUseStarted = true;
        const refuse = (text) => this.engine.inputManager?.showMessage(resolveTemplate(text, item));
        const { entityManager, currentPrototype } = this.engine;
        const itemName = item.getDisplayName();

        const actorType = item.getAttribute('places');
        const actorData = currentPrototype.getActorData(actorType);
        if (!actorData) {
            console.warn(`${item.type}: places unknown actor "${actorType}"`);
            return;
        }

        const onPit = item.getAttribute('place_on') === 'pit';
        const candidates = CARDINAL_DIRS
            .map(dir => ({ target: { x: caster.x + dir.dx, y: caster.y + dir.dy }, dir }))
            .filter(({ target: { x, y } }) => onPit ? this.isPitTile(x, y) : this.isClearFloorTile(x, y));
        if (candidates.length === 0) {
            refuse(item.getAttribute('no_place_message') || `There is nowhere here to put the ${itemName}.`);
            return;
        }
        // A way down needs somewhere to lead
        if (actorData.attributes?.stairway === 'down' && !this.engine.hasFloorBelow()) {
            refuse(onPit ? 'There is no visible bottom to the pit!' : 'There is nothing below here.');
            return;
        }
        const extraType = item.getAttribute('also_uses');
        const extra = extraType && caster.inventory.find(i => i !== item && i.type === extraType);
        if (extraType && !extra) {
            refuse(`You need [a-an] ${currentPrototype.getItemData(extraType)?.name || extraType} to use the ${itemName}.`);
            return;
        }

        this.enterAdjacentMode({
            caster,
            verb: item.getAttribute('use_verb') || 'place',
            candidates,
            onPick: ({ x, y }) => {
                if (!entityManager.spawnActor(actorType, x, y)) return;
                if (extra) caster.consumeItem(extra);
                this.engine.playSound?.(item.getAttribute('use_sound') || 'tap2');
                caster._completeItemUse(item, true);
                this.engine.updateLighting();
                this.engine.inputManager?.onPlayerAction();
            },
        });
    },

    /** An open drop to the floor below. Not a descent potion's hole, which closes again. */
    isPitTile(x, y) {
        const { mapManager, entityManager } = this.engine;
        if (x < 0 || y < 0 || x >= mapManager.width || y >= mapManager.height) return false;
        return this.isVoidLanding(x, y)
            && !entityManager.getSolidActorAt(x, y)
            && !entityManager.temporaryHoles?.has(x * 10000 + y);
    },

    /** Floor with no actor or item on it. */
    isClearFloorTile(x, y) {
        const { mapManager, entityManager } = this.engine;
        return mapManager.floorMap[y]?.[x]?.tileId > 0
            && !entityManager.getActorsAt(x, y).some(a => !a.isDead)
            && !entityManager.getItemAt(x, y);
    },

    /** An item whose `use_effect` has `adjacent` (Actor.applyItemToAdjacent). */
    enterAdjacentUseMode(item, caster, effect) {
        this.enterAdjacentMode({
            caster,
            verb: item.getAttribute('use_verb'),
            isTarget: target => caster.isAdjacentUseTarget(effect, target),
            onPick: (target) => {
                caster.applyItemToAdjacent(item, effect, target);
                this.engine.inputManager?.onPlayerAction();
            },
        });
    },

    // ========================================================================
    // THROW ITEM MENU (T key)
    // ========================================================================

    /**
     * Show a menu to select an item to throw
     * @param {Actor} player - The player actor
     */
    /**
     * Fire the wielded launcher: skip the item menu and aim the first ammo in the
     * pack that it takes. Refusals are free actions — nothing was attempted.
     * @param {Actor} player
     */
    fireLauncher(player) {
        if (!player) return;
        const launches = player.equipment?.weapon?.getAttribute('launches');
        if (!launches) {
            this.showTextBox('fire_refused', 'You have nothing to fire with.', { dismissOnMove: true });
            return;
        }
        const ammo = player.inventory.find(item => player.getLauncherFor(item));
        if (!ammo) {
            const weaponName = player.equipment.weapon.getDisplayName?.() ?? player.equipment.weapon.name;
            this.showTextBox('fire_refused', `You have no ammunition for your ${weaponName}.`, { dismissOnMove: true });
            return;
        }
        this.clearTargetingHighlights();
        this.currentPlayer = player;
        this.enterThrowAimingMode(ammo);
    },
};
