/**
 * Actor methods: the parts of a machine that do something when it fires, and the
 * pedestals that hold its prizes. All of it runs off attributes, which are saved
 * with the floor, so a hand-made Tiled map can use the same parts.
 *
 * - `becomes`: what this actor turns into when a linked switch fires it. An actor
 *   id, { type, attributes, holds }, or "nothing" to vanish.
 * - `fuse`: rounds to wait between being fired and doing it.
 * - `fires_near`: fires by itself once the player is this close.
 * - `fires_on_take`: the `machine_id` to fire when what this holds is taken.
 * - `offers`: a group of which only one may be taken; the rest shut until it's
 *   brought back.
 */

import { springTrapPayload } from '../../behaviors/behaviors.js';
import { getChebyshevDistance } from '../../core/pathfinding.js';
import { Item } from '../item.js';

export const ActorMachineParts = {
    /**
     * Fired by a linked switch (see _propagateSwitchEffects): a vent springs its
     * `trap_spawn` / `trap_effect` payload, and anything with `becomes` changes.
     * A `fuse` puts it off; firing it again meanwhile does nothing.
     * @param {Actor} [_source] - The switch that fired it
     */
    activate(_source) {
        const fuse = this.getAttribute('fuse');
        if (!fuse) this._goOff();
        else if (!this.getAttribute('fuse_left')) this.setAttribute('fuse_left', fuse);
    },

    /** Once a round: burn down a lit fuse, and notice the player coming near. */
    tickMachinePart() {
        const left = this.getAttribute('fuse_left');
        if (left) {
            this.setAttribute('fuse_left', left - 1);
            if (left <= 1) this._goOff();
            return;
        }
        const range = this.getAttribute('fires_near');
        if (!range) return;
        const player = this.engine.entityManager.getPlayerCharacter();
        if (!player || player.isDead || getChebyshevDistance(this.x, this.y, player.x, player.y) > range) return;
        this.setAttribute('fires_near', 0);
        this.activate(player);
    },

    _goOff() {
        if (this.data?.trap_spawn || this.data?.trap_effect) this._springVent();
        if (this.getAttribute('becomes')) this._transform();
    },

    _springVent() {
        this._revealIfSeen();

        // Something solid parked on the vent smothers its spawn (spawnActor refuses gas
        // under a wall anyway). Say so, so the player knows the plate did its job.
        const blocker = this.data.trap_spawn
            ? this.engine.entityManager.blocksGasAt(this.x, this.y)
            : null;
        if (blocker) {
            console.log(`${this.name} at (${this.x}, ${this.y}) fired but is blocked by ${blocker.name}`);
            this.engine.inputManager?.showMessage(
                `${blocker.getNameWithArticle(true)} blocks ${this.getNameWithArticle()}.`,
                { x: this.x, y: this.y }
            );
            return;
        }

        console.log(`${this.name} at (${this.x}, ${this.y}) fired`);
        springTrapPayload(this, null, this.data);
    },

    /**
     * Turn into what `becomes` names. Something solid waits for its tile to clear
     * first, and a wall leaves floor behind it. Taking away the only thing over a
     * pit drops whatever was standing on it.
     */
    _transform() {
        const em = this.engine.entityManager;
        const { x, y } = this;
        const becomes = this.getAttribute('becomes');
        const spec = typeof becomes === 'string' ? { type: becomes } : becomes;
        const data = spec.type === 'nothing' ? null : this.engine.currentPrototype.getActorData(spec.type);

        const willBeSolid = data && data.attributes?.solid !== false;
        const isStoodOn = em.getActorsAt(x, y).some(a => a !== this && !a.isDead && a.hasAttribute('solid'));
        if (willBeSolid && isStoodOn) {
            this.setAttribute('fuse_left', 1);
            return;
        }

        const wasSolid = this.hasAttribute('solid');
        const remains = this.getAttribute('remains');
        const isFurniture = wasSolid || !!remains;
        if (wasSolid) this.die();
        else this.collapse();
        if (wasSolid) em.revealDugArea([{ x, y }]);
        else if (remains) em.spawnEntity(remains, x, y);
        // A creature breaking out of a statue, a grave or a wall.
        if (isFurniture && data?.stats?.health && this.engine.isTileVisible?.(x, y)) {
            this.engine.renderer?.effectRunner?.apply('burst_shake');
        }

        if (data) {
            const actor = em.spawnActor(spec.type, x, y);
            for (const [name, value] of Object.entries(spec.attributes || {})) actor?.setAttribute(name, value);
            for (const id of [].concat(spec.holds ?? [])) actor?.holdNewItem(id);
        } else if (spec.type !== 'nothing') {
            console.warn(`${this.name}: becomes unknown actor "${spec.type}"`);
        }

        if (this.hasFloorAt(x, y) || this.hasPlatformAt(x, y)) return;
        for (const other of [...em.getActorsAt(x, y)]) {
            if (!other.isDead && other.stats?.health !== undefined) other.dropThroughOpenedFloor();
        }
        for (const item of em.items.filter(i => i.x === x && i.y === y && !i.isDead)) {
            if (this.engine.itemFallsToNextFloor(item)) em.removeEntity(item);
        }
    },

    /** Put a new item of this id straight into the actor's inventory, whatever its capacity. */
    holdNewItem(id) {
        const data = this.engine.currentPrototype.getItemData(id);
        if (!data) return null;
        const item = new Item(-1, -1, data.id || id, data, this.engine);
        this.holdItem(item);
        return item;
    },

    holdItem(item) {
        item.owner = this;
        this.inventory.push(item);
    },

    // ------------------------------------------------------------------
    // Pedestals
    // ------------------------------------------------------------------

    /**
     * Something was taken out of this actor. The first time, `fires_on_take` sets off
     * the machine; every time, the others in its `offers` group shut.
     * @param {Actor} taker
     */
    onTakenFrom(taker) {
        const machineId = this.getAttribute('fires_on_take');
        if (machineId) {
            this.setAttribute('fires_on_take', false);
            const message = this.getAttribute('take_message');
            if (message) this.engine.inputManager?.showMessage(message, { style: 'warning' });
            this.engine.renderer?.effectRunner?.apply('collapse_shake');
            this._propagateSwitchEffects(true, machineId);
        }
        const others = this._otherOffers();
        for (const other of others) {
            other.close(true);
            other.setAttribute('locked', true);
        }
        if (others.length > 0) {
            this.engine.playSound?.('plunk3');
            taker.showMessage(`The other ${others.length > 1 ? 'cases snap' : 'case snaps'} shut.`);
            this.engine.updateLighting();
        }
    },

    /** The rest of this pedestal's `offers` group that still hold something. */
    _otherOffers() {
        const group = this.getAttribute('offers');
        if (!group) return [];
        return this.engine.entityManager.actors.filter(a => a !== this && !a.isDead
            && a.getAttribute('offers') === group && a.inventory.length > 0);
    },

    /** Is this the item that was on this pedestal? A stack has lost its tag, so goes by kind. */
    _isOffered(item) {
        const tag = this.getAttribute('offered');
        return !!tag && (item.getAttribute('offered') === tag
            || (item.getAttribute('stackable') && item.type === this.getAttribute('offered_type')));
    },

    /**
     * Someone carrying what was taken from this empty pedestal has stepped back onto
     * it: put it back and open the others.
     * @param {Actor} actor
     * @returns {boolean} Whether anything was returned
     */
    takeBackFrom(actor) {
        if (this.inventory.length > 0) return false;
        const item = actor.inventory.find(i => this._isOffered(i));
        if (!item) return false;
        if (actor.isItemEquipped(item)) {
            actor.showMessage('You would have to take it off to put it back.');
            return false;
        }
        if (item.count > 1) {
            item.count--;
            this.holdNewItem(item.type);
        } else {
            actor.inventory.splice(actor.inventory.indexOf(item), 1);
            this.holdItem(item);
        }
        this._reopenOffers();
        actor.showMessage('You put it back, and the other cases open.');
        return true;
    },

    /** The same for an item thrown onto it. */
    takeBackThrown(item) {
        if (this.inventory.length > 0 || !this._isOffered(item)) return false;
        this.engine.entityManager.removeEntity(item);
        this.holdItem(item);
        this._reopenOffers();
        this.engine.inputManager?.showMessage('It lands back in its place, and the other cases open.');
        return true;
    },

    _reopenOffers() {
        this.updateInventoryDisplay();
        for (const other of this._otherOffers()) {
            other.setAttribute('locked', false);
            other.setAttribute('open', true);
            other.setAttribute('solid', false);
            other.showOpenTiles();
        }
        this.engine.playSound?.('lock');
        this.engine.updateLighting();
    },
};
