# Machines

A machine is a room the map generator seals off, with one way in and something worth having inside. The locked treasure room is the simplest one.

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

Everything but `room` is optional.

- **`room`** is the size of room to look for, in floor tiles, and the actor its walls turn into. Without `wall` they stay as they are, so the player may be able to dig in.
- **`entrance`** is what's in the doorway. `key` is a colored lock, with its key somewhere else on the floor. `lever` is a gate, with its lever somewhere else; add `"hidden": true` to disguise the lever as a wall. With no entrance the doorway is open.
- **`prizes`** are what's inside. `holds` lists item ids or [types](TYPES.md), and one is picked for each prize. `count` repeats a prize. `"held_by": "chest"` puts it in a chest instead of on the floor.
- **`guardians`** are creatures inside the room.

## What the generator promises

A machine only takes a room that can be shut without cutting off anywhere else on the floor. Every other way in is walled up, including secret doors and pushable walls. Keys and levers go where the player can walk to them without opening a machine, finding a secret or crossing lava. Stairways are never placed inside a machine, and random teleports never land in one. Teleporting out of one works.

A spawn entry can put something in these rooms with `"region": "treasure_room"`.

`tools/machine-check.mjs` checks these promises on generated maps, and `tools/machine-play.mjs` loads real floors and opens each machine.
