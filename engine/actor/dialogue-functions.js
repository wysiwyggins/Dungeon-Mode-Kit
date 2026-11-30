/**
 * Engine functions an ink story can call during a conversation, and the
 * templates its text can use. Declare each function in the .ink with EXTERNAL,
 * plus a same-named ink function as a fallback so the story still previews in
 * Inky:
 *
 *   EXTERNAL give(slot)
 *   === function give(slot) ===
 *   ~ return true
 *
 * "speaker" is the actor being talked to; "listener" is the one who opened the
 * conversation (the player). InkDialogueController binds these once per story,
 * and each call reads the current conversation's actors from getContext().
 *
 * Dialogue talks about items through slots and wants, so it never has to name
 * an item and keeps working when the actor's data changes:
 *
 * - A slot is a position in the speaker's `default_items` (1 = first). It's
 *   fixed: giving away slot 1 leaves slot 1 empty and slot 2 where it was. Items
 *   the speaker gets later (from a trade) have no slot.
 * - `wants` (an actor attribute, else its personality's) is the item id or type
 *   the speaker trades for, e.g. "torch_unlit" or "food".
 * - A merchant also has a `currency` (an item id, e.g. "gold_coin", or "wealth"
 *   for the listener's banked treasure of any kind; see WEALTH) and `prices`
 *   (item id → how many of the currency it charges). An item missing from
 *   `prices` costs its `default_price` (else DEFAULT_PRICE). It sells its slots
 *   at those prices and buys back anything at half price (buy/sell).
 *   It may haggle: knock some off a slot's price for one of the listener's
 *   items, chosen by `haggle_for` (else `wants`; "any" = anything), with
 *   `haggle_chance` (default 0.5) per slot. See haggleOffer.
 *
 * Equipped items are never counted or handed over, so nobody gives away what
 * they're wearing.
 */

import { resolveQuarry } from '../../core/pathfinding.js';
import { randomElement, resolveTemplate } from '../../core/util.js';
import { Item } from '../item.js';

/** Display name with an article, for messages ("a bread", "Pohře"). */
function named(engine, entity, capitalize = false) {
    return engine.inputManager?.getEntityNameWithArticle(entity, { capitalize })
        || entity.getDisplayName?.() || entity.name;
}

/** An item's name as the player knows it (unidentified items stay unidentified). */
function itemName(item) {
    return item.getDisplayName?.() ?? item.name;
}

/** What `actor` trades for: its `wants` attribute, else its personality's. */
function wantsOf(actor) {
    return actor?.getAttribute?.('wants') || actor?.personality?.data?.wants || null;
}

/** The actor's item in a slot, if it's still there (and not equipped). */
function slotItem(actor, slot) {
    const n = Number(slot);
    return actor.inventory.find(i => i.inventorySlot === n && !actor.isItemEquipped?.(i)) || null;
}

/** `actor`'s unequipped items matching an item id or type. */
function heldMatching(actor, itemType) {
    if (!itemType) return [];
    const ids = resolveQuarry(actor.engine, itemType).itemIds;
    return actor.inventory.filter(i => ids.has(i.type) && !actor.isItemEquipped?.(i));
}

/** Count of a list of items, stacks included. */
function countOf(items) {
    return items.reduce((n, i) => n + (i.count || 1), 0);
}

/**
 * Take one of `held` (an item in `actor`'s inventory) out: one off a stack, or
 * the whole item.
 * @returns {{ item: Item, restore: Function }} restore() puts it back if the
 *   hand-over fails.
 */
function takeOne(actor, held) {
    if ((held.count || 1) > 1) {
        const data = actor.engine.currentPrototype?.getItemData(held.type);
        if (data) {
            held.count -= 1;
            const one = new Item(-1, -1, held.type, data, actor.engine);
            return { item: one, restore: () => { held.count += 1; } };
        }
    }
    actor.inventory = actor.inventory.filter(i => i !== held);
    // The slot belongs to the giver's default_items; it means nothing to the new owner.
    const slot = held.inventorySlot;
    delete held.inventorySlot;
    actor.updateInventoryDisplay?.();
    return {
        item: held,
        restore: () => {
            if (slot != null) held.inventorySlot = slot;
            actor.inventory.push(held);
            held.owner = actor;
            actor.updateInventoryDisplay?.();
        },
    };
}

/**
 * Put `item` into an NPC's inventory, merging into a matching stack. Skips
 * pickUpItem on purpose: an item handed over in conversation isn't announced as
 * a pickup, and the NPC keeps it whatever its `inventory` capacity, so a trade
 * never destroys what the player gave (it drops when the NPC dies).
 * @returns {Function} Undo: takes the item back out again
 */
function receiveInto(actor, item) {
    const stack = item.getAttribute('stackable') && actor.inventory.find(i => i.canStackWith?.(item));
    if (stack) {
        stack.count = (stack.count || 1) + (item.count || 1);
    } else {
        actor.inventory.push(item);
        item.owner = actor;
    }
    actor.updateInventoryDisplay?.();
    return () => {
        if (stack) stack.count -= (item.count || 1);
        else actor.inventory = actor.inventory.filter(i => i !== item);
        actor.updateInventoryDisplay?.();
    };
}

/** The speaker's item for give(): a slot number, or an item id/type string. */
function speakerItemFor(speaker, which) {
    if (typeof which === 'number') return slotItem(speaker, which);
    if (typeof which === 'string') return heldMatching(speaker, which)[0] || null;
    return null;
}

/** Speaker → listener, one of `held`. Returns true if the listener took it. */
function handOver(context, held) {
    const { speaker, listener } = context;
    const engine = speaker.engine;
    const handed = takeOne(speaker, held);
    if (listener.isPlayerControlled()) {
        engine.inputManager?.showMessage(`${named(engine, speaker, true)} offers you ${named(engine, handed.item)}.`);
    }
    // pickUpItem handles stacking, the full-pack message, sound and pickup text.
    if (!listener.pickUpItem(handed.item)) {
        handed.restore();
        return false;
    }
    context.given = handed.item;
    return true;
}

/**
 * Listener → speaker, one of `held`. Returns an undo function. No messages or
 * side effects yet: announceReceived does those once the exchange stands, so a
 * trade that's undone leaves no trace in the log.
 */
function receiveFrom(context, held) {
    const { speaker, listener } = context;
    const handed = takeOne(listener, held);
    const undoReceive = receiveInto(speaker, handed.item);
    context.taken = handed.item;
    return () => {
        undoReceive();
        handed.restore();
        context.taken = null;
    };
}

/** Tell the player what they handed over, and update what depends on it. */
function announceReceived(context) {
    const { speaker, listener, taken } = context;
    if (!taken || !listener.isPlayerControlled()) return;
    const engine = speaker.engine;
    engine.inputManager?.showMessage(`You give ${named(engine, taken)} to ${named(engine, speaker)}.`);
    engine.playSound?.(taken.getAttribute('pickup_sound') || 'tone3');
    // Losing an item can re-lock a `holding:` condition lock.
    engine.refreshConditionLocks?.();
    engine.interfaceManager?.updateSidebar?.();
}

/** The item id a merchant is paid in (its `currency` attribute). */
function currencyOf(actor) {
    return actor?.getAttribute?.('currency') || null;
}

/**
 * The `currency` that means "any banked treasure": the listener's treasure
 * totals (treasure_tally, e.g. gold nuggets and thaler coins) plus any plain
 * `wealth` counter, all one pool. Payment comes off the largest totals first.
 */
const WEALTH = 'wealth';

// What a merchant charges for an item missing from its `prices` when it has
// no `default_price` of its own.
const DEFAULT_PRICE = 5;

/**
 * What a merchant charges for one of `item`: its `prices` entry, else the
 * merchant's `default_price`, else DEFAULT_PRICE. Null for no item, or for an
 * actor that isn't a merchant (no `currency`).
 */
function priceOf(actor, item) {
    if (!item || !currencyOf(actor)) return null;
    const price = actor.getAttribute('prices')?.[item.type];
    if (Number.isFinite(price)) return price;
    const fallback = actor.getAttribute('default_price');
    return Number.isFinite(fallback) ? fallback : DEFAULT_PRICE;
}

/** The listener's banked wealth, as [label, amount] pools, largest first. */
function wealthPools(actor) {
    const pools = Object.entries(actor.getAttribute('treasure_tally') || {})
        .filter(([, n]) => Number.isFinite(n) && n > 0);
    const plain = actor.getAttribute('wealth');
    if (Number.isFinite(plain) && plain > 0) pools.push([null, plain]);
    return pools.sort((a, b) => b[1] - a[1]);
}

/** Total of an actor's banked wealth. */
function wealthOf(actor) {
    return wealthPools(actor).reduce((sum, [, n]) => sum + n, 0);
}

/**
 * Add `n` (negative to spend) to an actor's banked wealth. Spending comes off
 * the largest totals first; earnings go onto the largest (or `wealth` if it has
 * none). Returns an undo function.
 */
function adjustWealth(actor, n) {
    const tallyBefore = actor.getAttribute('treasure_tally');
    const wealthBefore = actor.getAttribute('wealth');
    const tally = { ...(tallyBefore || {}) };
    let plain = Number.isFinite(wealthBefore) ? wealthBefore : 0;
    const pools = wealthPools(actor);
    if (n >= 0) {
        const label = pools[0]?.[0];
        if (label) tally[label] += n; else plain += n;
    } else {
        let owed = -n;
        for (const [label, amount] of pools) {
            const take = Math.min(owed, amount);
            if (label) tally[label] -= take; else plain -= take;
            owed -= take;
            if (owed <= 0) break;
        }
    }
    if (tallyBefore || Object.keys(tally).length) actor.setAttribute('treasure_tally', tally);
    if (wealthBefore !== undefined || plain) actor.setAttribute('wealth', plain);
    return () => {
        if (tallyBefore !== undefined) actor.setAttribute('treasure_tally', tallyBefore);
        if (wealthBefore !== undefined) actor.setAttribute('wealth', wealthBefore);
    };
}

/**
 * What a merchant pays for one of `item`: half its price, rounded down, at least
 * 1. Merchants don't pay for mysteries: an unidentified item fetches 1, so the
 * sell menu never gives away what it is (a haggle offer can; see haggleOffer).
 */
function sellPriceOf(actor, item) {
    const price = priceOf(actor, item);
    if (price === null) return null;
    return item.identified === false ? 1 : Math.max(1, Math.floor(price / 2));
}

// What an item a merchant has no price for is worth to it in a haggle.
const HAGGLE_UNPRICED_VALUE = 2;

/** What a merchant asks for in a haggle: `haggle_for`, else its `wants`. "any" = anything. */
function haggleFor(actor) {
    return actor?.getAttribute?.('haggle_for') || wantsOf(actor);
}

/** What `item` is really worth to a merchant in a haggle, identified or not. */
function haggleValue(speaker, item) {
    return priceOf(speaker, item) ?? HAGGLE_UNPRICED_VALUE;
}

/** The listener's items the speaker could ask for: unequipped, not its currency. */
function haggleCandidates(context) {
    const { speaker, listener } = context;
    const wanted = haggleFor(speaker);
    if (!wanted) return [];
    const currency = currencyOf(speaker);
    const pool = wanted === 'any' ? listener.inventory : heldMatching(listener, wanted);
    return pool.filter(i => !listener.isItemEquipped?.(i) && i.type !== currency);
}

/**
 * The haggle standing on a slot: the speaker knocks some off its price if the
 * listener throws in one of their items. Rolled once per slot, the first time
 * the listener has something to ask for, and kept in the speaker's
 * `haggle_offers` attribute (saved with the game), so reopening the
 * conversation can't re-roll it. A merchant asks for its most valuable match by
 * what the item really is, or a random item if it haggles for "any", and the
 * discount is 3/4 of that true value: a big discount for a murky potion says
 * the potion is worth keeping.
 * @returns {{held: Item, price: number}|null} The item asked for and the reduced
 *   price, or null if there's no offer or the listener no longer has the item
 */
function haggleOffer(context, slot) {
    const { speaker } = context;
    const price = priceOf(speaker, slotItem(speaker, slot));
    if (!price || price < 2) return null;
    const offers = speaker.getAttribute('haggle_offers') || {};
    let offer = offers[slot];
    if (offer === undefined) {
        const candidates = haggleCandidates(context);
        if (!candidates.length) return null; // nothing to ask for yet: roll another time
        offer = null;
        if (ROT.RNG.getUniform() < (speaker.getAttribute('haggle_chance') ?? 0.5)) {
            const pick = haggleFor(speaker) === 'any'
                ? randomElement(candidates)
                : candidates.reduce((a, b) => (haggleValue(speaker, b) > haggleValue(speaker, a) ? b : a));
            offer = { item: pick.type, discount: Math.max(1, Math.round(haggleValue(speaker, pick) * 0.75)) };
        }
        speaker.setAttribute('haggle_offers', { ...offers, [slot]: offer });
    }
    if (!offer) return null;
    const held = haggleCandidates(context).find(i => i.type === offer.item);
    return held ? { held, price: Math.max(1, price - offer.discount) } : null;
}

/** How many of the speaker's currency the listener holds. */
function fundsOf(context) {
    const currency = currencyOf(context.speaker);
    if (currency === WEALTH) return wealthOf(context.listener);
    return currency ? countOf(heldMatching(context.listener, currency)) : 0;
}

/**
 * The listener's items the speaker would buy: unequipped, priced, and not the
 * currency itself. One entry per item id, in inventory order, so ink can offer
 * "sell 1", "sell 2"... without naming items.
 */
function sellables(context) {
    const { speaker, listener } = context;
    const currency = currencyOf(speaker);
    const seen = new Set();
    const list = [];
    for (const item of listener.inventory) {
        if (listener.isItemEquipped?.(item) || item.type === currency || seen.has(item.type)) continue;
        if (priceOf(speaker, item) === null) continue;
        seen.add(item.type);
        list.push(item);
    }
    return list;
}

/** Entry n (1-based) of sellables(), or null. */
function sellableAt(context, n) {
    return sellables(context)[Number(n) - 1] || null;
}

/**
 * The listener pays the speaker `n` of its currency, off their stacks.
 * @returns {Function|null} Undo, or null (nothing moved) if they can't afford it
 */
function payToSpeaker(context, n) {
    const { speaker, listener } = context;
    const currency = currencyOf(speaker);
    if (currency === WEALTH) return wealthOf(listener) >= n ? adjustWealth(listener, -n) : null;
    if (countOf(heldMatching(listener, currency)) < n) return null;
    const undos = [];
    for (let i = 0; i < n; i++) {
        const handed = takeOne(listener, heldMatching(listener, currency)[0]);
        const undoReceive = receiveInto(speaker, handed.item);
        undos.push(() => { undoReceive(); handed.restore(); });
    }
    return () => { for (const undo of undos.reverse()) undo(); };
}

/** The speaker pays the listener `n` of its currency, as one new stack. */
function payToListener(context, n) {
    const { speaker, listener } = context;
    const engine = speaker.engine;
    const currency = currencyOf(speaker);
    if (currency === WEALTH) {
        adjustWealth(listener, n);
        return true;
    }
    const data = currency && engine.currentPrototype?.getItemData(currency);
    if (!data) return false;
    const coins = new Item(-1, -1, currency, data, engine);
    coins.count = n;
    return listener.pickUpItem(coins);
}

/** "12 gold coins", for messages. */
function amountText(engine, currency, n) {
    if (currency === WEALTH) return `${n} in treasure`;
    const name = engine.currentPrototype?.items?.[currency]?.name || String(currency).replace(/_/g, ' ');
    return `${n} ${name}${n === 1 ? '' : 's'}`;
}

/**
 * @param {() => { speaker: Actor, listener: Actor, given?: Item, taken?: Item }} getContext
 *   The conversation's actors. Items moved are recorded on it as `given` /
 *   `taken`, for the [given] and [taken] templates.
 * @returns {Object<string, Function|{fn: Function, lookaheadSafe: boolean}>}
 *   name → function, for InkDialogueController
 */
export function dialogueFunctions(getContext) {
    const ready = () => {
        const context = getContext();
        return context?.speaker && context?.listener ? context : null;
    };
    return {
        /**
         * give(slot): the speaker hands one item from that slot to the listener.
         * A string gives the first item of that id or type instead. Returns false
         * if there's nothing there or the listener can't take it (pack full).
         */
        give(which) {
            const context = ready();
            const held = context && speakerItemFor(context.speaker, which);
            return !!(held && handOver(context, held));
        },

        /**
         * trade(slot): one of what the speaker `wants` from the listener, for one
         * item from the slot. All or nothing: if either half can't happen (empty
         * slot, nothing wanted to give, no room for what comes back), no items
         * move and it returns false.
         */
        trade(slot) {
            const context = ready();
            if (!context) return false;
            const offered = slotItem(context.speaker, slot);
            const wanted = heldMatching(context.listener, wantsOf(context.speaker))[0];
            if (!offered || !wanted) return false;
            const undoPayment = receiveFrom(context, wanted);
            if (!handOver(context, offered)) {
                undoPayment();
                return false;
            }
            announceReceived(context);
            return true;
        },

        /**
         * take(): the listener hands one of what the speaker `wants` to the
         * speaker (a gift or a quest item). take("id") takes that item id or type
         * instead. Returns false if the listener has none to spare.
         */
        take(itemType) {
            const context = ready();
            if (!context) return false;
            const held = heldMatching(context.listener, itemType || wantsOf(context.speaker))[0];
            if (!held) return false;
            receiveFrom(context, held);
            announceReceived(context);
            return true;
        },

        /** speaker_slot(slot): how many items are left in that slot (0 = empty). */
        speaker_slot: {
            lookaheadSafe: true,
            fn(slot) {
                const context = ready();
                const item = context && slotItem(context.speaker, slot);
                return item ? (item.count || 1) : 0;
            },
        },

        /** has_wanted(): how many of what the speaker `wants` the listener has. */
        has_wanted: {
            lookaheadSafe: true,
            fn() {
                const context = ready();
                return context ? countOf(heldMatching(context.listener, wantsOf(context.speaker))) : 0;
            },
        },

        /** can_trade(slot): the slot has an item and the listener has something wanted. */
        can_trade: {
            lookaheadSafe: true,
            fn(slot) {
                const context = ready();
                return !!(context && slotItem(context.speaker, slot)
                    && heldMatching(context.listener, wantsOf(context.speaker)).length);
            },
        },

        // ---- Merchants: `currency` + `prices` on the speaker ----

        /** price(slot): what the speaker charges for its slot's item (0 = empty or not for sale). */
        price: {
            lookaheadSafe: true,
            fn(slot) {
                const context = ready();
                return (context && priceOf(context.speaker, slotItem(context.speaker, slot))) || 0;
            },
        },

        /** funds(): how much of the speaker's currency the listener has. */
        funds: {
            lookaheadSafe: true,
            fn() {
                const context = ready();
                return context ? fundsOf(context) : 0;
            },
        },

        /** can_buy(slot): the slot has an item for sale and the listener can afford it. */
        can_buy: {
            lookaheadSafe: true,
            fn(slot) {
                const context = ready();
                const price = context && priceOf(context.speaker, slotItem(context.speaker, slot));
                return !!(price && fundsOf(context) >= price);
            },
        },

        /**
         * buy(slot): the listener pays the slot's price and gets its item. All or
         * nothing: if they can't afford it or have no room, nothing moves and it
         * returns false.
         */
        buy(slot) {
            const context = ready();
            if (!context) return false;
            const { speaker, listener } = context;
            const offered = slotItem(speaker, slot);
            const price = priceOf(speaker, offered);
            if (!price) return false;
            const undoPayment = payToSpeaker(context, price);
            if (!undoPayment) return false;
            if (!handOver(context, offered)) {
                undoPayment();
                return false;
            }
            if (listener.isPlayerControlled()) {
                const engine = speaker.engine;
                engine.inputManager?.showMessage(`You pay ${amountText(engine, currencyOf(speaker), price)}.`);
                engine.interfaceManager?.updateSidebar?.();
            }
            return true;
        },

        /**
         * haggle_offer(slot): the speaker will take less for the slot's item if
         * the listener throws in one of theirs (see haggleOffer). Rolls the offer
         * the first time it's asked, then keeps it.
         */
        haggle_offer: {
            lookaheadSafe: true,
            fn(slot) {
                const context = ready();
                return !!(context && haggleOffer(context, slot));
            },
        },

        /** offer_price(slot): the reduced price of the haggle on that slot (0 = none). */
        offer_price: {
            lookaheadSafe: true,
            fn(slot) {
                const context = ready();
                return (context && haggleOffer(context, slot)?.price) || 0;
            },
        },

        /**
         * buy_with_offer(slot): take the haggle. The listener pays the reduced
         * price plus the item asked for and gets the slot's item. All or nothing,
         * like buy().
         */
        buy_with_offer(slot) {
            const context = ready();
            if (!context) return false;
            const { speaker, listener } = context;
            const offer = haggleOffer(context, slot);
            const offered = slotItem(speaker, slot);
            if (!offer || !offered) return false;
            const undoPayment = payToSpeaker(context, offer.price);
            if (!undoPayment) return false;
            const undoItem = receiveFrom(context, offer.held);
            if (!handOver(context, offered)) {
                undoItem();
                undoPayment();
                return false;
            }
            announceReceived(context);
            if (listener.isPlayerControlled()) {
                const engine = speaker.engine;
                engine.inputManager?.showMessage(`You pay ${amountText(engine, currencyOf(speaker), offer.price)}.`);
            }
            return true;
        },

        /** sellable_count(): how many different items the listener could sell the speaker. */
        sellable_count: {
            lookaheadSafe: true,
            fn() {
                const context = ready();
                return context ? sellables(context).length : 0;
            },
        },

        /** sell_price(n): what the speaker pays for sellable item n. */
        sell_price: {
            lookaheadSafe: true,
            fn(n) {
                const context = ready();
                return (context && sellPriceOf(context.speaker, sellableAt(context, n))) || 0;
            },
        },

        /**
         * sell(n): the listener hands over one of sellable item n and is paid its
         * sell price. The merchant's purse is bottomless. Returns false if there's
         * no such item or the listener has no room for the payment.
         */
        sell(n) {
            const context = ready();
            if (!context) return false;
            const item = sellableAt(context, n);
            const payment = sellPriceOf(context.speaker, item);
            if (!payment) return false;
            const undoReceive = receiveFrom(context, item);
            if (!payToListener(context, payment)) {
                undoReceive();
                return false;
            }
            announceReceived(context);
            return true;
        },
    };
}

// [speaker_slot:2]
const SLOT_TOKEN_RE = /\[speaker_slot:(\d+)\]/g;
// [price:2], [sellable:1], [sell_price:1], [offer_item:2], [offer_price:2]
const MERCHANT_TOKEN_RE = /\[(price|sellable|sell_price|offer_item|offer_price):(\d+)\]/g;

/**
 * Template resolution for dialogue text and choice labels: the engine's
 * [token] templates (resolveTemplate, with the speaker as subject, so [a-an]
 * and the speaker's own attributes work), plus:
 *
 *   [speaker_slot:2]   the item in the speaker's slot 2
 *   [wanted]           what the speaker wants: the listener's matching item if
 *                      they have one, else the item or type name
 *   [given] / [taken]  the last item moved to / from the listener this conversation
 *   [speaker_name] / [player_name]
 *   [price:2]          what a merchant charges for slot 2's item
 *   [sellable:1]       the listener's first item the merchant would buy
 *   [sell_price:1]     what the merchant pays for it
 *   [currency]         the name of what the merchant is paid in
 *   [funds]            how much of it the listener has
 *   [offer_item:2]     the listener's item a haggle on slot 2 asks for
 *   [offer_price:2]    the reduced price that haggle offers
 *
 * Item names are as the player knows them, so an unidentified potion reads as
 * its color. An empty slot falls back to the name of what default_items put
 * there. Text is resolved when it's shown, after that step's give/trade calls
 * have run, which is why [given] exists: by then the item has left the slot.
 * In an ink choice the brackets must be escaped: + [Ask for \[speaker_slot:1\]]
 *
 * @param {() => object} getContext - As for dialogueFunctions
 * @returns {(text: string) => string}
 */
export function dialogueTemplate(getContext) {
    return (text) => {
        if (typeof text !== 'string' || !text.includes('[')) return text;
        const { speaker, listener, given, taken } = getContext() || {};
        if (!speaker) return text;
        const library = speaker.engine.currentPrototype?.items || {};
        const libraryName = (id) => library[id]?.name || String(id).replace(/_/g, ' ');

        const providers = {
            speaker_name: () => speaker.getDisplayName?.() ?? speaker.name,
            player_name: () => listener ? (listener.getDisplayName?.() ?? listener.name) : null,
            given: () => given ? itemName(given) : null,
            taken: () => taken ? itemName(taken) : null,
            wanted: () => {
                const wants = wantsOf(speaker);
                if (!wants) return null;
                const held = listener && heldMatching(listener, wants)[0];
                return held ? itemName(held) : libraryName(wants);
            },
            currency: () => {
                const currency = currencyOf(speaker);
                if (currency === WEALTH) return 'treasure';
                return currency ? libraryName(currency) : null;
            },
            funds: () => listener ? String(fundsOf({ speaker, listener })) : null,
        };
        for (const [token, kind, n] of text.matchAll(MERCHANT_TOKEN_RE)) {
            providers[token.slice(1, -1)] = () => {
                if (kind === 'price') {
                    const price = priceOf(speaker, slotItem(speaker, n));
                    return price === null ? null : String(price);
                }
                if (kind === 'offer_item' || kind === 'offer_price') {
                    const offer = listener && haggleOffer({ speaker, listener }, n);
                    if (!offer) return null;
                    return kind === 'offer_item' ? itemName(offer.held) : String(offer.price);
                }
                const item = listener && sellableAt({ speaker, listener }, n);
                if (!item) return null;
                return kind === 'sellable' ? itemName(item) : String(sellPriceOf(speaker, item));
            };
        }
        for (const [token, slot] of text.matchAll(SLOT_TOKEN_RE)) {
            providers[token.slice(1, -1)] = () => {
                const item = slotItem(speaker, slot);
                if (item) return itemName(item);
                const original = speaker.defaultItems?.[Number(slot) - 1];
                return original ? libraryName(original) : null;
            };
        }
        return resolveTemplate(text, speaker, { providers });
    };
}
