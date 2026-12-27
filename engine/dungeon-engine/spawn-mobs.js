/**
 * DungeonEngine methods: `spawn_mobs`, an actor attribute listing the creatures,
 * things and items it brings in while the game is being played, and the actors
 * that leave by the stairs and may come back.
 *
 * Each row keeps its own countdown on the actor (`_spawnMobs`, saved with it), which
 * only runs while fewer than `max` of its actor or item are on the floor. Floors
 * nobody is on aren't simulated: an actor that goes down is simply away for a while.
 */

import { findAdjacentWalkable } from '../../core/pathfinding.js';
import { randomElement } from '../../core/util.js';
import { Actor } from '../actor/actor.js';
import { Item } from '../item.js';

const DEFAULT_EVERY = [50, 100];

/** A whole number from a [min, max] range, or from a single number. */
function rollRange(range) {
    const [min, max] = Array.isArray(range) ? range : [range, range];
    return min + Math.floor(ROT.RNG.getUniform() * (max - min + 1));
}

/** An actor's `spawn_mobs` rows. */
function rowsOf(actor) {
    const rows = actor.getAttribute('spawn_mobs');
    return Array.isArray(rows) ? rows : [];
}

/** Each row's countdown and who is away, kept on the actor. */
function progressOf(actor) {
    const rows = rowsOf(actor);
    // An actor edited since the save may have other rows; those start afresh.
    if (actor._spawnMobs?.length !== rows.length) {
        actor._spawnMobs = rows.map(row => ({ next: rollRange(row.first ?? row.every ?? DEFAULT_EVERY), away: [] }));
    }
    return actor._spawnMobs;
}

export const DungeonEngineSpawnMobs = {
    /** Whether anyone comes or goes by the stairs here, so every floor needs both. */
    stairsSpawnMobs() {
        return ['up_stairway', 'down_stairway'].some(id =>
            this.currentPrototype?.getActorData(id)?.attributes?.spawn_mobs?.length > 0);
    },

    /** Once a round: bring back whoever is due, and count down to what each actor spawns next. */
    tickSpawnMobs() {
        const spawners = this.entityManager.actors.filter(actor => !actor.isDead && rowsOf(actor).length > 0);
        for (const spawner of spawners) {
            const progress = progressOf(spawner);
            rowsOf(spawner).forEach((row, i) => {
                const state = progress[i];
                state.away = state.away.filter(traveler => !this._tickTraveler(row, traveler));

                if (this._countSpawned(row) + state.away.length >= (row.max ?? 1)) return;
                if (--state.next > 0) return;
                // Nowhere to put it: try again next round.
                if (this._spawnMob(spawner, row)) state.next = rollRange(row.every ?? DEFAULT_EVERY);
            });
        }
    },

    _countSpawned(row) {
        const em = this.entityManager;
        return row.item
            ? em.items.filter(item => item.type === row.item && !item.isDead).length
            : em.actors.filter(actor => actor.type === row.actor && !actor.isDead).length;
    },

    /** One round of someone's absence. True once they're dealt with: back, or never coming back. */
    _tickTraveler(row, traveler) {
        if (--traveler.turns > 0) return false;
        if (!traveler.returning) {
            if (ROT.RNG.getUniform() >= (row.return_chance ?? 0)) return true;
            traveler.returning = true;
        }
        const data = this.currentPrototype.getActorData(row.actor);
        const stairs = this.entityManager.findActorByAttribute('stairway', 'down');
        if (!data || !stairs) return true;
        const tile = this._tileAt(stairs);
        if (!tile) return false;

        const actor = new Actor(tile.x, tile.y, row.actor, data, this);
        actor.deserialize(traveler.actor);
        actor.x = tile.x;
        actor.y = tile.y;
        for (const id of [].concat(row.returns_with ?? [])) {
            const itemData = this.currentPrototype.getItemData(id);
            if (!itemData || actor.inventory.some(item => item.type === id)) continue;
            const item = new Item(tile.x, tile.y, itemData.id || id, itemData, this);
            item.owner = actor;
            actor.inventory.push(item);
        }
        this.entityManager.addEntity(actor);
        this.renderer?.createActorSprites(actor);
        if (actor.personality) this.scheduler?.add(actor, true);
        this._announceStairs(actor, stairs);
        this.updateLighting();
        return true;
    },

    _spawnMob(spawner, row) {
        const em = this.entityManager;
        const tile = row.radius > 0 ? this._tileAround(spawner, row) : this._tileAt(spawner);
        if (!tile) return false;
        if (row.item) return !!em.spawnItem(row.item, tile.x, tile.y);
        const actor = em.spawnActor(row.actor, tile.x, tile.y);
        if (!actor) return false;
        if (!row.radius) this._announceStairs(actor, spawner);
        if (actor.hasAttribute('light_source') || actor.hasAttribute('solid')) this.updateLighting();
        return true;
    },

    /** An actor's own tile if something can stand there, else one beside it. */
    _tileAt(spawner) {
        if (!spawner.hasAttribute('solid') && !this.entityManager.getSolidActorAt(spawner.x, spawner.y)) {
            return { x: spawner.x, y: spawner.y };
        }
        return findAdjacentWalkable(spawner, this.entityManager);
    },

    /** An open tile within the row's `radius` and in sight of the actor, without one there already. */
    _tileAround(spawner, row) {
        const em = this.entityManager;
        const tiles = em.openTilesAround([spawner], row.radius).filter(t => row.item
            ? !em.getItemAt(t.x, t.y)
            : !em.getActorsAt(t.x, t.y).some(a => !a.isDead && a.type === row.actor));
        return tiles.length ? randomElement(tiles) : null;
    },

    /** Say so when someone uses a stairway. What appears around one, or by anything else, just turns up. */
    _announceStairs(actor, stairs) {
        const direction = stairs.getAttribute('stairway');
        if (!direction) return;
        const how = direction === 'up' ? 'comes down the stairs' : 'comes up the stairs';
        this.inputManager?.showMessage(`${actor.getNameWithArticle(true)} ${how}.`, { x: actor.x, y: actor.y });
    },

    /**
     * Take an actor off the floor by the stairs, leaving the game where it is. One
     * that goes down is away for as long as the row that spawned it says and may
     * return; one that goes up, or has no such row, is gone for good.
     * @param {Actor} actor
     * @param {'up'|'down'} direction
     */
    leaveFloor(actor, direction) {
        if (direction === 'down') {
            for (const spawner of this.entityManager.actors) {
                const i = spawner.isDead ? -1 : rowsOf(spawner).findIndex(row => row.actor === actor.type && row.away);
                if (i < 0) continue;
                progressOf(spawner)[i].away.push({ turns: rollRange(rowsOf(spawner)[i].away), actor: actor.serialize() });
                break;
            }
        }
        this.inputManager?.showMessage(
            `${actor.getNameWithArticle(true)} goes ${direction} the stairs.`, { x: actor.x, y: actor.y });
        this.renderer?.clearSpeedTrail(actor);
        this.entityManager.removeEntity(actor);
        // It may be in the middle of its own turn, which has nothing left to do.
        actor.isDead = true;
        this.updateLighting();
    },
};
