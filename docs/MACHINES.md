# Machines

A machine is a room the map generator seals off, with one way in and something worth having inside. The locked treasure room is the simplest one. Others have to be burned open, hold a choice of prizes, or do something unpleasant when the prize is taken.

Machines are data, like biomes. The default library is `data/machines.json`. A prototype can add its own `machines.json`, which adds new machines or replaces default ones with the same name. A replaced machine is replaced completely.

## Choosing machines for a level

A prototype, a biome or a single floor picks its machines with a `machines` block:

```json
"machines": {
  "chance": 40,
  "count": [1, 2],
  "from": [
    { "id": "locked_vault", "weight": 3 },
    { "id": "lever_vault", "min": 4, "max": 9 }
  ]
}
```

`chance` is the percent chance that a floor gets any (default 100). `count` is how many, as a number or a range (default 1). `from` lists the machines to pick from; `weight` makes one likelier, and `min` and `max` limit it to a range of floors.

A floor's block replaces its biome's, and a biome's replaces the prototype's. `"machines": false` turns them off.

Machines need a map with rooms, so they work with the `dungeon`, `digger` and `palladian` generators. A floor with no suitable room goes without. The old `mechanics.treasure_room` percentage still works and gives a `locked_vault`.

## Describing a machine

```json
"locked_vault": {
  "description": "A chest in a sealed room, behind a colored lock.",
  "room": { "size": [4, 150], "wall": "metal_wall" },
  "entrance": { "kind": "key" },
  "prizes": [{ "holds": ["weapon", "staff"], "held_by": "chest" }],
  "guardians": [{ "actor": "skeleton", "count": [1, 2] }]
}
```

Everything but `room` is optional. A machine with an entrance is a vault. One without is an open room with a catch.

- **`room`** is the size of room to look for, in floor tiles, and the actor its walls turn into. Without `wall` they stay as they are, so the player may be able to dig in.
- **`entrance`** is what's in the doorway (see below). With no entrance the doorway is open.
- **`prizes`** are what's inside. `holds` lists item ids or [types](TYPES.md), and one is picked for each prize. `count` repeats a prize. `good` rolls again until the item isn't cursed and has an enchantment if it can.
- **`take_one`** lets the player keep only one of the prizes. Taking one shuts the cases over the rest, and putting it back opens them again. The items are identified, so the choice is a fair one.
- **`obstacle`** is what lies between the door and the prize.
- **`on_take`** is what happens when the prize is taken, and **`on_step`** when a plate in the room is stepped on.
- **`guardians`** are creatures inside the room. `"near": "prize"` puts them beside it.
- **`dressing`** is scenery: an `actor` or a floor `entity`, by `count` or by the percentage of the floor to `cover`.

Wherever a machine names a creature, it can be one id or a list of rows with `weight`, `min` and `max`, as in `from`, so the same room holds goblins early on and wraiths later.

### Entrances

| `kind` | How the player gets in |
| --- | --- |
| `key` | A colored lock. Its key is elsewhere on the floor. |
| `lever` | A gate, and a lever elsewhere. `"hidden": true` disguises the lever as a wall. |
| `plate` | A gate that opens when the stone beside a plate is pushed onto it. |
| `throw_plate` | A gate whose plate has a pit all round it, so something has to be thrown on it. |
| `kill` | A gate that opens when a creature elsewhere on the floor (`actor`) is dead. |
| `burn` | Timber, and something that burns it elsewhere. |
| `shatter` | A statue, and a scroll that breaks it elsewhere. |
| `ambush` | A statue that turns into a creature (`actor`) as the player gets near. |
| `secret` | A hidden door. |
| `push` | A piece of wall that can be pushed in. |

### Keys held by other machines

`"key_held_by"` on a `key` entrance lists machines that can hold the key. One of them is built on the same floor, and the key is its prize. That machine can need a key of its own, up to three rooms deep. If there's no room for one, the key is left out on the floor.

A machine that can hold a key has a prize with `"holds": "held_key"`. It can also be used by itself, and then it holds something from the prize's `otherwise` list, or a staff, ring, weapon or armor. In a `take_one` room the key is one of the choices.

### What holds a prize

`held_by` is `floor`, `pedestal`, `chest`, `creature` or `cage`. Rooms with `take_one` or `on_take` use a pedestal unless told otherwise. A `creature` carries the prize until it dies, and is named by the prize's `creature`. A `cage` is a shut case, opened by its `release`: `lever`, `throw_plate`, or `kill` for everything guarding it.

### Obstacles

- `moat` surrounds the prize with an `actor` such as `lava`, or with `"pit"`. `"bridged": true` leaves a narrow way across.
- `pits` hides weak floor over a drop, on the percentage of the floor to `cover`. There is always a sound path.
- `barricade` rings the prize with timber.
- `traps` hides `count` plates, each with a `vent` close by.
- `pools` adds water or another liquid, with an optional `creature` in each.

`provides` leaves one of the listed items elsewhere on the floor. Use it whenever the obstacle can't be passed without one.

### What taking the prize does

| `do` | Effect |
| --- | --- |
| `release` | Brings out creatures (`actor`, `count`), from a `statue`, `coffin` or `wall`, or out of nowhere. |
| `vent` | Opens a hidden vent (`actor`). `near` is `door` or `prize`. |
| `collapse` | The floor falls away, starting furthest from the door. |
| `flood` | Water, or another `actor`, fills the room. |
| `seal` | A gate shuts in the doorway. There is always a hidden lever inside. |
| `bridge` | A bridge appears over a pit, or a moat of liquid drains away. |

`delay` waits that many turns first. `message` replaces the usual warning.

## What the generator promises

A machine only takes a room that can be shut without cutting off anywhere else on the floor. Every other way in is walled up, including secret doors and pushable walls. Keys, levers and provided items go where the player can walk to them without opening a machine, finding a secret or crossing lava. Nothing solid is put where it would block the way to a prize. Stairways are never placed inside a machine, and random teleports never land in one. Teleporting out of one works.

A room that's too small or cramped for its machine is passed over. Machines that dig through the floor are left out on the bottom floor.

## Trying them out

The `machine_showcase` prototype has one machine on each floor, in the same order as `data/machines.json`. `goToFloor(n)` in the browser console jumps to one.

A spawn entry can put something in these rooms with `"region": "treasure_room"`.

`tools/machine-check.mjs` checks these promises on generated maps, and `tools/machine-play.mjs` opens vaults on real floors. `tools/machine-solve.mjs` plays every machine in the showcase from start to finish; `--only=crypt` plays just one.
