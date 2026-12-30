# Machines

Most machines are rooms the map generator seals off, with one way in and something worth having inside. The locked treasure room is the simplest one. Others have to be burned open, hold a choice of prizes, or do something unpleasant when the prize is taken. A machine can also be an area of open floor, such as a swamp or a camp.

Machines are data, like biomes. The default library is `data/machines.json`. A prototype can add its own `machines.json`, which adds new machines or replaces default ones with the same name. A replaced machine is replaced completely. The machine editor (`editors/machine-editor.html`) makes and changes them.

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

`at_least_every` limits bad luck. With `"at_least_every": 4`, a floor gets one of the block's rooms with a prize if the last three floors had none, whatever `chance` says. If none of them fits, the next floor tries again. The count is for the whole run, so any room with a prize starts it over.

`machines` can also be a list of blocks. Each is rolled separately, so scenery and treasure can have their own odds:

```json
"machines": [
  { "chance": 40, "at_least_every": 4, "from": ["locked_vault", "lava_moat"] },
  { "chance": 30, "from": ["swamp", "pond"] }
]
```

A floor's `machines` replaces its biome's, and a biome's replaces the prototype's. `"machines": false` turns them off. The prototype and biome editors have a Machines section for all of this.

Room machines need a map with rooms, so they work with the `dungeon`, `digger` and `palladian` generators. A floor with no suitable room goes without. The old `mechanics.treasure_room` percentage still works and gives a `locked_vault`.

## Describing a machine

```json
"locked_vault": {
  "description": "A chest in a sealed room, behind a colored lock.",
  "room": { "size": [4, 150], "wall": "metal_wall" },
  "entrance": { "kind": "key", "key_held_by": "any", "carried_by": "goblin" },
  "prizes": [{ "holds": ["weapon", "staff"], "held_by": "chest" }],
  "guardians": [{ "actor": "skeleton", "count": [1, 2] }]
}
```

Everything here but `room` is optional. A machine with an entrance is a vault. One without is an open room with a catch.

- **`min`** and **`max`** are the first and last floors it suits. A row in `from` or `key_held_by` with its own `min` or `max` goes by those instead.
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
| `lever` | A gate, and a lever elsewhere. `"hidden": true` disguises the lever as part of a wall within a few steps of the gate. |
| `plate` | A gate that opens when a stone is pushed onto its plate, a few tiles away and round a corner if there's space. It shuts again if the stone comes off. |
| `throw_plate` | A gate whose plate has a pit all round it, so something has to be thrown on it. |
| `kill` | A gate that opens when a creature elsewhere on the floor (`actor`) is dead. |
| `burn` | Timber, and something that burns it elsewhere. |
| `shatter` | A statue, and a scroll that breaks it elsewhere. |
| `ambush` | A statue that turns into a creature (`actor`) as the player gets near. |
| `secret` | A hidden door. |
| `push` | A piece of wall that can be pushed in. |

### Keys held by other machines

`"key_held_by"` on a `key` entrance says which machines can hold the key: `"any"` for every one that can, or a list. In a list, `"any"` beside other rows leaves everything possible and changes the odds of the ones named, so `["any", { "id": "thief", "weight": 3 }]` makes a thief likelier, and a weight of 0 rules it out. One of them is built on the same floor, and the key is its prize. That machine can need a key of its own, up to three rooms deep. If there's no room for one, or the entrance names none, a creature from `"carried_by"` has the key somewhere on the floor. Without that the key is left lying out.

A machine that can hold a key has a prize with `"holds": "held_key"`. It can also be used by itself, and then it holds something from the prize's `otherwise` list, or a staff, ring, weapon or armor. In a `take_one` room the key is one of the choices.

### What holds a prize

`held_by` is `floor`, `pedestal`, `chest`, `creature`, `thief` or `cage`. Rooms with `take_one` or `on_take` use a pedestal unless told otherwise. A `creature` carries the prize until it dies, and is named by the prize's `creature`. With `thief`, the prize is on a pedestal and the `creature` waits beside it until it sees the player, then takes it and runs. That needs a creature with the `pickpocket` personality. A `cage` is a shut case, opened by its `release`: `lever`, `throw_plate`, or `kill` for everything guarding it.

### Obstacles

- `moat` surrounds the prize with an `actor` such as `lava`, or with `"pit"`. `"bridged": true` leaves the shortest way across, as a rope bridge or a causeway. `"bridged": "winding"` fills the moat in at random and leaves whatever ground is still needed to reach the prize, which makes a crooked path. `"raised_by": "lever"` keeps either path out of sight until a lever near the door outside is pulled, and `"hidden_lever"` disguises that lever as part of the wall just inside the door.
- `pits` hides weak floor over a drop, on the percentage of the floor to `cover`. There is always a sound path.
- `barricade` rings the prize with timber.
- `traps` hides `count` plates, each with a `vent` close by. `"hidden": false` leaves the plates in plain sight, for something to be thrown on, and `"near": "prize"` puts the vents close enough to burn a barricade.
- `pools` adds water or another liquid, with an optional `creature` in each.

`provides` leaves one of the listed items elsewhere on the floor. Use it whenever the obstacle can't be passed without one.

### What taking the prize does

| `do` | Effect |
| --- | --- |
| `release` | Brings out creatures (`actor`, `count`), from a `statue`, `grave` or `wall`, or out of nowhere. Statues and graves open one at a time. |
| `vent` | Opens a hidden vent (`actor`). `near` is `door` or `prize`. |
| `collapse` | The floor falls away, starting furthest from the door. |
| `flood` | Water, or another `actor`, fills the room. |
| `seal` | A gate shuts in the doorway. There is always a hidden lever inside. |
| `bridge` | A bridge appears over a pit, or a moat of liquid drains away. |

`delay` waits that many turns first. `message` replaces the usual warning.

## Areas

A machine with an `area` in place of a `room` has no walls or door. It takes a random piece of open floor and grows patches on it:

```json
"swamp": {
  "area": { "size": [45, 90] },
  "patches": [
    { "entity": "moss", "start": 100, "drop": 9 },
    { "actor": "water", "start": 90, "drop": 13, "near": "moss", "count": [1, 2] }
  ],
  "guardians": [{ "actor": "eel", "near": "water" }]
}
```

- **`size`** is how many floor tiles the area takes in, fewest and most.
- **`patches`** are grown in order, each an `actor` or a floor `entity`. A patch starts on one tile and spreads to its neighbors with a `start` percent chance, which falls by `drop` at every step. A small `drop` spreads wide and a large one makes a clump. With no `start` it's a single tile.
- **`near`** starts a patch inside an earlier one, named by its actor or entity, or beside it if it's solid. The first patch starts in the middle of the area, and others with no `near` start anywhere in it.
- `count` repeats a patch, and `attributes` are set on its actors. Where patches overlap, the later one is on top.

An area can have `guardians`, `dressing` and `prizes` too. Its prizes lie on the floor, and its guardians can be `near` a patch. A guardian needn't be a creature: `sunlit_pool` puts an `oculus`, a shaft of daylight, over its water. Limit a machine like that to the first floors with `max` where it's chosen. Doors, obstacles, and effects when something is taken need a room.

## What the generator promises

A machine only takes a room that can be shut without cutting off anywhere else on the floor. Every other way in is walled up, including secret doors and pushable walls. Keys, levers and provided items go where the player can walk to them without opening a machine, finding a secret or crossing lava. Nothing solid is put where it would block the way to a prize. Stairways are never placed inside a machine, and random teleports never land in one. Teleporting out of one works.

Areas are built after the rooms and stay clear of them, and of doors, stairs and hidden ways through. Nothing solid or dangerous in one cuts off another part of the floor. Water turns deep where water surrounds it, so a pond leaves a dry tile wherever deep water would shut something in.

A room that's too small or cramped for its machine is passed over. Machines that dig through the floor are left out on the bottom floor.

## Trying them out

The `machine_showcase` prototype has one machine on each floor, in the same order as `data/machines.json`. `goToFloor(n)` in the browser console jumps to one.

A spawn entry can put something in these rooms with `"region": "treasure_room"`.

`tools/machine-check.mjs` checks these promises on generated maps, and `tools/machine-play.mjs` opens vaults on real floors. `tools/machine-solve.mjs` plays every machine in the showcase from start to finish; `--only=crypt` plays just one. `tools/machine-areas.mjs` checks areas and `at_least_every` in every biome, and `--show=swamp` prints one as text. `tools/machine-form-check.mjs` checks the machine editor's form.
