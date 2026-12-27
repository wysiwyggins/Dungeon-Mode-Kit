/**
 * Behaviors: playing the game without a player. Keeping a torch lit, recovering, eating,
 * picking winnable fights, using wands, staffs and scrolls, taking stairs, leaving
 * with the goal and searching dead ends. Used by the `hero` personality.
 */

import { followRoute, looksDangerous, nearestTileStep, routePassable } from './ai.js';
import { spellWorthCastingOn } from './special.js';
import { getChebyshevDistance, resolveQuarry, traceSpellPath } from '../core/pathfinding.js';
import { spellFromItem } from '../core/spells.js';
import {
    ALL_DIRS,
    SEARCH_TURNS,
    THOROUGH_SEARCH_RADIUS,
    THOROUGH_SEARCH_STRENGTH,
    shuffleArray
} from '../core/util.js';

const DEFAULT_LOW_HEALTH = 0.4;
const DEFAULT_LOW_SUPPLY = 0.3;
const DEFAULT_ENGAGE_HEALTH = 0.6;
const DEFAULT_SEARCH_EVERY = 25;
// Turns spent chasing one creature without hurting it, or backing away from one.
const CHASE_TURNS = 20;
const RETREAT_TURNS = 15;
// How far to keep from spreading gas and fire.
const DANGER_MARGIN = 2;
// Turns per floor spent backing off from gas and fire it isn't in yet. A trap that
// re-arms beside the only way on would otherwise turn it back forever.
const MAX_DANGER_TURNS = 40;
// Searched spots this close together cover the same walls.
const SEARCH_SPACING = 3;
// Blinking away has to gain at least this many tiles to be worth a charge.
const MIN_BLINK_GAIN = 3;
// Scrolls that act on one thing in the pack, which a player picks from a list.
const PICKER_SCROLLS = { identify_item: 'identify', enchant_item: 'enchant', protect_item: 'protect' };
// How many times to search the whole floor before accepting there's nothing to find.
const MAX_SEARCH_SWEEPS = 4;

function healthFraction(actor) {
    const health = actor.stats?.health;
    return health?.max > 0 ? health.current / health.max : 1;
}

/**
 * Hostile creatures the actor can see, nearest first. With a faction, those are its
 * enemies; without one, whatever is hostile to a player.
 */
function visibleHostiles(actor) {
    const isFoe = other => (actor.getFaction()
        ? actor.isEnemyOf(other) : other.isHostile() && !other.isPlayerAlly());
    const distance = other => getChebyshevDistance(actor.x, actor.y, other.x, other.y);
    return actor.engine.entityManager.actors
        .filter(other => other !== actor && !other.isDead && other.stats?.health !== undefined
            && isFoe(other) && !other.isDisguised?.()
            && !other.isAnonymous() && actor.seesTile(other.x, other.y)
            && actor.canSeeTarget(other))
        .sort((a, b) => distance(a) - distance(b));
}

/**
 * Health the actor should expect to lose killing these creatures one after
 * another while all of them attack. Infinity if one can't be hurt.
 */
function expectedDamage(actor, hostiles) {
    let turns = 0;
    let damage = 0;
    for (const hostile of hostiles) {
        const ours = actor.predictCombat(hostile);
        if (!ours.hitsToKill || !(ours.hitChance > 0)) return Infinity;
        turns += ours.hitsToKill / (ours.hitChance / 100);
        const theirs = hostile.predictCombat(actor);
        damage += turns * theirs.damage * theirs.hitChance / 100;
    }
    return damage;
}

/**
 * Whether the actor would expect to win a fight with everything hostile in sight.
 * A `tactician` works it out from the same numbers its info panels show. Anyone else
 * goes by experience: it takes on whatever hasn't already beaten it back.
 */
function expectsToWin(actor, hostiles, healthToKeep) {
    if (actor.hasAttribute('tactician')) {
        return actor.stats.health.current - expectedDamage(actor, hostiles) >= healthToKeep;
    }
    return !hostiles.some(h => actor._beatenBackBy?.has(h.type));
}

/** Whether the actor has come across this stairway; it doesn't know the map in advance. */
function knowsOf(actor, stairway) {
    return actor.knowsTile(stairway.x, stairway.y);
}

/** Walk to a known stairway and take it. False if there's none, or no way to it. */
function headForStairway(actor, stairway) {
    if (!stairway || !knowsOf(actor, stairway)) return false;
    const engine = actor.engine;
    if (actor.x === stairway.x && actor.y === stairway.y) {
        const direction = stairway.getAttribute('stairway');
        // Only the player character takes the game along.
        if (actor.isPlayerCharacter()) engine.changeFloorAfterTurn(() => engine.useStairway(direction));
        else engine.leaveFloor(actor, direction);
        return true;
    }
    // A sealed stairway can't be entered; only the escape exit opens when bumped.
    if (stairway.hasAttribute('solid') && !engine.isEscapeExitActor(stairway)) return false;
    return !!followRoute(actor, stairway.x, stairway.y)?.actionTaken;
}

/** Whether the actor is carrying what its `seeks` attribute names. */
function hasWhatItSeeks(actor) {
    const { itemIds } = resolveQuarry(actor.engine, actor.getAttribute('seeks'));
    return actor.inventory.some(item => itemIds.has(item.type));
}

/** Tiles the actor can walk to that have something solid beside them, nearest first. */
function reachableWallSides(actor) {
    const em = actor.engine.entityManager;
    const passable = routePassable(actor);
    const seen = new Set([`${actor.x},${actor.y}`]);
    const queue = [{ x: actor.x, y: actor.y }];
    const spots = [];
    for (const tile of queue) {
        let besideWall = false;
        for (const { dx, dy } of ALL_DIRS) {
            const x = tile.x + dx;
            const y = tile.y + dy;
            const key = `${x},${y}`;
            if (em.getSolidActorAt(x, y)) besideWall = true;
            if (seen.has(key) || !passable(x, y)) continue;
            seen.add(key);
            queue.push({ x, y });
        }
        if (besideWall) spots.push(tile);
    }
    return spots;
}

/** Whether there's fire or harmful gas in sight on this tile or close enough to spread to it. */
function isNearDanger(actor, x, y) {
    for (let dy = -DANGER_MARGIN; dy <= DANGER_MARGIN; dy++) {
        for (let dx = -DANGER_MARGIN; dx <= DANGER_MARGIN; dx++) {
            if (looksDangerous(actor, x + dx, y + dy)) return true;
        }
    }
    return false;
}

/** Step toward the nearest tile clear of danger, through it if there's no way round. */
function leaveDanger(actor) {
    const isSafe = (x, y) => !isNearDanger(actor, x, y);
    const isOpen = (x, y) => actor.hasFloorAt(x, y) && !actor.engine.entityManager.getSolidActorAt(x, y);
    const step = nearestTileStep(actor, isSafe, routePassable(actor)) ?? nearestTileStep(actor, isSafe, isOpen);
    if (!step) return false;
    const result = actor.tryMove(step.x, step.y);
    return result.moved || result.actionTaken;
}

/**
 * Spend a turn searching from this tile. Like a player's search it takes several
 * turns in a row, and turns up nothing if broken off.
 * @returns {{done: boolean, found: *}}
 */
function searchHere(actor) {
    const last = actor._searching;
    const isContinued = last && last.turn === actor._turnCount - 1 && last.x === actor.x && last.y === actor.y;
    const count = isContinued ? last.count + 1 : 1;
    if (count < SEARCH_TURNS) {
        actor._searching = { turn: actor._turnCount, x: actor.x, y: actor.y, count };
        return { done: false, found: null };
    }
    actor._searching = null;
    const mechanics = actor.engine.getMechanics();
    const found = actor.engine.searchFrom(actor,
        mechanics.thorough_search_strength ?? THOROUGH_SEARCH_STRENGTH,
        mechanics.search_radius ?? THOROUGH_SEARCH_RADIUS);
    return { done: true, found };
}

/** What a player would know of an item's magic: 'good', 'bad' or null for no idea. */
function knownPolarity(item) {
    return item.identified === false ? item.getDetectedMagicPolarity() : item.getMagicPolarity();
}

/**
 * Stats the actor should top up, emptiest first: those below `lowSupply`, or low
 * enough to be doing harm. Only ones where running low matters, because it kills, has
 * a level that warns or hurts, or pays for another stat. Health is `recover`'s job.
 */
function statsRunningLow(actor, lowSupply) {
    const stats = Object.entries(actor.stats || {});
    const fraction = stat => stat.current / stat.max;
    return stats.filter(([name, stat]) => {
        if (name === 'health' || !(stat.max > 0) || stat.show_as === 'hidden') return false;
        const levels = (stat.thresholds || []).filter(level => level.below !== undefined);
        const matters = stat.fatal === true || levels.length > 0
            || stats.some(([, other]) => other.restore_from === name);
        const harmful = levels.filter(level => level.state || level.per_turn).map(level => level.below);
        return matters && fraction(stat) <= Math.max(lowSupply, ...harmful);
    }).sort(([, a], [, b]) => fraction(a) - fraction(b));
}

/**
 * The item in the pack to restore a stat with: the most filling one that won't go to
 * waste, else the least wasteful. An unidentified one will do if everything of its
 * type restores that stat, the way any food is known to be food.
 */
function itemRestoring(actor, statName) {
    const stat = actor.stats[statName];
    const missing = stat.max - stat.current;
    const prototype = actor.engine.currentPrototype;
    const restores = effect => effect?.[statName] === 'max' || effect?.[statName] > 0;
    const isKnownTo = (item) => {
        if (item.identified !== false) return true;
        const type = prototype.items[item.type]?.type;
        return !!type && prototype.getItemsOfType(type)
            .every(id => restores(prototype.getItemData(id)?.attributes?.use_effect));
    };
    const amount = (item) => {
        // What an unidentified one is worth isn't known, so it's tried last
        if (item.identified === false) return Infinity;
        const value = item.getAttribute('use_effect')[statName];
        return value === 'max' ? stat.max : value;
    };
    const waste = item => Math.max(0, amount(item) - missing);
    return actor.inventory
        .filter(item => item.hasAttribute('consumable') && restores(item.getAttribute('use_effect'))
            && knownPolarity(item) !== 'bad' && isKnownTo(item))
        .sort((a, b) => (waste(a) === waste(b) ? 0 : waste(a) - waste(b)) || amount(b) - amount(a))[0];
}

/**
 * Defense gained by swapping the armor being worn for this, going by what a player is
 * shown before putting it on. 0 if it's no better, or can't or shouldn't be swapped.
 */
function armorGain(actor, item) {
    // Armor already swapped out stays off: an unknown flaw in each of two could
    // otherwise make the other one always look better.
    if (actor._outgrownArmor?.has(item) || knownPolarity(item) === 'bad') return 0;
    const preview = item.previewEquipDelta(actor);
    const displaced = preview?.displaced;
    if (!displaced || !preview.canEquip || displaced.hasAttribute('cursed')) return 0;
    // Only plain armor is traded away, not a crown or anything with another use.
    const effects = Object.keys(displaced.getAttribute('wear_effect') || {});
    if (effects.length !== 1 || effects[0] !== 'defense' || displaced.hasAttribute('light_source')
        || displaced.type === actor.engine.currentPrototype.config?.goal_item) return 0;
    if (preview.changes.some(change => change.to < change.from)) return 0;
    const defense = preview.changes.find(change => change.stat === 'defense');
    return defense ? defense.to - defense.from : 0;
}

/** Whether applying this state would hurt the creature it's applied to. */
function isHarmfulState(actor, applyState) {
    const { name } = actor.constructor.parseApplyState(applyState);
    return actor.engine.globalStates?.[name]?.magic_polarity === 'bad';
}

/** Whether an aimed spell the actor knows would do a hostile creature some harm, or take it out of the fight. */
function isSpellForEnemies(actor, spell, target) {
    const effect = spell.effect;
    if (effect.center || effect.outer) {
        // Fire and gas spread to whoever threw them.
        const reach = (effect.radius ?? 0) + 1;
        return getChebyshevDistance(actor.x, actor.y, target.x, target.y) > reach;
    }
    return effect.bolt_damage < 0 || effect.target_effect?.health < 0
        || !!(effect.teleport_target || effect.dominate_target || effect.polymorph_target)
        || (!!effect.apply_state && isHarmfulState(actor, effect.apply_state) && spellWorthCastingOn(spell, target));
}

/** Whether a spell from the actor would get as far as this tile. */
function hasClearShot(actor, target) {
    const em = actor.engine.entityManager;
    const { path } = traceSpellPath(actor.x, actor.y, target.x, target.y, (x, y) => em.getSolidActorAt(x, y));
    const end = path[path.length - 1];
    return !!end && end.x === target.x && end.y === target.y;
}

/** Zap one of the nearest hostile creatures there's any point zapping with this wand or staff. */
function zapAt(actor, item, hostiles) {
    const isKnown = item.identified !== false;
    const spell = spellFromItem(item);
    for (const hostile of hostiles) {
        if (!hasClearShot(actor, hostile)) continue;
        const castAt = actor.clampToSpellRange(item, hostile);
        if (isKnown && (castAt !== hostile || !isSpellForEnemies(actor, spell, hostile))) continue;
        if (castAt && actor.castFromItem(item, castAt)) return true;
    }
    return false;
}

/** Whether a scroll the actor knows would help in the fight it's in. */
function isBattleScroll(actor, item) {
    if (item.getAttribute('use_effect') !== 'cast_spell') return false;
    const spell = spellFromItem(item);
    if (spell.effect.summon) return true;
    if (!spell.effect.apply_state || !isHarmfulState(actor, spell.effect.apply_state)) return false;
    return actor.engine.getSpellAreaTargets(actor, spell)
        .some(other => other.isHostile() && spellWorthCastingOn(spell, other));
}

/** Whether reading a scroll the actor knows would do it any good now, with no enemy about. */
function isScrollUseful(actor, item) {
    const engine = actor.engine;
    switch (item.getAttribute('use_effect')) {
        case 'identify_item': case 'enchant_item': case 'protect_item':
            return actor.getScrollTargets(item, PICKER_SCROLLS[item.getAttribute('use_effect')]).length > 0;
        case 'remove_curse':
            return Object.values(actor.equipment).some(worn => worn?.hasAttribute('cursed'));
        case 'recharge_items':
            return actor.inventory.some(i => i.stats?.[i.getAttribute('charge_stat')]?.per_turn > 0 && !actor.isItemCharged(i));
        case 'reveal_map':
            return !!engine.lightingManager
                && !(actor.isViewpoint() ? engine.mappedFloors.has(engine.currentFloor) : actor.knowsWholeFloor());
        default:
            return false;
    }
}

/**
 * Read a scroll. One that acts on something in the pack is used on what's worn or
 * wielded if it can be, and is wasted if there's nothing to use it on.
 */
function readScroll(actor, scroll) {
    if (actor.getItemUseBlocker(scroll)) return false;
    const kind = PICKER_SCROLLS[scroll.getAttribute('use_effect')];
    if (!kind) return actor.useItem(scroll);
    const targets = actor.getScrollTargets(scroll, kind);
    const inUse = Object.values(actor.equipment);
    const target = targets.find(i => inUse.includes(i)) ?? targets[0];
    if (target) actor.applyScrollTo(scroll, kind, target);
    else actor.consumeItem(scroll);
    scroll.identify();
    return true;
}

const isScroll = item => item.getAttribute('use_verb') === 'Read';
const isZappable = item => item.getAttribute('use_effect') === 'targeted_spell';

/** Leave a fight by magic it knows it has: a scroll of teleportation, or blinking out of reach. */
function escapeByMagic(actor, threats) {
    const teleport = actor.inventory.find(i => isScroll(i) && i.identified !== false
        && i.getAttribute('use_effect') === 'teleport');
    if (teleport && readScroll(actor, teleport)) return true;

    const blink = actor.inventory.find(i => isZappable(i) && i.identified !== false
        && spellFromItem(i).effect.blink_self && actor.isItemCharged(i));
    if (!blink) return false;
    const nearest = (x, y) => Math.min(...threats.map(t => Math.hypot(x - t.x, y - t.y)));
    const passable = routePassable(actor);
    const range = Math.floor(blink.getAttribute('spell_range') ?? actor.visionRange);
    let best = null;
    let bestDistance = nearest(actor.x, actor.y) + MIN_BLINK_GAIN;
    for (let y = actor.y - range; y <= actor.y + range; y++) {
        for (let x = actor.x - range; x <= actor.x + range; x++) {
            if (nearest(x, y) < bestDistance || !actor.seesTile(x, y)) continue;
            const tile = { x, y };
            if (!passable(x, y) || isNearDanger(actor, x, y)) continue;
            if (actor.clampToSpellRange(blink, tile) !== tile || !isLineOpen(actor, tile)) continue;
            best = tile;
            bestDistance = nearest(x, y);
        }
    }
    return !!best && actor.castFromItem(blink, best);
}

/** Whether nothing solid stands between the actor and a tile. */
function isLineOpen(actor, tile) {
    const em = actor.engine.entityManager;
    return traceSpellPath(actor.x, actor.y, tile.x, tile.y, (x, y) => em.getSolidActorAt(x, y)).blockedAt === null;
}

export const BehaviorsHero = {
    /**
     * Light an unlit torch from the pack when nothing carried is burning. Prefers
     * whatever gives the most light. Skipped where there's no darkness, and under
     * water, which would put it straight out.
     */
    light_torch: (actor) => {
        if (!actor.engine.lightingManager || actor.isSubmerged) return false;
        const togglesLight = item => item.getAttribute('use_effect') === 'toggle_torch';
        if (actor.inventory.some(item => togglesLight(item) && item.hasAttribute('light_source'))) return false;

        const radiusWhenLit = item => {
            const lit = actor.engine.currentPrototype.getItemData(item.getAttribute('toggle_to'));
            return Number(lit?.attributes?.light_source) || 0;
        };
        const unlit = actor.inventory
            .filter(item => togglesLight(item) && (item.stats?.burns?.current ?? 1) > 0)
            .sort((a, b) => radiusWhenLit(b) - radiusWhenLit(a));
        return unlit.some(item => actor.useItem(item));
    },

    /**
     * Put on something wearable from the pack if that slot is empty, or if it's better
     * armor than what's there. Takes as long as it takes a player.
     */
    wear_found: (actor) => {
        if (actor.isEquipping()) return false;
        const isFree = slot => (slot === 'ring'
            ? !actor.equipment.ring1 || !actor.equipment.ring2
            : !actor.equipment[slot]);
        const isWorn = item => Object.values(actor.equipment).includes(item);
        const item = actor.inventory.find(i => i.getAttribute('wearable') && !isWorn(i)
            && isFree(i.getAttribute('wearable')) && actor.canEquipItem(i).canEquip);
        if (item) return actor.equipItem(item);

        const best = actor.inventory
            .map(i => ({ item: i, gain: armorGain(actor, i) }))
            .sort((a, b) => b.gain - a.gain)[0];
        if (!(best?.gain > 0)) return false;
        const { displaced } = best.item.previewEquipDelta(actor);
        if (!actor.equipItem(best.item)) return false;
        (actor._outgrownArmor ??= new WeakSet()).add(displaced);
        return true;
    },

    /**
     * Step out of fire and harmful gas. Below `low_health`, drink whatever potion is
     * in the pack, known or not (only ones already identified as harmful are left
     * alone). With none left, get away by magic it knows it has, else back away from hostile creatures in sight, each for a
     * limited time so it can't be held in a corner forever. False when cornered, so
     * it falls through and fights.
     */
    recover: (actor, data) => {
        if (looksDangerous(actor, actor.x, actor.y)) {
            if (leaveDanger(actor)) return true;
        } else if (isNearDanger(actor, actor.x, actor.y) && (actor._dangerTurns ?? 0) < MAX_DANGER_TURNS) {
            actor._dangerTurns = (actor._dangerTurns ?? 0) + 1;
            if (leaveDanger(actor)) return true;
        }
        if (healthFraction(actor) >= (data?.low_health ?? DEFAULT_LOW_HEALTH)) return false;

        const attacker = actor._lastAttacker;
        if (attacker && !attacker.isDead && actor.isUnderAttack()) {
            (actor._beatenBackBy ??= new Set()).add(attacker.type);
        }

        const prototype = actor.engine.currentPrototype;
        const potionIds = prototype.getItemsOfType('potion');
        const potion = actor.inventory.find(item => potionIds.includes(item.type)
            && !(item.identified && item.getAttribute('magic_polarity') === 'bad'));
        if (potion && actor.useItem(potion)) return true;

        const hostiles = visibleHostiles(actor);
        if (hostiles.length > 0 && escapeByMagic(actor, hostiles)) return true;

        const retreats = (actor._retreatTurns ??= new WeakMap());
        const threats = hostiles.filter(h => (retreats.get(h) ?? 0) < RETREAT_TURNS);
        if (threats.length === 0) return false;

        const nearest = (x, y) => Math.min(...threats.map(t => Math.hypot(x - t.x, y - t.y)));
        const passable = routePassable(actor);
        let best = null;
        let bestDistance = nearest(actor.x, actor.y);
        for (const { dx, dy } of shuffleArray([...ALL_DIRS])) {
            const x = actor.x + dx;
            const y = actor.y + dy;
            if (!passable(x, y) || actor.isCornerBlockedTo(x, y)) continue;
            const distance = nearest(x, y);
            if (distance > bestDistance) {
                best = { x, y };
                bestDistance = distance;
            }
        }
        if (!best) return false;
        for (const threat of threats) retreats.set(threat, (retreats.get(threat) ?? 0) + 1);
        const result = actor.tryMove(best.x, best.y);
        return result.moved || result.actionTaken;
    },

    /**
     * Eat, or use whatever else restores it, when a stat like nutrition runs down to
     * `low_supply` or low enough to do harm.
     */
    restore_stats: (actor, data) => {
        for (const [name] of statsRunningLow(actor, data?.low_supply ?? DEFAULT_LOW_SUPPLY)) {
            const item = itemRestoring(actor, name);
            if (item && actor.useItem(item)) return true;
        }
        return false;
    },

    /**
     * With something hostile in sight: zap a wand or staff at it to find out what it
     * does, or a staff known to help. Wands don't recharge, so known ones, and scrolls
     * that help in a fight, are kept for when it's below `low_health` or doesn't expect
     * to win. Leaves alone whatever it knows is harmful to use.
     */
    use_magic: (actor, data) => {
        const items = actor.inventory.filter(i => knownPolarity(i) !== 'bad'
            && (isZappable(i) ? actor.isItemCharged(i) : isScroll(i) && i.identified !== false));
        if (items.length === 0) return false;
        const hostiles = visibleHostiles(actor);
        if (hostiles.length === 0) return false;

        const lowHealth = data?.low_health ?? DEFAULT_LOW_HEALTH;
        const inTrouble = healthFraction(actor) < lowHealth
            || !expectsToWin(actor, hostiles, actor.stats.health.max * lowHealth);
        for (const item of items) {
            if (isScroll(item)) {
                if (inTrouble && isBattleScroll(actor, item) && readScroll(actor, item)) return true;
                continue;
            }
            const recharges = item.stats?.[item.getAttribute('charge_stat')]?.per_turn > 0;
            if ((inTrouble || recharges || item.identified === false) && zapAt(actor, item, hostiles)) return true;
        }
        return false;
    },

    /**
     * At `engage_health` or better with nothing hostile in sight: read scrolls to find
     * out what they do, and known ones that would help.
     */
    read_scrolls: (actor, data) => {
        if (healthFraction(actor) < (data?.engage_health ?? DEFAULT_ENGAGE_HEALTH)) return false;
        const scroll = actor.inventory.find(i => isScroll(i) && knownPolarity(i) !== 'bad'
            && !actor.getItemUseBlocker(i) && (i.identified === false || isScrollUseful(actor, i)));
        if (!scroll || visibleHostiles(actor).length > 0) return false;
        return readScroll(actor, scroll);
    },

    /**
     * At `engage_health` or better, go after the nearest visible hostile creature if
     * it expects to beat everything hostile in sight (see expectsToWin). Gives up on one it has chased for a while without hurting.
     */
    engage_hostiles: (actor, data) => {
        if (healthFraction(actor) < (data?.engage_health ?? DEFAULT_ENGAGE_HEALTH)) return false;
        const hostiles = visibleHostiles(actor);
        if (hostiles.length === 0) return false;

        const healthToKeep = actor.stats.health.max * (data?.low_health ?? DEFAULT_LOW_HEALTH);
        if (!expectsToWin(actor, hostiles, healthToKeep)) return false;

        const chases = (actor._chases ??= new WeakMap());
        for (const hostile of hostiles) {
            const health = hostile.stats.health.current;
            let chase = chases.get(hostile);
            if (!chase || chase.health !== health) {
                chase = { health, turns: 0 };
                chases.set(hostile, chase);
            }
            if (chase.turns >= CHASE_TURNS) continue;
            chase.turns++;
            if (followRoute(actor, hostile.x, hostile.y)?.actionTaken) return true;
        }
        return false;
    },

    /**
     * Every `search_every` turns, stop and search for hidden traps and doors, unless
     * something hostile is in sight. It walks round any trap it finds.
     */
    search_for_traps: (actor, data) => {
        const now = actor._turnCount;
        actor._searchedOnTurn ??= now;
        if (now - actor._searchedOnTurn < (data?.search_every ?? DEFAULT_SEARCH_EVERY)) return false;
        if (visibleHostiles(actor).length > 0) return false;
        if (searchHere(actor).done) actor._searchedOnTurn = now;
        return true;
    },

    /**
     * Holding what the game's win needs: carry it to the exit. For an escape win
     * that's up to the exit floor's sealed stairs, which open for it; for an exit
     * win, the last floor's exit. A hero who isn't the player character can't win; it
     * goes up and out with what it `seeks`.
     */
    leave_with_goal: (actor) => {
        const engine = actor.engine;
        if (!actor.isPlayerCharacter()) {
            return hasWhatItSeeks(actor)
                && headForStairway(actor, engine.entityManager.findActorByAttribute('stairway', 'up'));
        }
        if (!engine.checkPrototypeWinConditions()) return false;
        const winState = engine.currentPrototype.config.win_state;
        const stairs = dir => engine.entityManager.findActorByAttribute('stairway', dir);
        if (winState.via === 'escape') {
            const goingUp = engine.currentFloor >= (winState.exit_floor ?? 1);
            return headForStairway(actor, stairs(goingUp ? 'up' : 'down'));
        }
        if (winState.via === 'exit') {
            return headForStairway(actor, engine.isExitWinFloor(engine.currentFloor)
                ? engine.exitWinStairway() : stairs('down'));
        }
        return false;
    },

    /**
     * Go down a floor, or out through the exit where that wins. List it after
     * `explore` to see the whole floor first. Stairs to another prototype are left
     * to a controlled player.
     */
    take_stairs: (actor) => {
        const engine = actor.engine;
        if (!actor.isPlayerCharacter() || engine.currentFloor < engine.getTotalFloors()) {
            return headForStairway(actor, engine.entityManager.findActorByAttribute('stairway', 'down'));
        }
        const needsMore = engine.currentPrototype.config.win_state?.conditions?.length > 0
            && !engine.checkPrototypeWinConditions();
        if (!engine.isExitWinFloor(engine.currentFloor) || needsMore) return false;
        return headForStairway(actor, engine.exitWinStairway());
    },

    /**
     * No way on that it knows of: try each switch it has found, then search beside
     * the walls for hidden doors, taking as long over each spot as a player would.
     */
    search_dead_end: (actor) => {
        const engine = actor.engine;
        const tried = (actor._triedSwitches ??= new Set());
        for (const lever of engine.entityManager.actors) {
            if (lever.isDead || tried.has(lever) || !lever.hasAttribute('switchable')) continue;
            if (!lever.hasAttribute('solid') || lever.hasAttribute('hidden') || !knowsOf(actor, lever)) continue;
            const beside = getChebyshevDistance(actor.x, actor.y, lever.x, lever.y) <= 1
                && !actor.isCornerBlockedTo(lever.x, lever.y);
            const result = followRoute(actor, lever.x, lever.y);
            if (beside || !result) tried.add(lever);
            if (result?.actionTaken) {
                if (beside) actor._exploreGivenUp?.clear();
                return true;
            }
        }

        const search = (actor._deadEndSearch ??= { spots: [], sweeps: 0 });
        if (search.sweeps >= MAX_SEARCH_SWEEPS) return false;
        const searched = tile => search.spots
            .some(s => getChebyshevDistance(s.x, s.y, tile.x, tile.y) <= SEARCH_SPACING);
        const spot = reachableWallSides(actor).find(tile => !searched(tile));
        if (!spot) {
            search.spots = [];
            search.sweeps++;
            return false;
        }
        if (spot.x !== actor.x || spot.y !== actor.y) {
            const result = followRoute(actor, spot.x, spot.y);
            if (!result?.actionTaken) search.spots.push(spot);
            return !!result?.actionTaken;
        }

        const { done, found } = searchHere(actor);
        if (!done) return true;
        search.spots.push(spot);
        if (found) {
            search.spots = [];
            search.sweeps = 0;
            actor._exploreGivenUp?.clear();
        }
        return true;
    },
};
