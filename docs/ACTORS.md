# Actors

## About Actors

In Dungeon Mode Kit, Actors are the living and environmental objects in the world — enemies, the player, doors, fire, water, walls, and more. Actors have attributes. A designer working with DMK can give an actor any kind of attribute they want, but there are also a lot created already that have existing functionality that can be reused. Additionally there are actor 'types' that works as templates and can be added via the `type` attribute. A type can be loaded this way and its attributes can be overridden (in case, say you want a default Goblin but want to call it a gooblin and make it fireproof).

## An Example Actor From actors.json

```json
"actor_id": {
  "type": "beast",
  "name": "Display Name",
  "tileIndexBase": "TILE_NAME",
  "tileIndexTop": "TILE_NAME",
  "tint": "#RRGGBB",
  "personality": "personality_name",
  "collision_effect": { "health": -5 },
  "collision_sound": "hit",
  "stats": {
    "health": 30
  },
  "attributes": {
    "hostile": true,
    "sentient": true
  }
}
```

### Defaults

Some attributes are added to all actors by default—`solid` and `visible`. You can override those by simply adding `solid: false` or `visible: false` to the attributes block. All attributes are optional, including `type`. You can see the existing actor and item types in `/data/types.json`.

### Actor Tiles

Actors have two normal tile slots, implying height. For a one tile actor just use a blank tile in one of the slots. A side tile attribute can be used with an offset value to make a tail or other appendage. Any of these tiles can be flipped vertically or horizontally with an attribute.

Other tile attributes exist for things like open and closed states. Check the existing examples in `data/actors.json` for many, many variations.

There are also a few tiles that are animated even when no turns are being taken in order to represent things like liquid, fire and smoke. Check `actors.json` for examples.

Actors can have a default 'facing' direction that will flip depending on which way they are moving. Set `defaultFacing` to `"left"` or `"right"` to turn it on.

## Core Attributes

While attributes can be arbitrarily invented by designers, here are a few already used by the game system:

| Attribute | Type | Description |
| ----------- | ------ | ------------- |
| `description` | string | What this actor is, for info panels — read by `Actor.getDescription()`. A template, resolved and memoized. Says nothing about whether the player has seen or identified the actor; that gating is the caller's job. May be authored at root level or in `attributes` (the constructor bridges root-level ones in). |
| `solid` | boolean | Blocks movement. Default `true`. |
| `visible` | boolean | Rendered on the map. Default `true`. |
| `flammable` | boolean | Can be set on fire. Default `false`. |
| `hostile` | boolean | AI will attack the player. Default `false`. |
| `sentient` | boolean | This actor has a mind: mind-states (sleep, confusion, stun) can be applied to it, telepathy reveals it, and it watches its footing while wandering (won't walk off a cliff unless confused). Usually supplied by a [type](TYPES.md). Default `false`. |
| `hunts` | string or array | What the `hunt` behavior goes after: actors to kill and items to collect. Each entry is an id (`"rat"`, `"meat"`) or a type that covers every member (`"prey"` for deer and chickens, `"food"`), and a list mixes them freely: `["prey", "meat"]`. Independent of faction/hostility, so a hunter can chase quarry it isn't otherwise hostile to while still attacking its normal enemies. Requires the `hunt` behavior in the actor's personality. Editable in the actor editor's AI section. |
| `seeks` | string or array | Items the `seek_item` behavior picks up, by id or type like `hunts`. Overrides the personality's `item_type`; absent, the personality's applies (and absent there too, any item). Editable in the actor editor. |
| `search_radius` | number | How far `seek_item` looks for items. Overrides the personality's `search_radius` (default 10). The item must also be in sight. |
| `tactician` | boolean | This actor reads fights numerically: info panels it opens include hit chances and hits-to-kill. Default `false`. |
| `dark_vision` | boolean | Sees without light. Shows a player unlit places dimly. See [Senses](#senses) |
| `opaque` | boolean | Whether this actor blocks line of sight. Independent of `solid`: unset, a solid actor blocks sight and a non-solid one doesn't, so set `opaque: false` for see-through solids (columns, statues, creatures — most types supply it) and `opaque: true` for walkable cover that still hides what's behind it (tall mushrooms). |
| `inventory` | number | Max items this actor can carry |
| `remains` | string | Item (from `items.json`, e.g. `skull`) or entity (from `entities.json`, e.g. `rubble`) spawned at this actor's position on death |
| `expire_message` | string | Shown in the sidebar when the actor's `lifetime` runs out, if the player can see it: `"The insects disperse."`. Works for anything that times out through the `expire`, `cloud_lifetime` or `fire_burn_out` behaviors. Like `death_description` it can sit at root level beside `lifetime`. Several in one turn collapse into one line |
| `no_dominate` | boolean | The wand of domination (`dominate_target`) can't make this creature an ally. Use for bosses |
| `mass_noun` | boolean | Suppress "the" article — use for clouds, water, etc. |
| `proper_named` | boolean | Suppress "the" article — use for named characters |
| `pack` | boolean | Spawn clustered together (within Manhattan distance 2) instead of scattered |

## Senses

What an actor can see is up to the actor. `vision_range` is how far it sees, `dark_vision` lets it see without light, and `omniscient` means it knows the whole floor and where everyone on it is, which suits a hunter that should always find its way. `glow` is a light of the player's own, in tiles, for dark levels; nobody else sees by it. An automated hero sees and remembers the floor for itself, so it doesn't know what the player knows.

## Whose Side

A hostile creature normally goes after the player and leaves everyone else alone. `hunted` changes who that is: `true` marks an actor as someone hostile creatures go after, and `false` on the player means they ignore it until it attacks them. Actors that share a `faction` leave each other alone and fight everyone else. A faction set on the actor overrides its personality's, and scenery with health can have one too, so that faction won't break it.

In `prototypes/mudroom` the player is a dungeon resident with `hunted: false`. The heroes passing through share a faction and are `hunted`, so they fight the monsters and the resident but not each other.

## Personality

```json
"personality": "stationed_melee"
```

An actor's `personality` also decides who controls it. `"player"` means the person playing does, any other name hands it to the AI, and an actor with none never takes a turn. `player` is a reserved name, not an entry in the personalities file. The actor whose id is `player` is the hero of the game whoever controls it: the camera follows it, and stairs and wins count for it.

Personalities are defined in `data/personalities.json`. Each turn, the personality runs through its behavior list in order until one returns `true` (succeeds), then stops. Behaviors that return `false` are skipped and the next is tried. This priority ordering is the core of actor AI design — put the most important action first.

Pack animals take their courage from numbers. `flee_when_outnumbered` makes an actor run from any creature within `flee_radius` while fewer than `pack_size` of its own kind (itself included) are in sight within `pack_radius`, and a cornered one falls through to the next behavior and fights. `swarm_attack` makes a pack that is big enough close in on an enemy that any member can see, so the whole group arrives together. `regroup` walks toward the nearest member of its kind, so stragglers find each other. Give the actor `pack: true` so they spawn together.

A confused actor stumbles in random directions. With `waits_when_confused` on its personality it stands still until the confusion passes, and only stumbles while it's being attacked. The `hero` personality sets it.

The `hero` personality plays the game by itself. Give it to the `player` actor and monsters, stairs, falls and wins still treat that actor as the player. Give it to any other actor and it's a rival hero passing through (see [Spawn Mobs](#spawn-mobs)). It plays by a player's rules: it only knows what it has seen, and equipping and searching take as many turns as they would for a player. Its behaviors run from most to least urgent: light a torch, get out of danger and recover, use magic, fight, eat, wear what it finds, read scrolls, search for traps, leave with the goal item, then explore the floor and take the stairs. `low_health` and `engage_health` (fractions of maximum health) set when it backs off and when it starts a fight, `low_supply` sets how far a stat like nutrition can run down before it eats (or uses whatever else restores that stat), and `search_every` sets how many turns pass between searches. It judges a fight by whether that kind of creature has beaten it back before, or by the numbers if it's a `tactician`. It tries unidentified wands and staffs on enemies and reads unidentified scrolls when it's safe. It swaps armor for better armor, going by the numbers a player is shown. Once it knows a magic item, it uses it only where it would help, and saves wands and battle scrolls for fights it expects to lose. These choices come from the spell's effect, so they work for custom items too. It doesn't take stairs to another prototype.

A personality can also give actors words. `taunts` holds lines a hostile actor says before its first attack on the player and just before it dies. `dialogue` holds a conversation tree: when the player bumps a non-hostile actor that has one, a conversation opens instead of an attack, and talking takes no turn. If the player hurts that actor by any means, it stops talking and is treated as an enemy (it fights back and uses its taunts). An individual actor in `actors.json` can set its own `dialogue` or `taunts`, which take the place of the personality's. `dialogue` is either a small node tree written inline (see [DIALOGUE_ROADMAP.md](DIALOGUE_ROADMAP.md) for the format) or the path, relative to the prototype folder, of an [ink](https://www.inklestudios.com/ink/) story compiled to JSON, such as `"dialogue": "dialogue/kobold_hermit.json"`. Write the `.ink` file beside it and compile it by exporting JSON from Inky or running `npm run ink`. Each actor remembers its ink variables and visit counts between conversations, so a second visit can play out differently, but every conversation starts from the top of the story. An ink story can also act on the game through engine functions it declares with `EXTERNAL`. Dialogue talks about items through slots instead of naming them, so changing an actor's data changes what it offers without editing the story. A talker's slots are its `default_items`, in order, and they're fixed: after slot 1 is given away it stays empty, and slot 2 is still slot 2. The actor's `wants` attribute (an item id or a type such as `"food"`) is what it trades for. `give(1)` hands the player the item in slot 1. `trade(2)` takes one wanted item from the player and gives slot 2, and moves nothing if either half fails (for example if the player has no room). `take()` takes a wanted item as a gift. `speaker_slot(1)`, `has_wanted()` and `can_trade(2)` are checks for choice conditions. Equipped items are never counted or traded.

Dialogue text and choices can use [templates](DESCRIPTIONS.md#template-system), with the speaker as the subject. `[speaker_slot:2]` names the item in slot 2, `[wanted]` names what the actor wants, `[given]` and `[taken]` name the last items traded in this conversation, and `[speaker_name]` / `[player_name]` name the two sides. Item names are as the player knows them, so an unidentified potion shows its color. Ink treats brackets in choice text specially, so escape them there: `+ [Can you spare \[a-an\] \[speaker_slot:1\]?]`. See `prototypes/dungeon/dialogue/kobold_hermit.ink` for a short example.

A talker can also be a merchant. Its `currency` attribute is the item id it's paid in (any stackable item, such as a prototype's own gold coin), or `wealth` to take the player's banked treasure of any kind. `prices` maps item ids to how many of the currency it charges; an item it doesn't list costs its `default_price` (5 if unset). `buy(1)` charges the player the price of slot 1's item and hands it over, and moves nothing if they can't afford it or have no room. The merchant also buys back any unequipped item at half its price, but pays only 1 for anything unidentified. Those items are numbered rather than named, so `sell(1)` sells the player's first one, and `sellable_count()` says how many there are. `price(1)`, `can_buy(1)`, `sell_price(1)` and `funds()` are checks for choice conditions, and the templates `[price:1]`, `[sellable:1]`, `[sell_price:1]`, `[currency]` and `[funds]` show the same values in text. See the merchant in the `mine` prototype for a working shop.

A merchant can also haggle. Each item in its stock may come with an offer to take less if the player throws in one of their own items. The offer is rolled once, the first time the player looks at that item while carrying something the merchant would ask for, and then it's kept (saved with the game), so reopening the conversation doesn't re-roll it. `haggle_chance` is how likely an offer is (0.5 if unset). `haggle_for` is what the merchant asks for: an item id or type (it falls back to `wants`), or `"any"`. A merchant with a specific type asks for the most valuable match the player has. With `"any"` it asks for a random item. The discount is three quarters of what the item is really worth to the merchant, even if the player hasn't identified it, so a big discount for a murky potion is a hint to keep it. `haggle_offer(1)`, `offer_price(1)` and `buy_with_offer(1)` work like their buying counterparts, and `[offer_item:1]` and `[offer_price:1]` name the item asked for and the reduced price.

A personality's `provoked_variable` names a prototype or level variable that works the same as hurting the actor. Once the player provokes the actor, the variable is set true, and while the variable is true the actor stops talking, fights the player and uses its taunts. Anything that sets the variable has the same effect, such as an actor with `player_kill_sets` or a dialogue choice, and every actor that shares the variable reacts at the same time. The kobold hermit uses `desecrated`, which floor 1's graves set when the player digs one up.

## Collision Effects

The `collision_effect` object defines what happens when an actor is walked into or attacked. Set it as a top-level field (not inside `attributes`).

```json
"collision_effect": { "health": -5 }
```

## Combat Attributes

Combat is still in flux and not well balanced. Here are some attributes that already relate to what happens when hostile actors walk into one another:

| Attribute | Type | Description |
| ----------- | ------ | ------------- |
| `accuracy` | number | Base chance to hit (0–100). |
| `defense` | number | Reduces attacker's effective hit chance. |
| `strength` | number | Damage multiplier. `10` = 1×, `15` = 1.5× (default: `10`) |
| `melee_immune` | boolean | Cannot be hurt by melee. Blows still swing and connect, they just do nothing. |
| `melee_harmless` | boolean | Cannot hurt anything with melee — the mirror of `melee_immune`, checked on the attacker. |

## Rank

Designers who want to make a game more like chess, where pieces have a hierarchy rather than dice-style combat, an actor rank order can be added to a prototype.json file. For more information check [PROTOTYPE.md](./PROTOTYPE.md)

## Stats

Stats track numeric values that change over time or from damage. Define them in the `stats` object.

### Simple Format

```json
"stats": { "health": 30 }
```

### Stats that Change

Write a stat as an object to give it behavior of its own. The actor editor's Stats section has a field for each of these settings, and a summary of how fast the stat fills or empties.

This is a `heat` stat for a game set near lava. It builds up faster in heavy armor (a made-up `bulk` attribute), burns through the player's water, and kills when it's full:

```json
"attributes": { "bulk": 15 },
"stats": {
  "health": 30,
  "water": 200,
  "heat": {
    "max": 100,
    "current": 0,
    "per_turn": 0.5,
    "rate_scaled_by": "bulk",
    "fatal": "full",
    "death_message": "You collapse from the heat!",
    "thresholds": [
      { "above": 0.5, "message": "You are sweating.", "per_turn": { "water": -1 } },
      { "above": 0.9, "message": "The heat is unbearable!", "state": "nauseated" }
    ]
  }
}
```

- **Change over time.** `per_turn` is added every turn. Fractions are saved up, so the stat itself is always a whole number. `current` is where it starts, which is full if you leave it out. Only actors that take turns change this way.
- **Speed.** `rate_scaled_by` names another stat, or an attribute, that makes the change faster. The normal speed is at 10, so a `bulk` of 15 is 1.5 times as fast. The longer form `{ "of": "endurance", "normal": 20, "inverse": true }` moves that point, and `inverse` makes a higher value slower.
- **Cost.** With `restore_from`, each point a stat gains is taken from another stat, and it stops gaining when that one is empty.
- **Levels.** Each entry in `thresholds` is a point `below` or `above` which something happens, as a fraction of the maximum. It can show a `message` on arriving, and for as long as the stat stays there it can hold a `state` on the actor and change other stats with its own `per_turn`.
- **Death.** `fatal` kills the actor when the stat is empty (`true`) or full (`"full"`). Health always kills when it's empty.
- **Display.** `show_as` is `bar`, `number` or `hidden`.

Everything that changes a stat counts toward its levels, including damage, food and other stats. Levels are checked once a turn, after all the stats have changed. The player in `prototypes/dungeon` uses these for hunger, which strength speeds up and healing draws on.

## States

States are temporary conditions. They are defined in `data/states.json` and can be applied through `collision_effect`, item effects, traps, or the levels of a stat.

## Equipment

Actors can carry and equip items. The four equipment slots are:

| Slot | Renders At | Use Case |
| ------ | ----------- | ---------- |
| `weapon` | (hand) | Melee weapons — used for collision damage |
| `top` | y-2 (above head) | Crowns, halos, horns |
| `middle` | y-1 (head) | Helmets, masks |
| `lower` | y (body) | Armor, cloaks |

`middle` is a little confusing, since actors are typically two tiles high. This may not be a good design!

### Default Items

```json
"default_items": ["mattock", "torch"]
```

Items listed in `default_items` are added to the actor's inventory on spawn. Weapons auto-equip if the slot is empty. Wearable items auto-equip if any stat requirements are met.

### Doors & Containers

| Attribute | Type | Description |
| ----------- | ------ | ------------- |
| `openable` | boolean | Actor can be opened (door, chest) |
| `open` | boolean | Current open/closed state |
| `locked` | boolean | Requires a key to open |
| `color_locked` | boolean | Requires a key matching `lock_color` |
| `lock_color` | string | Color name of the lock (`"red"`, `"blue"`, etc.) |
| `random_color` | boolean | Assign a random lock color on spawn |
| `container` | boolean | This openable is furniture, not a doorway — see below |
| `trap_chance` | number | Percent chance a container is trapped instead of holding loot |
| `smash_loss` | number | Percent chance *per item* that contents are destroyed when it's broken open |
| `unlock_conditions` | array | Locked until all conditions are met; re-locks if they stop. See below |
| `unlock_message` | string | Shown when `unlock_conditions` opens the lock |

### Spawn Mobs

`spawn_mobs` lets an actor bring in creatures, things and items while the game is being played: heroes from a stairway, rats from a nest, dust around a doorway.

```json
"spawn_mobs": [
  { "actor": "rodney", "every": [80, 160], "away": [100, 250], "return_chance": 0.6, "returns_with": "amulet" },
  { "actor": "dust", "radius": 4, "every": [40, 80], "max": 6 }
]
```

Each entry names an `actor` or an `item`. It appears where the spawner is (or beside it, if the spawner is solid), or anywhere in sight within `radius` tiles. `every` is the range of turns between them, `first` can set a different wait for the first one, and the count pauses while `max` of them (default 1) are on the floor. Destroying the spawner stops it.

A creature that takes stairs by itself, such as one with the `hero` personality, leaves the game where it is. One that goes up is gone. One that goes down is `away` for that many turns, then has `return_chance` (0 to 1) of coming back up, carrying `returns_with`. Without `away` it doesn't come back. Other floors aren't simulated.

If a prototype's `up_stairway` or `down_stairway` has `spawn_mobs`, every floor gets both stairways, and the player is turned away from any that lead nowhere. `prototypes/mudroom` uses all of this.

### Machines

Actors can be connected together by a `machine_id` attribute (a string like a name or a number). This allows levers and pressure plates to connect to things like gates or poison gas valves and item pedestals and teleporters to connect to one another. There are a number of supporting attributes:

| Attribute | Type | Description |
| ----------- | ------ | ------------- |
| `switchable` | boolean | Actor can be toggled (by bumping it or by another machine). |
| `toggled` | boolean | Current toggle state. Drives the `*_toggled` tile/flip variants. |
| `one_shot` | boolean | Toggles once and then stays put. Without it a pressure plate re-arms: it fires each time something steps onto it while it's empty, and its `*_toggled` tiles show only while something is on it. |
| `keyed` | boolean | A floor plate that only something sharing its `machine_id` can press, such as the one pushable wall made for it. Other walls rest on it with a message; creatures and items do nothing. |
| `held` | boolean | A floor plate that works only while something is on it. When it clears, its gates shut and lock again, once nobody is standing in them. Two plates on one `machine_id` each hold the gate open. `keyed` plates do this unless `held` is false. |
| `pausable` | boolean | Can be paused/resumed by bumping (e.g. a clock countdown). |
| `gate` | boolean | A barrier that receives propagated switch effects. |
| `lockable` | boolean | Any key unlocks it when locked (doors). A gate sets it false, since only its switch moves it. |
| `display_inventory` | boolean | Renders the actor's first held item as a sprite on top (pedestals). |
| `hidden_inventory` | boolean | Keeps what this actor carries out of its info panel (turrets). A `container` hides its contents unless it has `display_inventory`. |
| `switch_effects` | object | Attribute to value map applied to linked actors on toggle (e.g. `{ "solid": false, "open": true }`). |
| `switch_message` | string | Message shown when the switch is toggled. `[name]` interpolates the actor's color-aware name (see below). |
| `switch_sound` | string | Sound played when the switch is toggled. |
| `trap` | boolean | Marks the trigger. A revealed one asks before you step on it and can be thrown at. It fires only its linked vents: it ignores its type's `switch_effects` and gets no machine tint. Random trap placement sets it on an ordinary `pressure_plate`. |
| `vent` | boolean | Marks the payload actor. Random trap placement picks from every actor with it. |
| `trap_spawn` | string | Actor spawned on the vent when it fires, usually a `cloud`. |
| `density` | number | Gas with a density spreads puff to puff: each puff above 1 pushes into open neighbouring tiles with a density one lower, so it creeps a tile or so a turn to about this many tiles out. It flows around corners and stops at walls and closed doors. Gas without it uses the small default spread. |
| `trap_spawn_density` | number | A vent's: the `density` given to the gas it releases, so about how many tiles out it creeps. |
| `trap_cloud_lifetime` | number | Turns the spawned cloud lasts (default 8). New puffs inherit their parent's remaining time, and the gas holds together until its last few turns, then thins from the edges. |
| `trap_effect` | object | Area payload in place of `trap_spawn`: `center` on the vent, `outer` around it. Give `radius` to fill a circle, or `blob_start` and `blob_decrement` (percent) for a ragged patch that stops at walls: each ring spreads to the next tiles at the start chance, which drops by the decrement each ring. |
| `trap_sound` | string | Sound played when the vent fires. |
| `becomes` | string or object | What this turns into when a linked switch fires it: an actor id, `{ "type", "attributes", "holds" }`, or `"nothing"`. Something solid waits until its tile is clear. |
| `fuse` | number | Rounds between being fired and going off. |
| `fires_near` | number | Goes off by itself once the player is this many tiles away. |
| `fires_on_take` | string | The `machine_id` to fire the first time something is taken from this actor. `take_message` is shown with it. |
| `offers` | string | A group name. Taking what one actor in the group holds shuts the others, and putting it back opens them. |
| `wakes_guardians` | boolean | Creatures with the `guard_glyphs` behavior move only while someone they hunt stands on one of these. |

A floor plate (a non-solid `switchable` actor) is pressed by anything solid that arrives on its tile: walking, being shoved or knocked back, teleporting, or a thrown item landing there. Flying actors pass over it. It re-arms unless it's `one_shot`. When a linked switch activates its targets, each one also gets an activation hook. That's what fires a vent or sets off `becomes`; a target with nothing to do ignores it. A switch with a `machine_id` needs no `switch_effects` to fire its targets, and whatever is standing on the switch is never one of them.

## Info Panel

When using the mouse, you can hover over an actor or item to see data-derived info about it. When playing with the keyboard you can tab through visible items and actors to see info about them. Any action dismisses the info window. Actors with descriptions or the sentient attribute currently spawn info windows. If a playable actor has the `tactician` attribute, hovering over actors that can attack shows a forcast of combat odds.

## Sound Attributes

Sounds can be previewed and names can be checked in the sound player (localhost/editors/sound-player.html)

Some attributes that take sound names:

| Attribute | Type | Description |
| ----------- | ------ | ------------- |
| `collision_sound` | string | Played on collision/attack |
| `death_sound` | string | Played on death |
| `entry_sound` | string | Played when another actor steps on this tile |
