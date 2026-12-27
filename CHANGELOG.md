# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

These versions are pretty arbitrary, I know. When (if) other folks get involved, I'll formalize it a little.

## [Unreleased]

### Added

- **Mud Room.** A new prototype where you play a dungeon resident who looks after a grave: sweep up dust, pray for points, burn incense to hold off grave robbers, and keep out of the way of the heroes passing through. There's no win, and the run ends when you or the headstone do.
- **Heroes who aren't you.** Any actor can use the `hero` personality; it sees and remembers the floor for itself, and takes the stairs without moving the game. The new `faction` and `hunted` attributes set who fights whom.
- **Spawn Mobs.** An actor's `spawn_mobs` brings in creatures, things and items during play, so stairs can send heroes, a nest can send rats and a headstone can gather dust. Heroes who leave by the stairs can come back. The actor editor has a section for it.
- **Items that act on what's next to you.** A `use_effect` can now work on something adjacent, `use_requires` limits where an item can be used, and `use_cooldown` sets the turns between uses. The item editor's "Use On" builds all of it.
- **Hotkeys for a prototype's own items.** A `use:<verb>` action in a prototype's `keybindings.json` uses the carried item with that `use_verb`. In Mud Room, `w` sweeps and `p` prays.
- **Losing and score.** `loss_conditions` ends the run when something dies, and `score_label` shows a score and the best so far.
- **Player headstones.** With `headstones`, dying with a new best score lets the player inscribe a name and epitaph, and the headstone stands where they died in later runs in that browser. Mud Room uses it, and praying beside one counts.
- **Choose what fungus grows.** `fungus` takes `kinds`, a weighted list of actors and items, in prototypes and biomes.
- **Typical values and starting tiles in the actor editor.** The editor shows the usual range for health, accuracy, defense and strength, and picking a type for an actor with no tiles copies the look of one that has it.
- **Build your own stats in the actor editor.** The Stats section can now make stats that change over time, speed up or slow down with other stats, pay for each other, and cause messages, states or changes to other stats at chosen levels. Each stat can be a bar, a number or hidden, and can kill when empty or full.
- **Heroes can finish a dungeon.** The `hero` personality now relights torches, picks fights it expects to win, drinks potions when hurt, eats when a stat like nutrition runs low, changes into better armor, stops now and then to search for traps, uses wands, staffs and scrolls (trying out unidentified ones), and takes stairs down and back out with the goal item. Monsters treat it as the player, and it plays by the same rules as one.
- **Prototypes that play themselves.** Guided mode can make an automated hero as the player, and that hero can win the game and open condition locks, which only a controlled player could before.
- **Add a biome's creatures.** Creature lists in the prototype editor can take all of a biome's creatures at once, one editable row each. Bears now live in the caves biome.
- **Randomize buttons.** Creatures, items, map generator options, and traps and fungus can be rolled at random in the prototype editor, and map options in the biome editor too.
- **Monsters can know several spells.** A personality's `spells` list gives `cast_spell` several spells in priority order, each with its own cooldown; the personality editor has a Spells list for it. A new `paralysis` spell holds its target for 4 turns.
- **Guided new prototypes.** A blank prototype now opens in guided mode: the prototype editor asks one question at a time (what you're making, floors, maps, player, visibility, how it's won, creatures, treasure, hazards, finishing touches) and shows each section once its answer is in. Show all settings or Finish leaves guided mode for good; see `docs/GUIDED_PROTOTYPE.md`.
- **Win by reaching the exit.** With `"win_state": { "via": "exit" }`, taking the last floor's exit (a dead-end stairway, or a down stairway placed for it) wins the game, once any `conditions` hold. It's now the default win for a prototype with `"goal_item": null`; `"win_state": null` still means no win.
- **Record tabs in the editors.** In the item, actor, spell, personality, entity and VFX editors, each record you open gets its own tab, named after it, with a close button; picking an open one switches to its tab. Each tab keeps its unsaved edits when you switch away, marks them with a dot, and asks before closing them.
- **Multiple playable actors take turns.** When a level has more than one `controlled` actor, each one gets its own turn: input, camera and sidebar follow the active one, and a "[name] turn-" message announces it. If one dies the others keep playing. Floor changes and saves still carry only the active actor.
- **Behaviors can describe themselves in the info panel.** A `behaviors` block in `data/attribute-info.json` maps a behavior name to a trait phrase, so every personality using it gets the line (rats now "prefer to attack in groups" via `swarm_attack`).

### Changed

- **Sight belongs to the actor.** `visibility` is now `everything`, `in_view` or `dark`, and the player's `glow` replaces `own_glow`, `light_sources` and `player_light_radius`. `dark_vision` now shows a player unlit places dimly, and `omniscient` shows an actor everything; older prototypes are converted when read.
- **Digging with nothing in reach is free.** Using a digging tool with nothing to dig, or cancelling, no longer costs a turn.
- **The catalog names what you've found.** Each item category lists its found items, with their icons, under the count. Weapons, armor and food now count once picked up, and rings and wands once identified; before, most of these never counted. Prototypes with no `item_catalog` list what's been found without a count.
- **Stat `thresholds`.** One list of levels, high or low, replaces an actor stat's `warnings` and `condition_state`. Older prototypes and saves are converted when read.
- **Confused heroes wait.** An automated hero now stands still while confused unless it's being attacked. Any personality can do the same with `waits_when_confused`.
- **Continue or New is asked first.** With a saved game, the question now comes on a black screen before anything loads, and either answer opens with the usual circle reveal. Clicking outside the question no longer starts a new game.
- **One visibility setting.** `visibility` ("The player sees" in the editors) replaces `darkness` and `player_auto_light`, so settings that cancel each other out can't be written. Older prototypes still work and are saved in the new form, and a floor or biome can now set its own `fog_of_war`.
- **Control is just `personality`.** `"personality": "player"` means you control the actor, any other means the AI does, and none means nobody. It replaces the `controlled` and `pov` attributes, which are converted when read.
- **Actor editor control and carrying.** "Who controls it?" (the player, AI or nobody) is one choice, light and its radius share one row, and inventory slots can't be fewer than the default items.
- **Simpler guided choices.** The two creature answers are one, creature lists are separated from walls and scenery, and map generators are grouped into full maps and open floors.
- **The Cretan Labyrinth can be won.** With the new exit default, slaying the minotaur unseals its stairs, and climbing them wins. Plate Puzzle now sets `"win_state": null` so it keeps having no win.
- **Teleporters use `collision_sound`.** The teleporter's sound is now set with the general `collision_sound` field (editable in the actor editor) instead of its own `teleport_sound` attribute.
- **Spell editor streamlined.** The preview pane is gone, the projectile's tile and tint have their own section with a tinted tile slot, and "Used by" sits under the name. Effect fields are grouped by where they act, and summon picks actors from a list.
- **Spells default to the magic sound.** An aimed spell with no `cast_sound` now plays `magic` instead of `fire`, so spells and the wand type no longer restate it.
- **`fill` is now part of `summon`.** A spell's `summon` now works for projectiles as well as area spells, and `summon_all` puts one actor on every open tile, which replaces `fill` and `fill_radius`. Sanctuary and obstruction use it, and the spell editor shows one set of summon fields.
- **Thrown spikes sound like a hit.** A spike that hits an actor now plays `hit` instead of the faint `tap2`.

- **Default sounds for thrown items that break.** A thrown item with no `break_sound` now plays `hit` when it breaks, and a breakable explosive with no `explode_sound` plays `glass` when it bursts. Setting either to null keeps it silent.

- **Type looks in the editors.** The actor and item editors show the tiles, tint and flips a record inherits from its type, marked as inherited, in the tile slots and previews. Picking a different one saves an override, and saving never copies the type's values onto the record.
- **Editor look.** Editor names are now page tabs that open into a framed page, and the prototype editor's floors and each editor's open records are tabs opening into their own box. Border weight and corner rounding show how deeply a box is nested, and the innermost level uses a fill instead of a border.
- **Falls land beneath where they started.** Actors and items that fall through an abyss or collapsed floor land on the nearest free tile to the matching spot on the floor below, scaled if the floors differ in size, instead of a random tile.

### Fixed

- **`proper_named` is respected in combat and pickup messages.** They ignored the attribute and said "The Rodney misses"; now they say "Rodney misses".
- **Starving works however food runs out.** A player whose last nutrition went to healing or nausea never starved, and warnings could be skipped the same way.
- **The actor editor keeps stat warnings and states.** Saving an actor used to drop them, along with a starting value of 0.
- **Stairs no longer block the way.** Randomly placed stairs now stay out of corridors and room mouths, where a sealed exit could wall off part of the floor.
- **Fire and gas are cleaned up.** Burnt-out fire and faded gas are now removed from the floor instead of lingering unseen, so levels with repeating fire or gas traps no longer slow down.
- **Automated heroes use doors.** The `hero` personality got stuck in corners because it planned routes through closed doors but couldn't follow them. It now opens them, and stops retrying pushable walls that won't move.
- **Restarting after a win or a death.** Shift+R now works on the win screen, and a run restarted after a win or a death is saved again. Restarting an automated game no longer risks speeding it up.
- **Automated games stop when won.** A self-playing prototype kept taking turns behind the win screen.
- **AI-run players can see.** An AI-run player blocked its own line of sight, so one with a torch saw only its own tile. It now sees and lights its surroundings like a controlled player.
- **Unticking an inherited attribute sticks.** In the actor editor, unticking a checkbox the base actor sets now saves an explicit `false`; it used to be left out, so the base value came back.
- **No second player on hand-drawn maps.** A map-placed `player` run by the AI no longer gets a duplicate spawned beside it.
- **Basilisks cast real spells.** Their old ranged attack drew no projectile and nearly always missed. Now they paralyze you for a few turns, then hurl fireballs, and bite when you're adjacent.
- **Trap vents stay in the plate's room.** A vent could be placed behind a wall from its pressure plate, leaving whoever stepped on the plate untouched. Vents now stay on the plate's side of any wall with a clear line to it, and sit 1–4 tiles away, usually close (adjacent is allowed).
- **Searching no longer finds things through wall corners.** The search's line of sight could slip diagonally between two walls touching only at their corners, uncovering plates and vents in the next room. It now treats such a corner as closed.
- **Paired traits can read as one phrase.** A `combined` list in `data/attribute-info.json` swaps in one phrase when several attribute states hold together, so a statue "does not burn but can be broken apart."
- **Pedestals show their item under their own top tile.** A displayed item now gets its own sprite, lit like the top tile but keeping its own colour and flips, instead of replacing the pedestal's top tile (the bell jar).
- **Rope bridges keep their shape after loading.** Saves now record tiles an actor changed from its definition, so vertical bridges, corners and junctions no longer come back as horizontal rope after resuming or returning to a floor.
- **Actor editor shows a prototype override's full actor.** A prototype entry that changes only some fields of a base actor now opens merged with it, as the engine merges them, so it keeps the base actor's type and other fields instead of appearing without them.
- **Carried items no longer vanish when their owner dies.** Dropped items used to land inside neighboring walls or under the skull left as remains; they now spread onto open, empty tiles around the body, leaving the skull its own tile.

## [1.23b] 2026-11-15

### Added

- **Carried items in the info panel.** An actor's info panel lists what it has equipped and carried, named as the player knows each item. `hidden_inventory` hides the list (turrets), and a `container` hides it unless it has `display_inventory`, so chests keep their secrets and pedestals show their item.
- **Prototype defaults.** A bare prototype is now dark and holds the Amulet of Yendor on its final floor. A single floor is won by picking it up, and a multi-floor prototype by carrying it back out through floor 1. Opt out with `"darkness": false`, `"goal_item": null` or `"win_state": null`, which the bundled prototypes now do where needed.
- **Dialogue window.** `ui/dialogue.js` shows a conversation node with lettered choices, picked by letter, number or click, and Escape leaves. Long text is cut off on the canvas and shown in full in the sidebar. The speaker's name sits on a band of their tint, in white letters when the tint is dark.
- **Bump-to-talk.** Bumping a non-hostile actor that has a `dialogue` tree opens a conversation instead of attacking, without using a turn. If the player hurts it some other way it stops talking, fights back and can be bump-attacked. `kobold_hermit` in the dungeon prototype is the first talker.
- **Ink dialogue.** A `dialogue` can be the path to a compiled [ink](https://www.inklestudios.com/ink/) JSON file in the prototype folder, run by the vendored inkjs runtime (`lib/ink.js`). `npm run ink` compiles every `.ink` under `prototypes/`, and the kobold hermit's conversation is now `prototypes/dungeon/dialogue/kobold_hermit.ink`.
- **Dialogue gifts and trades.** Ink stories can give the player the item in one of the speaker's slots (its `default_items`, in fixed order) with `give(slot)`, or swap it for what the actor `wants` with `trade(slot)`, which moves nothing if either side can't complete. `take()`, `speaker_slot()`, `has_wanted()` and `can_trade()` cover gifts and choice conditions. The kobold hermit offers his bread and trades his potion for an unlit torch.
- **Dialogue templates.** Dialogue text and choices resolve `[token]` templates, including `[speaker_slot:2]`, `[wanted]` and `[given]`. Item names appear as the player knows them, so the story never names a specific item.
- **Prototype and level variables.** `prototype.json` can declare `variables` for the whole run or for single floors. They're saved with the game and mirrored into ink VARs of the same name.
- **Variable-linked provocation.** An actor with `player_kill_sets` changes variables when the player breaks or kills it, and a personality's `provoked_variable` turns its actor hostile while that variable is true. In the dungeon, digging up a floor 1 grave, attacking the hermit, or telling him "I'll dig where I please" all set `desecrated`, and he reacts the same way to each.
- **Variables in the prototype editor.** A Variables section adds, renames and removes prototype and per-floor variables, with a type and starting value for each, and each floor tab lists its own. It warns about names ink can't use and about level variables that hide prototype ones.
- **Variable fields in the actor and personality editors.** The personality editor's Flags section has `provoked_variable`, and the actor editor's Combat group has a Provoked Variable override and a Player Kill Sets list. Each one suggests the open prototype's declared variables and warns about names it doesn't declare.
- **Wants field in the actor editor.** The Combat group has a Wants field for the item or type an actor trades for in dialogue, suggesting item ids and types.
- **Arrow-key menu selection.** In the dialogue window, confirm dialog, inventory and item menus, the arrow keys move a highlight through the choices and Enter picks it, alongside letter keys and clicks. The pointer highlights the choice it's over too (`ui/options.js`).
- **Item states.** A `states.json` entry with `"domain": "item"` gives an item attribute a tinted glyph or pair of brackets around the item's name in inventory and item menus, plus a description line for its panel. Protected items now show in blue brackets.
- **Speed trails.** A hasted actor tints the tiles it stopped on mid-turn in its own colour, or its haste state's colour if it has none. The tile next to it is strongest and older ones fade, and the trail clears on the actor's next turn. A state's `extra_turn` can now be a number of bonus actions as well as `true`.
- **Merchants.** A talker with a `currency` item and a `prices` list sells its slots at those prices and buys the player's priced items back at half price, through the new ink functions `buy` and `sell`. The new `merchant` prototype is a small shop to test it, with gold coins scattered on the floor.
- **Haggling.** A merchant may offer a lower price if the player throws in one of their items, rolled once per stock slot so it can't be re-rolled. The discount reflects the item's true value, even unidentified, so it hints at what the item is. Merchants now pay only 1 coin for unidentified items.
- **Talkers remember across saves.** An NPC's ink memory (visit counts, ink variables) and whether the player provoked it are saved with the game and kept when you leave its floor and come back.
- **Type-on text.** `typeOnText()` in the interface reveals rendered text one character at a time, keeping markup colors, and the dialogue window types each node's text this way. Enter, Space or a click shows the rest at once, and choice letters work while it types.
- **Growing viewport.** `mechanics.viewport_max_width`/`viewport_max_height` let a scrolling level's viewport grow to fill large browser windows when a floor loads, never past the map. They're in the prototype editor next to the viewport fields.
- **Cone lights.** `light_cone` makes a light shine as a beam of that many degrees, pointing the way its holder last moved, and walls shadow it as usual. The new lantern item is the first cone light, and it turns up now and then on dungeon floors 9 to 14.
- **Rat packs.** Rats now spawn in clusters. A rat with fewer than two others nearby runs from any creature and only bites when cornered, while three or more close in on the player together. The new `flee_when_outnumbered`, `swarm_attack` and `regroup` behaviors work for any pack animal.

- **State vision bonus.** A state's `vision_bonus` adds tiles to the holder's vision range while it lasts, or takes them away when negative. Bonuses from different states stack, and `vision_cap` still caps the total.
- **Sliced tilemap boxes.** Small Tiled maps in `assets/tilemaps/` can be drawn as UI boxes stretched to any size, repeating chosen rows and columns like a 9-slice (`ui/sliced-tilemap.js`, `createTilemapBox`). A solid backing in the default box color hides anything under translucent tiles.
- **Book view.** `openBook` (`ui/book.js`) fills the canvas with an open book and lists entries in two page columns, each with an optional icon and right-aligned text. Longer lists turn pages with corner buttons, the arrow keys or `<`/`>`, with a page-flip sound, and `{ pageBreak: true }` starts a fresh page. `testBook(count)` in the console opens one to try.
- **Encountered creatures.** Each creature type the player sees is recorded for the run and saved with the game. Nothing is recorded while the creature is hidden or the player is blind or hallucinating.

### Fixed

- **Actor editor loads again.** The editor crashed at startup, before loading any data, which left the actor dropdown and every field empty for both workspaces and base `data/`.
- **Tab no longer adds scrollbars.** Pressing Tab turned on PixiJS's accessibility layer, an oversized overlay that briefly made the page scroll until the mouse moved. The game now disables that plugin.
- **Sidebar no longer resizes the canvas.** On wide screens the sidebar is a fixed-width column, so an actor's stat bar appearing no longer squeezes the game canvas.
- **Dropping a wielded weapon or worn ring unequips it.** Drop only cleared the armor slots, so a dropped weapon or ring stayed equipped.
- **Mine kobolds act again.** The `explore` behavior walked actors that can't carry anything to the nearest item and left them stuck beside it; it now only targets items the actor has room to pick up. Kobolds now carry up to 3 items, so they collect loot as they explore.
- **AI respects `vision_range`.** Trail-following, item-seeking and nearest-target checks in `behaviors/ai.js` looked for `vision_range` inside `attributes`, where no actor sets it, so they always used 10. They now use the actor's root `vision_range` (default 8), and the base player's misplaced value moved to the root too.
- **"Base only" sticks in the editors.** Choosing base only or a server prototype from an editor's Prototype dropdown now forgets the remembered workspace, so the next page doesn't reopen it.

### Changed

- **Skulls are items instead of entities.**
- **Nearby items show through walls.** A wall or tall actor just south of a ground item within 4 tiles of the player now fades, the same way it does for important actors.
- **Dialogue choices widen to fit.** Long choice lines now grow the dialogue box up to the viewport edge instead of being cut at 28 characters; the speaker's text still wraps to the narrow column. The mine merchant shows prices as `-5$` to buy and `+2$` to sell.
- **Prototypes load in place.** Picking a prototype or workspace from the Load menu on `index.html` now swaps it into the game on that page through `loadLevel`, saving the game being left and resuming the new one's save. The single-prototype pages (`dungeon.html`, `labyrinth.html`, `mine.html`, `automatons.html`, `hallucination_test.html`) are gone; use `index.html?prototype=<name>` to link to one.
- **Any key restarts after death.** Once the player dies, any key reloads the prototype rather than only Shift+R, which players kept mistaking for plain R. Keys pressed in the first half second after death don't count, so a player still pressing move keys doesn't skip the death message.
- **Dig moved to `m`.** The `dig` action is now bound to `m` (mine) instead of `d`, which players expect to mean drop.
- **`d` drops.** A new `drop` action opens a "Drop which?" picker of the whole pack. Dropping, from there or the inventory menu, now says "You drop …" and spends a turn, and a cursed item stays put.
- **`c` opens item discovery again.** It was bound to a `catalog` action that didn't exist.
- **Merchant moved to the mine.** A merchant now appears in every mine and takes any banked treasure (`"currency": "wealth"`). Merchants charge `default_price` (5 if unset) for anything missing from `prices`, so they'll buy any unequipped item.
- **Attacking a peaceful creature asks first.** Bumping a visible, non-hostile creature with nothing to say (a kobold, a deer) shows "Really attack the kobold?", like stepping into the abyss. Once you confirm or provoke it, bumps attack without asking.
- **Thread trail message.** A `leave_trail` passive effect can set a `move_message` shown to the player whenever a segment is laid. The ball of thread uses it to say "You unspool a length of thread."
- **Responsive page layout.** On phones, the game, sidebar and description stack in one column instead of overflowing the screen. On wide screens the page grows to fit the canvas at full size beside the sidebar. Breakpoints and layout sizes are shared variables in `_base.scss`.
- **The catalog is a book.** `c` opens item discovery as a book, with each category's found count on the left page. Creatures the player has met, with their icons, start on the next page.

## [1.22b] 2026-11-08

### Added

- **Upload maps to a workspace.** The prototype editor's Maps section uploads, replaces, downloads and removes a workspace's Tiled maps for any floor, and the Cutscene section does the same for the flipbook. Uploads that the engine can't read (`.tmx`, infinite or compressed maps) are refused with what to change in Tiled. Workspace zips carry the tileset, so their maps open in Tiled wherever they're unzipped.
- **Workspaces on the home page.** `index.html` lists the workspaces in browser storage, with links to play or edit each, and the prototype editor shows how much storage they use and whether the browser has agreed to keep it.
- **Saved games.** Each prototype keeps one saved game in browser storage, written as you play and deleted when you die or win. Opening the prototype again asks whether to continue it, while `?new`, `?seed=` and the editors' Playtest link start a new run.
- **Biome and VFX editors save to a workspace.** Both have the same Prototype dropdown and Save to Workspace button. The biome editor saves every biome you changed at once, including renames and removals, and saves before Playtest.
- **Save entries to a workspace.** The actor, item, spell and personality editors can open one of your workspaces from their Prototype dropdown and Save to Workspace (or Ctrl/Cmd+S) writes the entry into its file. Server prototypes stay read only, and a save in one tab refreshes the lists in the others.
- **Playtest a workspace.** The editors' nav bar has a Playtest link that runs the open workspace in the game, in one reusable tab, after saving pending edits. A service worker (`workspace-sw.js`) serves `?prototype=ws~<name>` from browser storage, so it needs https or localhost.
- **Editor nav bar.** Every editor page has a nav bar linking to the others, which carries the open workspace along and shows its name on workspace-aware pages.
- **New prototype dialog.** The prototype editor's New… starts a workspace from blank, from any server prototype, or as a duplicate of another workspace, and a copy under a new folder name gets a matching title.
- **Prototype editor workspaces.** The prototype editor now edits a prototype folder stored in the browser (OPFS) and saves `prototype.json` as you go. You can start a workspace blank, copy it from the server, or import it from a zip, and Download zip gives a folder that unzips straight into `prototypes/`. The other editors join in later phases (see `docs/EDITOR_WORKSPACE.md`).
- **Keyed pressure plates.** A plate with the new `keyed` attribute is pressed only by something sharing its `machine_id`, so a plate, a pushable wall and a gate on one id make a match-the-stone puzzle. The `plate_puzzle` prototype defines a `keyed_pressure_plate` in its own `actors.json` and tests two sets.
- **Plate and vent traps.** A trap is now a hidden pressure plate and a hidden floor vent in the same room, linked by `machine_id`. Stepping on the plate reveals both and the gas or fire comes out of the vent, and `traps` counts these pairs.
- **One pressure plate actor.** `trigger_plate` and `hidden_pressure_plate` are folded into `pressure_plate`; trap placement makes it hidden, re-arming and `trap`, and Tiled can set `hidden` on a placed one. A `trap` switch fires only its vents.
- **Church plates are pressure plates too.** The dungeon's `trap_plate` and `church_pressure_plate` are gone: generated gated corridors place `pressure_plate` with slam-shut effects, and the church map's plate is a hidden `pressure_plate` with a `switch_effects` property.
- **Re-arming plates.** A pressure plate without `one_shot` now fires each time something steps onto it while it's empty, instead of latching.
- **Blocked-vent message.** A vent with something solid parked on it says "The [block] blocks the [vent]." when its plate fires, instead of releasing gas.
- **Sunken pressure plates.** Pressure plates show a sunken `BULLET` tile when pressed. A `one_shot` plate stays sunk, so you can see it's spent, and any other plate pops back up once nothing is on it.
- **Wider trap gas and fire.** Gas with the new `density` attribute (set on vent gas by the vent's `trap_spawn_density`) creeps outward puff by puff, about a tile a turn, around corners and down corridors, instead of the small star-shaped puff, and lingers until its last few turns before thinning. A fire vent's `trap_effect` can take `blob_start` and `blob_decrement` for a ragged patch that stops at walls.
- **Pressed-plate message.** A pushed block landing on a trap plate adds "The [block] presses down the pressure plate."
- **Equip and unequip messages.** Wielding, putting on, putting away or taking off an item now says so in the message log, and swapping names the item being replaced.
- **Spells library.** Targeted spells now live in `data/spells.json` (delivery, range, targeting, projectile, cast sound and what it does where it lands), and staffs and wands name one with a `spell` attribute instead of spelling out seven fields each. A prototype can add its own `spells.json`, and a bolt spell's `vfx` picks the visual effect drawn along its path.
- **Spell editor.** `editors/spell-editor.html` edits spells with a field for each kind of effect (spawn an actor, apply a state, tunnel, teleport...) and lists the items that use each one. The item editor's spell section is now a spell picker plus the item's charges, with the old fields under a collapsed Overrides.
- **Item editor capability sections.** Sections are grouped by what an item does (Collision / Melee, Launcher, Thrown & Breaking, Equipment, Use, Light Source) and only the ones its type or attributes use are shown. The rest sit behind "+ Add" chips.
- **Visual effects are now `vfx`.** `data/effects.json` is `data/vfx.json`, actors, items and states name theirs with `vfx`, and `bolt_vfx`, `blink_vfx`, `build_vfx` and `release_vfx` replace the `*_effect` names, so `effect` in data always means gameplay. The effects editor is now the VFX editor, and the old keys still load (bare `effect` with a one-time warning).
- **Item editor Use section.** The action list now comes from the engine (`core/use-actions.js`), so all 20 named actions can be picked, each with a description and its settings, and `tools/check-use-actions.mjs` catches the list drifting. Stat changes, the applied state, curing and area effects have their own fields instead of free key/value rows.
- **Monsters cast spells.** A new `cast_spell` behavior lets any personality cast a spell from `spells.json` at the nearest enemy it can see, with `spell_range` and `spell_cooldown`. Player and monster casts now share one engine path (`DungeonEngine.castSpell`), so a spell behaves the same whoever casts it, and messages name the caster ("pulled toward the dynamo").
- **Monster bolts use spells.** `bolt_attack` (the lightning mage and dynamo) can name a bolt spell with `spell`, and its own `bolt_*` keys still override it. Its bolts now follow the staff's rules, bouncing off reflective actors, and a discordant caster bolts its allies.
- **Area spells.** Spells can now use `burst` delivery (every creature within `radius` of the caster) or `sight` (every creature the caster can see), with `affects` to limit them to enemies or allies. Scrolls cast them with the new `cast_spell` use action, a staff or wand with one casts without aiming, and monsters with the `cast_spell` behavior use them when an enemy is in reach.
- **Scroll of swarming.** It casts the new `swarm` spell, which summons 4–6 insects within 3 tiles that fight for the reader and vanish after five turns. The new `summon_allied` and `summon_radius` effects and `serve_summoner` behavior make this work for any summon, and the player trades places with their own summons instead of attacking them.
- **Expire messages.** An actor's `expire_message` shows in the sidebar when its `lifetime` runs out, so the scroll of swarming's insects now say "The insects disperse." It works for any timed actor, including gas and fire, and is editable in the actor editor's Misc section.
- **Wand of domination.** Its `dominate` spell (`dominate_target`) makes a creature your ally, with better odds the more hurt it is, and `no_dominate` protects bosses. Allies fight your enemies, follow you down stairs if they're within 5 tiles and can see you, and are still yours when you return to a floor.

### Changed

- **Editor stylesheet cleanup.** Editor SCSS is split into `assets/scss/editors/` partials (tokens, base, widgets, pages), with shared control, button, note, heading and card styles in place of per-spot copies. The editors now use three text sizes, three spacing steps and nine named colors, and the repeated inline styles became a few utility classes.
- **Scrolls of discord and negation are spells.** They cast the new `discord_wave` and `negation_wave` burst spells. The `apply_state_radius` and `remove_states_radius` use effects and the `discord` and `negate_nearby` actions are removed, along with the item editor's "Creatures nearby" fields. Negation now only strips states from creatures, not scenery.
- **Scroll of sanctuary is a spell.** It casts the new `sanctuary` burst spell, whose `fill` lays sacred glyphs on the floor around the caster. Area spells can now use `fill` this way, and the `sanctuary` use action is removed.
- **Scrolls of shattering, aggravate monsters and summon monsters are spells.** They cast the new `shattering`, `aggravation` and `summoning` spells, using the new `shatter`, `alert_target` and `summon` effects and a `level` delivery that reaches the whole floor. Their old use actions are removed, and shattering now digs a square of radius 4 instead of a diamond of radius 5.
- **Every way onto a tile presses plates.** Pushed blocks, knockback, teleporting and thrown items now press pressure plates as well as walking, and flying actors no longer do. Linked switch targets also get an activation hook, which is what fires a vent.
- **Fewer traps per floor.** Each trap is now two actors, so the biome trap ramps are cut to about a third, topping out at 14 pairs in the infernal biome instead of 40 traps.
- **The `trap` type is gone.** It's replaced by the `vent` type; the trap actors became `poison_gas_vent`, `fire_vent`, `paralysis_gas_vent` and `confusion_gas_vent`, and the `trap` personality and `trap_check_trigger` behavior are removed.
- **Attribute cleanup.** Dropped about 100 attribute settings that repeated a default, the actor's type or the base actor (e.g. `solid: true`, `flammable: false`, `open: false`, prototype players re-declaring `controlled`). `breakable` moved onto the `terrain` type and `hostile` onto `arcane`, and the dungeon levers use the `switch` type.
- **Removed dead attributes.** `hazard_immune` (every gas already flies, which does the same) and the unread `pedestal` are gone. Auto-explore now stops for `hostile` actors with a personality, instead of reading a `friendly` attribute nothing set.
- **Small attribute merges.** The gate sets `lockable: false` instead of the key-unlock code special-casing `gate`, the vampire's coin drop is a `drops` table instead of `lode`, and `intense_fire` is marked `hazard` like plain fire, so map generation keeps spawns off it.
- **Fewer redundant actor attributes.** `light_source` now takes a radius number in place of a separate `lightRadius`, setting `defaultFacing` turns facing on without `facingEnabled`, and animated actors use `animationBase` instead of `animated` plus `animation_frames`. The old forms still load, and the actor and item editors write the new ones.

### Fixed

- Reading a scroll of discord or negation with no creatures in range didn't use it up or identify it.
- **Scroll of discord skipped goblins.** Area effects that target hostile creatures only checked the `hostile` attribute, which goblins get from their personality instead. A new `Actor.isHostile()` checks both.
- **Discord no longer spares allies.** The scroll of discord and the `discord` action now affect every creature in range, not just hostile ones, so reading one near your allies turns them too.
- **Switches remember their look after a reload.** A pulled lever or spent one-shot plate on a saved floor came back showing its resting tile. Sprites built for an already-toggled switch now use its `_toggled` tiles.
- **Per-placement switch settings survive a reload.** A switch whose effects, message or radius were set by Tiled or a generator went back to its actor definition's on a saved floor. They're now saved with the floor.
- **Hallucination restores revealed actors.** A hidden actor revealed during a hallucination, like a trap plate or vent, kept its scrambled tile after the trip ended. Its new sprites are now captured too, and every actor comes back as it is now, so a door opened or lever pulled mid-trip no longer reverts.
- **Actor editor keeps `opaque: false` and `conductive: false`.** These were checkboxes, so re-saving an untyped actor dropped an explicit false (the brazier, illusion, dynamo and others). They're now default / true / false menus.
- **Item editor shows inherited use effects.** A blank Use Effect now reads "inherit from type: targeted_spell" for staffs and wands, so the Targeted Spell Settings (spell effect, projectile tile and tint) open for them. Blank text fields such as Use Verb and Charge Stat show the type's value as their placeholder.
- **Bolt spells drop projectile fields.** Bolts draw the lightning bolt effect and never used `projectile_tile` or `projectile_tint`, so the staff of lightning's were removed. The item editor hides the projectile fields and doesn't save them when `spell_effect` has `type: bolt`.
- **Editors keep object attributes intact.** The actor, item and entity editors saved any object-valued custom attribute as the text `"[object Object]"`. They now show and save it as JSON, and the broken value on `pushable_wall` is removed.
- **Placed items aren't randomly cursed.** `enchant_range` now only rolls for items placed at random (random items, chests, drops, treasure rooms, type names), so an item placed by name, like the test prototype's crown, comes in at +0. Set `enchantment` on an item to curse it on purpose.
- **Curses can't be swapped off.** Equipping a weapon, armor or ring over a cursed one used to quietly remove the cursed item. Now it's refused, and a ring goes to whichever hand isn't cursed.
- **Chests no longer leak in deep water.** The current used to sweep items out of a closed chest standing in deep water or sewage, as if a creature were holding them. Container contents now stay sealed.
- **Ignored actor attributes.** The monkey's `vision_range` and the oculus's flying were set in places the engine never read, so they had no effect, and the unused `spreads` attribute is gone.

## [1.21b] 2026-10-28

### Added

- **`hazard` actor attribute.** Map generation keeps items and monsters off blob actors that have it (lava, fire, quicksand, deep water, deep sewage). This replaces the hardcoded `HAZARD_BLOB_ACTORS` list.
- **`void_tile` prototype setting.** Names the flat void tile painted under abysses, holes and collapsed floor (default `OPAQUE_FULL_BLOCK`). You can set it in the prototype editor.
- **`unlock_conditions` Tiled property.** A door or chest placed as an object can be condition-locked from the map, e.g. a chest with `machine_id` = `guard` and `unlock_conditions` = `killed:linked` opens once its goblin guard dies.
- **`iron_chest` actor.** A chest with no health or keyhole that can't be smashed, burned or tunnelled open, only unlocked by `unlock_conditions` or a linked switch. Meant for quest items.
- **Wildcard regions connect to authored floor.** On Tiled maps, a pass after region generation carves a passage from any stranded floor area through region cells only, with a 50% chance of a door at the seam. Controlled by the `connect_regions` and `connect_door_chance` mechanics.
- **Opened chests list their contents.** When the player opens a chest, the message log says what's inside ("Inside you find a crown.") or that it's empty, using identification-aware names.
- **Actor decoration rows in the biome editor.** Decoration rows can now name a non-solid actor (like `grave`) as well as an entity, and the add menu lists both.

### Changed

- A little docs cleanup, waiting until editors are wired up in next version to do them all. assets/images/ and journal moved to docs. BIOMES.md rewritten and checked against the code.
- Refactored to ES6 Modules, ESLint error cleanup
- **`chest` renamed `wooden_chest`.** Update any map object or prototype that places `chest`.
- **`globals.js` removed.** The asset path and tile size constants moved to `core/util.js`, the void tile ids to `architect/architect.js`, and the detect-magic marker tile and tints to `engine/render/overlays.js`.
- **Asset root follows the engine's location.** `BASE_PATH` now comes from where `core/util.js` was served instead of a localhost check, so embeds work under a local `jekyll serve` and from any folder.

### Fixed

- **Small digger-region wildcards no longer crash the map load.** ROT's Digger could place its first room off the edge of a narrow region; room sizes are now capped to fit, and regions under 3×3 are skipped with a warning.
- **Chests no longer wear what they hold.** A container's starting items were auto-equipped like a creature's, so a chest holding a crown drew the crown on top of itself.
- **Spawn entries at `chance` 100 respect `min` and `max`.** They used to place exactly one, so biome `count` values and repeat picks did nothing and root entries like `rat: { chance: 100, min: 2, max: 4 }` spawned a single rat. Prototypes that relied on this will now get the counts they ask for.
- **`floor_plan` prototypes without `levels`.** Win conditions and random spawning now read the current floor's biome settings instead of the prototype's top-level ones.
- **Biome editor no longer corrupts actor decoration rows.** Editing one wrote a stray `entity` key next to `actor`; the stray keys in `data/biomes.json` are removed, and "Copy this biome" now says to paste into a prototype's `biomes.json`.

## [1.20b] 2026-10-24

### Added

- **Entity editor.** `editors/entity-editor.html` edits the floor dressing in `data/entities.json` (name, tile, tint, fill color, walk description and the attributes the engine reads on entities), with a renderer-accurate preview. It lists every actor `remains` and `decorations` row that uses the entity, so a rename doesn't silently break them.
- **Editor reference pickers.** Across the actor, item, personality and prototype editors, text fields that name an actor, state, sound, item, effect or prototype now drop down the names that exist (shared `editors/scripts/ref-fields.js`) and flag values that don't. Free labels like `trap_type`, `machine_id` and `use_verb` suggest the values already in use, and `stairway` is an up/down select.

- **Condition locks.** Any door or chest can take `unlock_conditions`, using the same conditions as a floor's `win_conditions`, and stays locked until they hold (re-locking if they stop). The new `killed:linked` opens it when every actor sharing its `machine_id` is dead, so a vault can open when its one guardian dies.
- **Potion of Detect Magic.** Senses whether items on the level and in your pack carry good or bad magic, shown as a blue or red eye beside them in the inventory and on the map wherever you can't see the item. Polarity comes from curses and enchantment, or the new `magic_polarity` attribute (`"good"` on the potion, scroll, staff and wand types; `"bad"` on harmful items and states).
- **Wand of Plenty, Wand of Polymorph, Staff of Tunneling, Whip.** New `spell_effect` keys `clone_target`, `polymorph_target` and `tunnel`, and a `lash` attack style that strikes a hostile creature up to `lash_range` tiles away in a straight line. `no_polymorph` keeps chain segments and illusions out of polymorph.
- **Potion of Life, Potion of Descent, Staff of Healing, Staff of Obstruction, Ring of Wisdom.** Life raises max health, heals fully and cures every condition. Descent's vapor opens temporary, shaded holes that drop whatever stands in them to the floor below, and the obstruction staff conjures green `crystal` that melts after 20 turns.
- **New effect keys.** `use_effect` takes `<stat>_max`, `"max"` and `remove_all_states`. `spell_effect` takes `target_effect` (stat changes on the target) and `fill`/`fill_radius` (flood an actor over open ground). Worn items take `recharge_multiplier`, gas takes `opens_floor`, and the `expire` behavior removes any temporary actor when its `lifetime` runs out.
- **More items.** Broadsword, banded and splint mail, javelins, incendiary darts, a potion of caustic gas, a potion of blindness (thrown, it bursts into blinding gas), a staff of haste other, a wand of invisibility, and the scroll of protection (now in the default data, not just the dungeon).
- **Discord.** A `discordant` state makes its holder and everyone else enemies regardless of faction, so it attacks the nearest creature and its allies turn on it. The new staff of discord applies it, and the scroll of discord now does too instead of confusing.
- **`burst_into` items.** An item with `burst_into` is used up where it lands and spawns that actor there, without an accuracy roll or damage: the incendiary dart bursts into fire. On a potion it names the gas the potion releases.
- **Gas potions release named gas actors.** Each gas potion names its gas with `burst_into` (`caustic_gas`, `poison_gas`, `confusion_gas`, `paralysis_gas` and so on, new in `actors.json`), so a gas has a fixed color and its effects live on the actor rather than borrowed from the potion's `use_effect`. Random-effect potions still build a generic cloud.
- **Scroll of Sanctuary.** Reading it lays `sacred_glyph` actors on the floor within 2 steps, and hostile creatures won't path, step or attack into them. It works through the incense `ward` attribute, which now takes `hostile: true` to repel every hostile creature instead of a list of types, and works on any actor, not just gas.
- **Bows and arrows.** A wielded `bow` turns a throw of the ammo it `launches` into a shot, as in Moria: (ammo damage + bow enchantment) × `launch_multiplier`, out to `launch_range`, with a `launch_accuracy` bonus. The new **f** key fires the first matching ammo in your pack, and launcher and ammo fields are in the item editor.
- **Text input window and weapon naming.** `inputManager.openTextInput()` opens a typing window with optional Submit/Cancel or custom buttons. Its first use: an identified weapon (a `nameable` type attribute) gets a **Name** action in its menu.

### Changed

- **The engine is ES modules.** Game pages load one `<script type="module" src="main.js">`, which imports the rest; engine.js's pure helpers moved to `core/util.js` and `core/pathfinding.js`. `window.engine` is now set for console debugging, and the tools/ generator checks load architect.js through `tools/load-architect.js`.
- **engine.js is split up.** Its classes now live in `engine/` (one file per class), and the big ones are spread across method-group files: `engine/actor/` (combat, states, items, movement…), `engine/dungeon-engine/`, `engine/entity-manager/` and `engine/render/`. The groups are installed on the class prototype (`core/mixin.js`), so calls like `actor.tryMove()` are unchanged.
- **interface.js is split up.** `InterfaceManager` now lives in `ui/`: `interface-manager.js` (boxes, text, markup) plus `panels`, `menus`, `aiming`, `throwing` and `spells`.
- **architect.js is split up.** `Architect` now lives in `architect/`: `architect.js` (map infrastructure, finalizing, serialization) plus `tiled`, `procedural`, `blobs`, `bridges`, `regions`, `spawning`, `brogue` and `palladian`. The generator golden output is byte-identical to before the split.
- **behaviors.js is split up.** `behaviors/behaviors.js` keeps `Personality`, `springTrapPayload` and the merged `BehaviorLibrary`; the behaviors themselves are in `ai`, `environment`, `ranged` and `special`.
- **Actor editor attribute groups.** Attributes are sorted into collapsible groups (Combat, Movement, Terrain, Doors & Locks, Mechanisms, Traps, Naming), each showing a count of set values and opening on load when it has any. The lock-conditions, switch, and trap settings now sit inside their groups, and dependent fields such as `lock_color` and `trap_type` stay hidden until their parent attribute is checked. `lock_color` gets a swatch picker of the named colors in `data/colors.json`, where a hex sorts the closest names first.
- **Polymorph pools and effect messages.** `polymorph_target` can name an actor id or type (or a list) to draw the new form from, or `{ "floors": "current" }` / a floor range to draw from that depth's spawn pool. Plenty, polymorph, tunneling and sanctuary take `effect_message` / `fail_message` to replace their built-in text.
- **Gear auto-ID thresholds are type attributes.** `id_blows` (weapon and armor, 20) and `id_turns` (ring, 1500) replace the hardcoded engine constants, which remain as fallbacks.
- **Blindness actually limits sight.** The `blinded` state now uses a new `vision_cap` state key (1 tile) instead of a -3 vision penalty, which did nothing next to a 25-tile vision range and a torch. On dark levels a blinded player also sees no light, so the adjacent tiles look as they would with no light source at all. While blind, other creatures go unnamed as when hallucinating, potions, scrolls, rings, wands and staffs show only as "potion", "scroll" and so on, and a new `cannot_read` state key stops you reading scrolls.

### Fixed

- **Web spray crashed.** `spray_web` used a line-of-sight callback outside the loop that declared it, so a spider throwing a web hit a ReferenceError.

## [1.19b] 2026-10-17

### Added

- **Per-actor `seeks` and `search_radius`.** An actor can set what `seek_item` picks up and how far it looks, overriding its personality, so actors sharing a personality can want different things. Both are in the actor editor's AI section.
- **Hunting by type.** `hunts` now takes a type as well as an id, and a list of either, so a beast with `hunts: "prey"` goes after deer and chickens. The actor editor's AI section has a Hunts list that warns when the personality has no `hunt` behavior.
- **Teleporters.** Step on a `teleporter` and you come out at the other one with the same `machine_id`, and monsters can use them too. Linked pads share a color, and auto-explore routes around them.
- **`patrol_route` behavior and `sentry` personality.** The actor picks a loop of spread-out room tiles near where it starts and walks it forever, breaking off to chase the player and returning to the route afterward. Tune it with `patrol_points` and `patrol_radius`.
- **Reflective actors bounce bolts.** A bolt that hits a `reflective` actor (the `metal_wall` has it) bounces off the struck face and travels on as far as it had come, up to three bounces, and the aiming line previews the bounce. A bolt that comes back can hit its caster, and a creature it crosses twice only takes the damage once.
- **Enchantable rings, and an identification countdown.** Rings now roll an enchantment like armor (and can spawn cursed), and identify after 1500 turns worn. An unidentified weapon, armor piece or ring's info panel says how many more blows or turns it needs.
- **Acid, and the scroll of protection.** An `acidic` actor takes a point of enchantment off any weapon that hits it and off one piece of armor it hits, unless the item is `protected`. The dungeon gains the splitting acid jelly (depths) and the weaker, non-splitting acid mound (upper floors), plus a scroll of protection that makes a weapon or wearable immune.
- **`jelly` actor type.** The pink jellies' sprite, slime attack, splitting and `jelly` personality now live on the type, so a prototype jelly needs only a name, tint and health. The `jelly` personality moved to the global library so the type works anywhere.
- **Treasure type.** A `treasure` item is banked on pickup rather than carried: its value goes onto a running total named by `tally_as` (or its own name), which the sidebar lists in place of Wealth and win conditions can check with `treasure`. Its pool is local to each prototype (`"pool": "prototype"`), so chest and grave drops now name `treasure` and give nothing where a prototype defines none; the mine wins on gold nugget plus thaler totals.
- **Incense.** Light it like a torch and it trails `incense_smoke`, which the undead won't enter and which burns them if it drifts over them. Drop it to keep a room clear until the resin runs out. The effect comes from a reusable `ward` attribute on gas actors that lists which actor types it repels or harms.
- **Big fires give off smoke.** A new `fire_smoke` cellular automata rule spawns a `smoke` cloud from any fire tile with at least three burning neighbors, and the smoke leaves anyone breathing it `choked`, sometimes losing a turn to coughing.
- **Wall-actor picker in the editors** — `wall_types` was engine-supported by every wall-building generator but unreachable except by hand-editing JSON. The Map generator section now lists actors of the `terrain` type with weight bars, warning when no plain `wall` entry is present (the pass that makes secret and pushable walls only rewrites walls of type `wall`).
- **Cellular generator options** — `probability`, `iterations`, and `connected` are now editable; the generator previously rendered no options at all. `probability` is sharply nonlinear, so the tooltip gives measured densities rather than leaving it to trial and error.
- **Biome-level `default_floor`** — a biome could already choose its wall actors but not the floor they stand on. It now sits between a floor override and the prototype value, with its own block on each biome card.
- **Blob areas can be any actor.** `lakes.types` took water, sewage or lava; it now takes any non-solid actor that paints a tile, so `quicksand` — a complete actor nothing could reach — works, and `types` accepts real weights (`[{type, weight}]`) alongside the old repeated-string pool. The three per-liquid spawn queues collapsed into one that carries its actor id, the way `wall_types` already did.
- **Sound player page (`editors/sound-player.html`)** — auditions every sound in the audio sprite as an individually named, clickable chip, with filter, volume, and rate/pitch sliders. The list is read from `data/sounds.json` rather than hand-maintained, so recompiling the sprite surfaces new sounds automatically.
- **Treasure chest** has a random "drops" attribute for loot, with a chance of a trap effect, extra logic for breaking vs a key (locks like a door). Locked and unlocked versions. Actor data is so long, can it be shortened with a container type?
- **An actor's info panel warns about states its attack inflicts.** Six actors carry an `apply_state` in their `collision_effect` and none of them said so; the panel now reads "Its attack can leave you bleeding," wording it from the state's name in `states.json`. The warning sits outside the `tactician` gate, and it's suppressed when the state couldn't land anyway — a `bloodless` player hears nothing about a bat's bite.
- **States can declare a visual effect.** A state now takes an `effect` naming anything in `data/effects.json`, the same one-field change actors and items already had; pac's `impervious` uses it, so the power pill pulses instead of only tinting. A state's effect outranks the actor's own and the actor's resumes when it lapses, so a flickering torch that catches fire reads as burning and goes back to flickering. It flickers around the state's `tint` rather than the actor's, since a state that sets both means the state colour to be the thing that pulses.
- **`data/animations.json` — animated sprites are data now.** Adding one was seven hardcoded lists across `engine.js` and the actor editor; it's now a PNG and a line of JSON, and the editor dropdowns build themselves from the file. That means prototypes could have their own specific animations too.
- **`default_floor` prototype setting** — the floor tile generators use, plus an optional tint, overridable per floor. Generated areas only.
- **Tile sprites honour a per-tile `tint`.** Lives in the serialized `floorMap`, so it survives floor transitions. Floor is the one layer where this is stable — lighting rewrites background and overlay tints each frame.
- **`collected:item_type` and `killed:actor_type` win conditions** — collect all items of type or kill all actors of type
- **Prototype-level `states.json`.** A prototype can now ship its own states, merged over `data/states.json` at load.
- **`melee_harmless` attribute** — the mirror of `melee_immune`, checked on the attacker: this actor cannot hurt anything in melee. Like `melee_immune` it is applied after the hit roll.
- **`rank_order` — capture hierarchies.** A prototype can now list actor ids from weakest to strongest for chess (or animal's chess) style piece hierarchy.
- **`suppresses_attribute` state property** — takes an attribute away for the duration, whether innate or granted by another state.
- **`melee_immune` attribute.**
- **`random_color` now works on any actor**, not just `color_locked` doors.
- **`Actor.hasInfoPanel()`** Actors with `description` `sentient` can spawn new info windows. See [docs/ACTORS.md](docs/ACTORS.md#what-earns-a-panel-actorhasinfopanel).
- **`Item.hasInfoPanel()`**
- **`InterfaceManager.growBoxOpen()` — a reusable box-open animation.** A few quick frames of an empty border expanding from an origin tile to the box's final rect.
- `placeBoxAwayFromPlayer` takes an `avoid` point.

### Changed

- **Plate armor gives 12 defense, up from 10,** to make room for banded (9) and splint (10) mail above chainmail's 8.
- **Turret arrows deal 6 damage, down from 10.** The bow work added a second `arrow` item that silently replaced the turret's; the two are now one entry.
- **Spikes and arrows can be recovered.** Ammo can declare a `break_chance`, rolled when it hits; otherwise it drops beside the target. Spikes break 20% of the time, where before every spike that hit shattered.
- **Corner blocking is an actor attribute.** Diagonal moves are now blocked only by solid actors with `blocks_diagonal`, which the `terrain` and `doorway` types supply. Before, every solid actor blocked them, so you can now step diagonally past a creature, chest or lever. Monster melee obeys the same rule, so nothing can bite round a wall corner, while bolts and thrown items still can.
- **Single-prototype entries moved out of `data/`.** `pink_jelly`, `small_pink_jelly` and the `jelly` personality now live in `hallucination_test`, `pitchblende_wall` and `uranium_nugget` in `mine`, and `shield` in `labyrinth`, the only prototypes that use them. The unused `misiricorde` is gone, and the unused `phantom_hound` now spawns in the `depths` biome.
- **New actor types: `gas`, `liquid`, `trap`, `doorway`, `container` and `switch`.** Clouds, pools, traps, doors, chests and levers now inherit their shared attributes instead of repeating them, and attributes that only restated their type were dropped. Every entry resolves exactly as before. Random trap placement and the editors' switch and blob pickers now read through types.
- **The item editor builds new items from types, not hardcoded templates.** "New from template" pasted a full copy of a type's attributes into every item; it now declares `type` and inherits, so a new ring is four lines instead of fifteen. The copies had already drifted — the ring and staff starters still said `random_color` and `[color] ring` after `types.json` moved to `random_material` and `[material] ring`. The dropdown is filled from `types.json`, so `illuminator` and `quest` are offered for the first time.
- **Scenery actors declare `"type": "terrain"`.** `tree`, `hedge`, `statue`, `pitchblende_wall`, `fortification`, and `pushable_wall` were terrain in everything but name, which left no reliable way to ask "can this be a wall?" — `wall` itself never declared `solid`, relying on the constructor default. Two deliberate consequences: a statue now stops a bolt, and a smashed pushable wall leaves rubble.
- **Message anonymizing while hallucinating.** Actors and floor items read as "something" in the message log during hallucinations.
- **Hallucination scrambles floor items, not just actors.**
- **The effects editor is more accutate**
- **`effect` is the one way to name a visual effect.** standardized adding an effect to actors and items
- **Mouse: hover reads, click acts.** Hovering a visible actor opens its info panel. `Tab` + `Enter` is the keyboard route to info windows for selected actors.
- **The hover panel waits, then grows in.** The pointer must rest on an actor for `HOVER_INFO_DELAY` (260ms) before its panel opens, so sweeping across a crowded room opens nothing and moving on cancels the pending open.
- `showActorInfo` gains a `sticky` option separating the two routes: the keyboard panel takes the active box and holds, while hover must not steal it or claim it can be closed with a key. So the hover panel omits the "Esc to close" footer.
- `actorAtClick` is now `actorAtPointer`, since hover is its main caller.
- Clicking a two-tile actor's head tile attacks it instead of trying to path through it.

### Fixed

- **Canvas fits small screens.** The game canvas now shrinks to the width of a narrow screen instead of overflowing it, keeping its proportions and full resolution.
- **Read/quaff/jam menu icons.** The item tile in these menus no longer covers the first letter of the item name; the rows now use the same spacing as the other item menus.
- **Hunters and scavengers have to see items to want them.** Item hunting and `seek_item` found items through walls, and `hunt` ignored the actor's vision range, always using 10. Both now use the same sight test as hunting actors.
- **Monsters no longer walk into lava.** Their pathfinding, and the direct step it falls back on when no path exists, only checked for floor and walls, so a chase could run straight through lava or fire. All monster movement now goes around any hazard the mover isn't immune to, and the player's auto-explore and walk paths honor `fireproof`, which they had been checking under the wrong name (`fire_immune`).
- **Gas no longer shows through the fog.** A new actor's sprite stayed visible until the next lighting pass, and spawns that neither light nor shade (sewer gas, spores) never trigger one, so gas bubbling up in a remembered room was drawn there. New sprites now follow the same out-of-sight rule as the lighting pass.
- **The mine spawns its ball of thread.** Its `random_items` asked for `ball_of_thread`, which doesn't exist, instead of `thread`.
- **Clouds are no longer solid.** `cloud` never declared `solid: false`, so it took the actor default and blocked movement, unlike every other gas; it now inherits `solid: false` from the `gas` type.
- **Every potion and food is swallowed.** `use_sound: swallow` now comes from the `potion` and `food` types, replacing the heal and pickup sounds a few used and the `tone1` fallback on the arena potions.
- **Dropped torches burn down.** A lit torch on the floor gave light forever without spending fuel, because only carried items ticked. Burning floor items now tick once per round and burn out where they lie.
- **Dark levels draw fewer sprites.** Darkness and light-color overlays at alpha 0 are now hidden instead of left transparent, as are floor, background and light-color sprites under a solid darkness block, so Pixi stops transforming thousands of sprites that draw nothing every frame.
- **`cellular_transform` settles.** A tile that fails its neighbor check skips the check until a new actor spawns next to it, so shallow liquid stops recounting its neighbors every turn after the level-load pass.
- **The actor position map no longer rebuilds every turn.** `getActorsAt` threw its whole map away at the start of every actor's turn, so on the sewer level each liquid tile and gas puff rescanned every actor. Positions are now accessors that keep the map current on every move, add, remove and death.
- **Liquid color mixing is cheaper on dark levels.** Any spawn or death (every sewer gas puff) used to throw away the liquid position cache and force a full actor rescan; now only liquids do. Mixing also skips tiles the player can't see and resumes when they come into view.
- **Gas no longer burns by default.** `cloud`, `mist` and `spore` are now non-flammable, so smoke and potion clouds can't carry fire across bare ground; `sewer_gas` stays fuel. A potion can opt in with `cloud_flammable: true` and a gas trap with `trap_spawn_flammable: true`, and the mist a cloud thins into inherits its flammability.
- **Gas no longer fills wall tiles.** Walls are actors on a floor tile, so clouds and mist spawned inside them; `spawnActor` now refuses gas on solid terrain, and a spreading cloud stops each ray at the first wall instead of leaping past it.
- **Innate states no longer tint actors.** The `flies` attribute grants a permanent `flying` state, and once state tints moved to a blend that actually shows through, every flying actor got pulled 70% toward that state's cyan. Tinting is now skipped for states granted as part of what an actor is, while conditions that merely lack a timer, like `stuck` and `starving`, still tint.
- **`opaque: true` did nothing on a walkable actor.** Sight was keyed off `solid`, so tall mushrooms — deliberately `solid: false` so you can walk into and crush them — never blocked line of sight or light despite declaring they should. Opacity and solidity are now independent via `getSightBlockerAt`, and AI vision honors the same cover.
- **The cellular generator left no floor under its walls.** Every other generator paints a floor tile beneath a wall actor — the engine assumes it — but cellular queued the wall and skipped the floor, so its wall cells read as void. Invisible behind an opaque `wall`, obvious behind a `tree`, whose base tile lets the ground show through.
- **Collapsible sub-sections closed when you edited something inside them.** The open-state listener also fired as `render()` tore the old node down, writing "closed" over the state the rebuilt node had just read. It now ignores toggles from detached nodes.
- **Lake types read as blank rows in the editor.** The new weighted picker understood only the `[{type, weight}]` form, so an authored pool like `["water","sewage","sewage","water"]` rendered as four empty rows at 100% each. It now collapses a repeated-id pool the same way the engine does — sewer reads as water 50% / sewage 50%.
- **Adding a type swamped the existing weights.** New rows were added at a fixed weight of 100, which is only sensible when the table already uses that scale. On a converted pool — sewer's water/sewage normalizes to 2 and 2 — a new entry landed at 96% and pushed the others to 2%. New rows now join at the average of the existing weights, so they arrive as equal peers whatever scale the table is on.
- **Weight spinners stopped responding after a click or two.** Every keystroke in a weight field rebuilt the whole table, destroying the `<input>` being typed into — so a held increment arrow fired once and then had nothing to fire on until you clicked away and back. Typing a weight now moves the bars in place; only adding, removing or retyping a row rebuilds. Affected `roomWeights` and `sanctumShapes` as well as the new pickers.
- **`docs/SOUNDS.md` had drifted from the sprite.** It claimed 35 sounds against an actual 37, omitted `torch` and `extinguish` entirely, and listed `lock` as never played when it is the unlock/reveal success sound in three places. The table now matches `data/sounds.json` exactly.
- **`default_floor` was listed as an unrecognized prototype key.** It was missing from the prototype editor's known-keys set, so the Advanced section reported it as unhandled even though the editor has edited it all along.
- **Secret doors could open onto solid rock, or stand next to an ordinary door.** Neither of the generator's two secret-door passes checked that the far side of the wall was open — one scanned 2-3 tiles past it and cut the door at distance 1, the other tested a floor map that is painted under walls and off-map cells alike. Across 560 generated maps this produced 151 unusable doors and 290 sited beside a visible one; both are now zero.

- **The actor editor and the engine disagreed about a missing `sideOffset`.** The editor read it as `{dx: 0, dy: 0}` and the engine as `{dx: 1, dy: 0}`, so a side tile previewed over the base tile but rendered a square to its right. The editor now shares the engine's default and writes the offset for any actor with a side slot, rather than dropping a deliberate zero and letting the default shift it.
- **cleanup related to the old portal actor** that let one prototype load another
- **Bumping a hostile actor printed its attack template raw.**
- **The effects editor no longer corrupts effects it opens.**
- **An item with `rippleTint` rendered flat.** `Actor` honoured both legacy tint booleans but `Item` only handled `flickerTint`, while the item editor happily displayed "Ripple" for the value the engine ignored. Both now share one `resolveEntityEffect`.
- **Removed a dead `flickerTint` from pac's `impervious` state.** States read `tint` but never an effect, so it had never done anything. Making states able to declare an effect is noted in [docs/IDEAS.md](docs/IDEAS.md).
- **Pac only eats ghosts while powered up.**
- **Combat forecasts account for the melee gate.** `predictCombat` read damage without checking whether the blow could land at all, so the info panel quoted hits-to-kill for a target the attacker could never hurt. It now reports `noDamage` for `melee_immune`, `melee_harmless` and rank mismatches.
- **State tints now show on bright levels.** `getStateTint()` was only ever read by the darkness lighting pass, so on a `darkness: false` prototype a state's `tint` coloured its sidebar entry while the actor on the map stayed unchanged.
- **State tints mix by interpolation instead of multiplying.** Multiply was right for light but not a state colour on a tinted actor.
- **`pickup_effect` handles `apply_state`.** It previously treated every key as a number to add, so `"apply_state": "foo"` computed `0 + "foo"` and set a garbage attribute instead of applying the state. Now routed through `applyAuthoredState`, matching `use_effect`.
- **`random_items` no longer stacks a batch onto one tile.** The count loop re-queried available tiles each iteration and `getAvailableTiles` only excludes actor-occupied tiles, so a 50-item spawn could pile several items invisibly on the same spot.

## [1.18b] 2026-08-30

### Added

- The Search action!
- **Monsters chase you between floors.** segmented creatures are excluded, since their parts are joined by live object references that can't cross a floor. See [docs/ACTORS.md](docs/ACTORS.md#level-transitions) and [docs/SAVING.md](docs/SAVING.md#entities-in-transit-between-floors).
- `hidden` attribute (different from `visible`)
- **Floor decorations** — a biome can scatter floor dressing across its floors with a `decorations` block: `{ entity | actor, pattern, density, min, max, freq, region? }`, the first generation-time use of `data/entities.json`. See [docs/BIOMES.md](docs/BIOMES.md#decorations).
- **decorations (floor scatter)** section in the biome editor, with an entity dropdown fed from `data/entities.json` and a pattern picker.
- `applyTilePattern` gains three extensions: neighbour tests on `tileContext` (`count4`/`count8`/`any4`/`any8`, taking a `(ctx, x, y)` predicate — the same shape as a rule's `when`); `options.bounds` to restrict the sweep to a sub-rectangle; and `options.collect` to return the matched cells (as an array, or a `Set` of `"x,y"`) instead of a paint count. See [docs/TILE_PATTERNS.md](docs/TILE_PATTERNS.md).
- **Graves you dig up.** A walkable, sediment-shaped `grave` actor that a mattock opens in one dig action, leaving a `hole` and rolling a skull, a nugget, a random weapon, a random ring or nothing — all declared in data, so the engine has no idea graves exist. See [docs/ACTORS.md](docs/ACTORS.md#diggable-walkable-actors).
- **A `Dig` verb for mining tools.** Bumping a wall can only reach a *solid* actor, leaving walkable `breakable`s unreachable; a `mining` item with `use_verb: "Dig"` now offers an inventory action that prompts for any one adjacent tile, or the one you're standing on.
- `applyCollisionEffects(target, withItem?)` takes an optional tool, so an item can be wielded straight from the pack — which is what lets an unequipped mattock dig, while equipping still governs bump-mining and attacks.
- **`drops` — a weighted loot table any actor can use.** One `{ item, weight }` alternative wins, an entry with no `item` is the "nothing" outcome, and `item` resolves as an item id, an item *type* (`"weapon"`) or an entity id (`"skull"`) — filling the gap between `remains` and `lode`. See [docs/ACTORS.md](docs/ACTORS.md#death).
- **`pedestal` can be painted in Tiled.** It gains `paint_tile: WHITE_DOOR_TOP` (tile 371) — its own base tile, so what you paint is what you see. No engine change: `getActorWildcardType` already turns any actor's `paint_tile` into a wildcard.
- **Every map generator can now be painted as a wildcard region.** Six had no marker tile: `dungeon` (197 `BOX_VERTICAL_HORIZONTAL`), `uniform` (142 `BLACK_SQUARE`), `rogue` (36 `NUMBER_SIGN`), `divided_maze` (232 `CROSS`), `icey_maze` (43 `ASTERISK`) and `arena` (44 `PLUS_SIGN`) — so the main generator, in particular, could be a whole floor but not one feature of one. Each fills the cells it leaves solid with walls honoring `wall_types`, so a painted region has its own boundary; the pre-existing `maze` (210) keeps its wall-less behaviour so no authored map changes. Regions too small for their generator degrade to walled open floor with a warning instead of throwing, which previously would have taken `loadFloor` down. `cave` (10) and `maze` (210) already covered `cellular` and `eller_maze` under older names. See [docs/MAP.md](docs/MAP.md#wildcard-tiles-generative-fills).
- **Actor info panels.** Clicking a visible actor now describes it instead of walking there; `Tab` then the confirm key (`Enter`) is the keyboard route, and `Esc` closes it. Modelled on Brogue's `monsterDetails`: name, description, a traits sentence, and — for a `tactician` — a two-sided combat forecast ("You have a 49% chance to hit it, and could defeat it in 5 hits"). Travel to a monster's tile is still reachable via `Tab` + `(x)plore`, so nothing was taken away. See [docs/ACTORS.md](docs/ACTORS.md#info-panel).
- **`data/attribute-info.json`** — maps an actor attribute to the phrase the info panel uses for it. An attribute is described *only* if listed, so engine plumbing stays invisible and a new attribute reveals nothing until someone words it; a string covers the truthy case, an object (`{"true":…,"false":…}`) can also speak for the falsy one, which is how "does not burn" gets said. Adding a trait needs no engine change.
- **`tactician` attribute** gates the combat forecast on the *viewing* actor, so it can be granted or lost mid-run rather than being fixed per prototype. Set on `player` by default.
- **`Actor.predictCombat(defender)`** — hit chance, damage, and hits-to-kill in either direction, computed without rolling or mutating anything. Mirrors the live pipeline (base → critical → backstab → strength → enchantment) and reports the random multipliers rather than sampling them, so the panel can say "5 hits, 3 with a lucky strike". Reads the current world, so an unaware monster shows its backstab figure and that figure changes when it notices you.

### Changed

- **Description fields are standardized on attributes.** `description`, `use_description`, `effect_description` and `collision_description` are now listed in `Item.DESCRIPTION_FIELDS` and bridged in from root level if authored there, matching how `Actor` has always treated its own set; an explicit attribute wins over a root-level value of the same name. No data file needed editing. Each field answers a distinct question and they stay separate on purpose — see the new [Description fields](docs/ITEMS.md#description-fields) section, which is the reference for the forthcoming item/actor info windows.
- **Space waits, `z` zaps.** Play/pause only ever meant anything in a zero-player prototype, so it no longer holds the space bar outright: space is bound to `wait` in the `actions` block, and reverts to play/pause when there is no living player to act for — the two share a key because a given prototype only ever wants one of them. That frees `z` (previously a second `wait` binding alongside `.` and Numpad5) for a new `zap` action, which opens the staff/wand picker, or aims straight away when you carry exactly one — the same shortcut `dig` uses. No data change was needed: the `staff` and `wand` types already declared `use_verb: "Zap"`, so `zap` filters the pack by verb and any item declaring that verb is offered. `toggle_pause` remains a bindable action for a prototype that wants pause on its own key. See [docs/ITEMS.md](docs/ITEMS.md#charged-items-staffs).
- **The `brogue` map generator is now `dungeon`.** It was named after Brogue's architect while being studied, and has long since diverged. `brogue` still works as a silent alias in the dispatch, so prototypes outside this repo keep loading. The `dungeon` *wildcard region* type was renamed `digger_region` (it wraps ROT.js's Digger) to free the word — its tile IDs 9/16/152 are unchanged, so no authored `.tmj` needed editing. All 17 `_brogue*` helpers were renamed too: 14 private ones to `_dungeon*`, and the 3 with callers in other generators de-prefixed to `_finalizeMap`, `_makeRoomRecord` and `_makeCavernShape`. No behaviour change — verified with a seeded golden-map diff (`tools/generator-golden.js`). See [docs/GENERATOR_ROADMAP.md](docs/GENERATOR_ROADMAP.md).
- **Biomes are now optional on a multi-level prototype.** The prototype editor's *Floor plan* is renamed **Biome plan** and gains the standard section toggle; switching it off drops `floor_plan` so every floor uses the prototype defaults — already a supported engine mode, since `resolveBiome` returns `{}` and `getFloorConfig` falls through.
- **Editor constants that name engine vocabulary are shared, not duplicated.** `CATEGORY_KEYS`, `GEN_TYPES` and `DECORATION_PATTERNS` moved out of `proto-state.js`/`biome-state.js` into `editors/scripts/editor-constants.js`, loaded first by both editors, with each list pointing at the `data/` or `engine.js` counterpart it must not drift from.
- **`Cancel` attribute lets states cancel one another out.**
- **States can lose a turn at random, entirely from data.** `skip_turn_chance` gains `skip_turn_message`, `skip_turn_sound`, `skip_turn_spawn` and `skip_turn_effect`, so a state describes its own lost round. Nausea's retch-and-spawn-vomit case was hardcoded in `Actor.act()`; it now lives in `states.json`.
- `Actor.applyStatEffect()` is shared by state per-turn effects and one-off state events, so neither path can skip the death check. `findStateWithProperty()` replaces `getStatePropertyValue()`, returning the winning state rather than just its number so the caller can read the rest of its data.
- `isIncapacitated()` and the new `isConfused()` replace scattered raw `hasStateProperty('skip_turn')` / `('random_movement')` checks across `engine.js`, `input.js` and `behaviors.js` — the same concept had been spelled four different ways. `isMindState()`'s seven-term boolean chain is now the `Actor.MIND_STATE_PROPERTIES` list.
- `RenderSystem.applyViewportCulling()` replaces two near-verbatim viewport-culling blocks in `Actor.updateSpritePositions` and `updateEntityVisibility`.
- **Mining messages come from the target, not the engine.** The five progress strings were all about stone, so a target can now override them with a `mine_messages` map keyed by progress band (`"25"`/`"50"`/`"75"`/`"100"`), resolving `[tool_name]`. `dig_fail_message` and `dig_chance` are authorable on the target too.
- `drop_message` replaces the hardcoded "falls from the rubble!" on `lode` drops, defaulting to that same string, so one attribute narrates both drop paths.
- **Docs: explain data type options, don't enumerate the data.** some docs grooming, need to do more
- `generateCollapsingFloors`, `generateAbyssAt` and `generatePalladianAt` now use `applyTilePattern` in collect mode instead of hand-rolled nested loops — taking the method from one caller to four.
- a *lot* of changes to the ~~brogue~~dungeon-style generator to try to get good secret door placement

### Removed

- **Removed the `abyss` wildcard (tile 218).** Painting a region to get a hole was the roundabout way to do it: leaving the floor layer unpainted already makes a void, exactly where you outline it, with no randomness. The wildcard instead scattered blobs over a random 4–45% of the painted region, which is a different thing and not what the tile implied. No map used it. The `abyss` **option** on `map_generator` — the one `depths`, `infernal`, `caves` and `sewer` actually use for random chasms — is unaffected.

### Fixed

- **Damage scaling rounded inconsistently once shared between call sites.** Extracting `Actor.scaleDamage` so `applyCollisionEffects` and `predictCombat` cannot drift exposed that `Math.round` breaks halves toward +Infinity: scaling a positive magnitude turned 0.5 into 1 where the old negative-delta path produced 0 — a real off-by-one on odd damage at low strength (the player's `strength: 5` halves every figure). `scaleDamage` now rounds as the live path always did; verified identical across 7,200 damage/strength/enchantment combinations.
- **Two description fields were authored but unreadable.** `Item`'s constructor extracts a fixed list of root-level keys and silently drops the rest, so the `effect_description` on 34 potions resolved to nothing — and `Actor`'s root-to-attribute bridge omitted `description`, so the text on 23 actors was equally unreachable. Neither was visibly broken: the only item referencing the `[effect_description]` token is `mystery_potion`, which gets its copy from `templateVars` via `random_effect`, and nothing read actor descriptions at all. Both now bridge into attributes and are readable via `Item.getEffectDescription()` and `Actor.getDescription()`. As a side effect `use_description` is now stored as an attribute rather than a bare property, so it survives save/load, which it previously did not.
- `docs/TILED_KEY.md` listed `collapsing_floor` as tile 47; it is 26. Its generator table also still had two rows called "Dungeon" after the rename — tile 16 is the `digger_region` wildcard.
- **The biome editor only offered 5 of the engine's 11 map generators.** `GEN_TYPES` listed `brogue`, `digger`, `arena`, `infernal` and `palladian`, leaving `cellular`, `uniform`, `rogue`, `divided_maze`, `icey_maze` and `eller_maze` unpickable — including `cellular`, which `prototypes/mine` actually uses, so a designer could load a biome the editor couldn't represent. All eleven are now listed, ordered by capability, and the generator table in [docs/PROTOTYPE.md](docs/PROTOTYPE.md) marks which build walls and rooms: six of them carve floor only and support no walls, doors, torches or room regions.
- **`food` was missing from the editors' item-category list and from the dungeon's spawn tables.** `CATEGORY_KEYS` now matches the `domain: "item"` types in `data/types.json`, and food is in the dungeon's `item_catalog` plus all three biomes, so it drops throughout instead of only from floor 1's hand-placed override.
- **Editor number fields ignored their own bounds.** `fieldRow` accepted `min`/`max`/`step` but never set them on the input, so all 25 number fields in the biome and prototype editors were unbounded and a `min_depth` of 0 saved cleanly; depth and floor fields now clamp to 1, counts and sizes to 0 or 1, with `intercept` and `slope` left unbounded as signed ramp coefficients.
- **Plain entities were silently dropped on save/load and on floor revisit.** `Entity.serialize()` emitted no type discriminator, so `deserializeEntities()` matched neither `isActor` nor `isItem` and discarded dug rubble, blood and slime whenever you left a floor and came back; entities now serialize an `isEntity` flag and restore through `spawnEntity`. (`liquid_track`, which has no `entities.json` entry, is still dropped.)
- `fungus.cluster` was read by the engine but never forwarded by `resolveBiome`, so a biome had no way to turn fungus clustering off.
- generic keys are no longer consumed by walking through unlocked doors
- epistemology and visibility of submerged actors is improved
- **`escape_chance` was read from the wrong states.**
- **A dropped item was hidden underneath floor dressing.** Items on dry land rendered below any entity carrying a tile, so loot landing on rubble, moss, a skull or a dug-out hole vanished under it; items now render at `ITEM_Z` (7), above the dressing and still below actors.

## [1.17b] 2026-08-23

### Added

- `MapManager.applyTilePattern(layer, rules, options)` — paints a tile pattern onto a layer by evaluating an ordered `{ when, paint }` rule list at every cell, first match winning. `addBaseAndShadows` is now three rules over it instead of hand-rolled nested loops. See [docs/TILE_PATTERNS.md](docs/TILE_PATTERNS.md).
- Void tile ids live in `globalVars` (`VOID_FILL`/`VOID_SHADE`/`VOID_DIAGONAL`, plus the `VOID_TILE_IDS` recognition set), so an abyss can be restyled from one place instead of five scattered literals.
- Actor **types** — reusable bundles of actor defaults, inherited with `"type": "beast"`. Defaults in `data/types.json`, per-prototype overrides in `prototypes/<name>/types.json`, resolved in `Prototype.getActorData()`. Ships `beast`, `undead`, `humanoid`, `terrain`. The actor's own keys win; `attributes`/`stats`/`collision_effect` merge one level deep, `null` unsets. See [docs/TYPES.md](docs/TYPES.md).
- Type dropdown in the actor editor, showing what the selected type contributes.
- documentation for architect.js' applyTilePattern method
- experimenting with a superheated state for non-flammable actors
- states can grant attributes now
- the tab (default key) to cycle interaction from explore walk targets has been extended to throwing and staffs/wands
- return now commits to a target for both walking and throwing/spells- states can grant attributes now

### Changed

- `applyState()` works on **any** actor now — a tree can burn, a boulder can get stuck.  New `applyCreatureState()` for callers that mean "affect a creature."
- A prototype's `actors.json` **supplements** the base actor instead of replacing it, so an override states only what it changes. **Behavior change:** six overrides that omitted keys their base declares now inherit them — `arena/player` and `labyrinth/player` gain `sentient`. Use `null` to unset deliberately.
- 25 actors converted to types, cutting 57 lines from `actors.json`.
- All random word lists consolidated into `data/words.json`.
- Dropped the vestigial `sighted` attribute from the actor editor.
- refactored addBaseAndShadows() away from old hardcoded tile id's that prevented tinting backgrounds and re-included background layer in the lighting pass
- The weapon tile that flashes during an attack now points at the actor being hit, mirroring horizontally, vertically, or both for a diagonal.
- Type based state immunity tweaks.
- The keybindings screen's private key-name formatter moved to `InputManager.formatKeyName()` and is shared.
- Prototype editor's Advanced section listed `floors`, `floor_plan` and `biomes` as unrecognized keys it couldn't edit, even though the Floor plan section manages them — `KNOWN_TOP_KEYS` was never updated when biomes landed. The dungeon was the visible case.
- Fixed tab targeting offered water, lava, fire, gas clouds and **hidden traps** as travel destinations.
- A floor's up and down stairways could generate right next to each other, making the floor skippable in a step. `pickStairwayTile` now prefers tiles at least `STAIRWAY_MIN_SEPARATION` (8) tiles from the already-placed stairway.
- burning state damage per turn added
- swapped out the braziers that flank generated stairways with an adjusted torch actor, now called wall_torch
- Don't need to force render top on liquids any more to get the wading effect, removed the render attributes on them.
- Removed the old unused drain actor.
- tweaks to lighting and fov
- can't push a pushable actor into a stairway now
- zebra striped lists extended to help window keys

### Fixed

- tinting background layers, see changed
- fixed stairways generating on the lip of abysses.
- The `caves` biome rooms mostly failed to place due to size, resized.
- Fixed burning actors stepping into water not extinguishing.
- Fixed actors falling twice in collapsable floors and pushable actors not triggering collapse.
- `apply_state_radius` counted immune creatures in its "N creatures are affected" message.
- `docs/ACTORS.md` claimed actors are `flammable` by default; the engine defaults it to `false`.
- an attempt to fix an intermittent bridge box-drawing tile bug, needs testing

## [1.16b] 2026-08-10

### Added

- "Infrastructure sight" folded into magic mapping
- degrading/breaking items (mattock is the test case)
- new "palladian" map generator for boss/artifact areas
- Biome editor (`editors/biome-editor.html`) and a shared biome library. Biomes are now data files like actors and items: defaults in `data/biomes.json`, per-prototype additions/overrides in `prototypes/<name>/biomes.json`. `prototype.json` only names them in its `floor_plan`. See [docs/BIOMES.md](docs/BIOMES.md).
- `data/prototypes.json`, an index of the prototype folders. Static HTTP can't list a directory, so the editors read it to fill their prototype dropdowns — previously four editors each carried a hardcoded list, all of them out of date. Add a line here when you add a prototype.

### Fixed

- Exploration (map memory) is no longer lost when you revisit a floor
- Item colors are named in text feedback
- `treasure_room` now reads the resolved floor mechanics, so a biome or floor override can set its own rate — previously only the prototype-level value applied. **Behavior change:** in the dungeon this lowers the treasure-room chance on 18 of 26 floors (caves 40%→10%, depths 40%→20%), which is what those biomes always intended. Floors 1 and 26 keep 40% via explicit overrides, and `infernal` inherits the root 40%.
- Burnout no longer fires on items that aren't burning
- Health showed decimals while starving

### Changed

- Moved biome editing to its own devoted editor, just apply them in the floorplan section of prototype-editor
- Torch fuel amount can be set from item data, which sets a precedent for other timed consumable items.
- "walk_description" attribute is extended to Actors as well as Entities

## [1.15b] 2026-07-22

### Added

- **Biomes (depth-ramping)**: a multi-floor prototype can now define a `biome` — a themed bundle of depth-ranged spawn/item/hazard catalogs — and assign it to floor ranges via `floor_plan`.
- **Drink-at-self potions**: a new `use_at_self` item attribute lets a potion that normally only does something when thrown (e.g. the potion of incineration) be drunk anyway — it triggers its own break/explosion effect on the drinker's tile.

### Changed

- **Prototype editor cleanup sweep**: a pass over the whole prototype editor to cut clutter and make implicit settings implicit.

### Fixed

- More corridors
- Better room distribution

## [1.14b] 2026-07-14

### Added

- A new **Tab** key (`cycle_target`) cycles through reachable points of interest — ground items and important actors (doors, stairways, gateways, and any actor with a personality) — previewing the path to each; pressing (x)plore then travels there.
- **Random fungus + spore clouds**: an opt-in `fungus` generation block (`{ min, max, tall_chance? }`, per prototype or per floor) scatters clustered fungus patches, each with a random name (from `fungi_types.json`) and color. Short `fungus` is walkable and glowing; walking onto it crushes it and puffs out a small spore cloud tinted to match, applying a random, usually-beneficial potion-style effect. `tall_fungus` is a solid, flammable, sight-blocking cluster. Enabled on every non-infernal dungeon floor.
- **`crushable` actor attribute**: a general "destroyed when an actor walks onto it" attribute for non-solid actors, decoupled from the separate `spore_release` add-on (which makes a crushed actor also release a spore cloud).

### Fixed

- **Ascend-to-win on single-level prototypes**: a prototype can now be won by walking *onto* an up-stairway that a `win_conditions` unlock opened (e.g. wear the crown → the sealed stairs open → step onto them to win), a clean two-step flow distinct from the dungeon's bump-the-sealed-exit escape.
- **Named bump message**: bumping a solid actor now reads "You bump into the wall." / "You bump into mushrooms." using the actor's own name, instead of always saying "a wall" (and no longer doubles up the generic message).

## [1.13b] 2026-07-02

### Added

- **Goblin ambushers + reach weapons**: a new `goblin_spearman` actor (with the `goblin_ambusher` personality) lies in wait just inside a room beside its entryway and only springs when the player comes into view — otherwise it seeks out the nearest ambush spot rather than wandering.
- **Opt-in auto-wear on pickup**: a new `auto_wear` item attribute makes specific wearables (e.g. the `crown`) equip automatically when picked up, while everything else stays manual.
- **`render_layer` actor attribute**: an actor can declare `render_layer: "bottom"` (or `"top"`) to control how its sprite stack orders against other actors sharing its tile, instead of relying on sprite insertion order.

### Fixed

- **Fire trap instant-kill**: stepping on a fire trap could instantly kill a full-health player instead of dealing ~8 damage. Two separate causes: fire damage now caps at once per victim per turn (overlapping/spawning/adjacent fires can no longer stack many 8-damage hits in a single turn), and — the actual killer — the `ignites` spawn logic no longer instantly incinerates living creatures (actors with a health stat) as if they were flammable scenery; creatures burn for damage over time, only inert flammables (trees, webs, bridges) are consumed into fire. Fire also dedupes to one actor per tile.
- **Flying actors & ground hazards**: a flying actor hovering over a collapsible floor no longer collapses it
- **Dart turret only fired once and couldn't be attacked**
- **Monsters ignoring or freezing near the player**: melee monsters (goblins, rats, jackals, etc.) now retaliate against an attacker they can't currently see (added the `defend_self` behavior to the melee personalities), instead of only chasing by line-of-sight.
- **Hallucination/confusion cleared on level change**: falling or taking stairs to another floor while hallucinating (or confused) no longer drops the full-scene visual effect.

## [1.12b] 2026-06-16

### Added

- **Spider web attack**: the spider's new `web_spinner` personality sprays a cone of webs at the player from range (via the data-driven `spray_web` behavior, tunable range/arc/cooldown/min-distance), then closes in to bite. Webs are non-solid, flammable obstacles that apply the `stuck` state on contact; you roll each turn to break free, and a web tears away when you do (new `consume_on_escape` attribute) — so a patch is something you chew through, not a permanent carpet. Fire also clears webs.
- **Stuck on non-solid hazards**: non-solid actors with a `collision_effect` (stat damage and/or `apply_state`) now apply it when an actor *walks onto* their tile, not just on a melee bump — previously only `cloud`/`mist`/`sewer_gas` qualified. This is what makes webs and quicksand actually stick you; `consume_on_escape` separates consumable stickers (webs tear) from permanent terrain (quicksand stays).
- **Quicksand**: a non-solid deep-liquid hazard that holds actors with the `stuck` state, strips/drifts dropped items, and mixes color with adjacent liquids. Unlike webs it persists — you struggle out tile by tile.
- **`flies` attribute**: a boolean attribute (selectable in the actor editor) granting the permanent `flying` state at spawn, so designers mark a flyer where they'd look for it instead of hand-adding an innate state. Existing flyers (bat, crow, clouds, mist, steam, sewer gas) migrated from `innate_states: ["flying"]`. The editor's Innate States control is now a dropdown of defined states instead of free text.
- **Colorful canvas text UI**: inline `[c=#RRGGBB]…[/c]` color spans let a single line mix colors (e.g. the reddish-purple "Cursed" label), plus zebra-striped lists, amber accents on item stat sub-lines, and colored thermometer/stat bars.

## [1.11b] 2026-06-12

### Added

- **Prototype win screen**: a prototype can declare a top-level `win_state` (distinct from per-floor `win_conditions`) that ends the game when met. The win screen fills the canvas with white full-block tiles running the new `gradient_wave` color-cycle effect (horizontal red/gold/blue bands scrolling upward) and writes the completion message in letter tiles over it. Terminal — input and turns lock. Demoed on the **Combat Arena** (`arena.html`): defeat the Minotaur to win. Designed to display tracked stats (kills, gold, etc.) on the screen later.
- **Reusable `gradient_wave` effect**: a new data-driven effect primitive (in `effects.js` + `data/effects.json`) that tints sprites with scrolling horizontal color bands from an arbitrary `colors` palette (cycled as a ring). Available to any prototype or actor like the other named effects.
- **Roguelike amulet-escape win**: the **dungeon** prototype now has the classic win condition. The Amulet of Yendor spawns on the last floor; carry it back to floor 1 and use the sealed exit to win ("You have escaped with the Amulet of Yendor"). The floor-1 up-stairway is the locked escape exit — bumping it without the amulet rejects you ("The exit is sealed. You need the Amulet of Yendor."), and an authored `up_stairway` placed on the map is automatically converted to the sealed exit (locked, solid, and re-skinned to the Sealed Stairs sprite), so designers can position it freely. Implemented as an `escape`-style `win_state` (`via: "escape"`), an extension of the win-screen system above — the escape is triggered deliberately by using the exit, not the instant the amulet is picked up. The dungeon's old `caverns` transition is removed; the amulet is now the only way out.

### Fixed

- **Silent loading events**: events that fire while a level is loading (before the player clicks to start play) no longer leak sounds or messages — fixes the spurious "The Sealed Stairs opens." that printed at game start for levels with authored locked stairways.
- **Escape exit no longer unlocked by floor win conditions**: the dungeon's floor-1 escape exit is gated solely by the amulet (the prototype `win_state`), so it is now exempt from the per-floor win-condition lock/unlock system — previously, satisfying floor 1's (empty) `win_conditions` by, e.g., killing a monster would wrongly open it. The sealed look and lock also persist correctly when returning to floor 1 after descending.

## [1.10b] 2026-06-06

### Added

- **Overlay layer transparency**: tiles on the authored `overlay` map layer (used for outdoor levels with tall structures) now go translucent when an actor passes behind them, the same way actor "height" tiles already did. Reveals the actor's full two-tile footprint; applies to controlled actors, NPCs, doors, stairways, and gateways.
- **Locked stairways are a locked pair**: when a level's down-stairway is sealed by an unmet win condition, the matching up-stairway on the level below is now locked too. Previously a player who *fell* between levels (bypassing the stairs) could simply walk back up through a stairway that should still be sealed. The pair stays in sync — meeting or re-breaking the win condition unlocks/re-locks both halves, including on levels visited earlier or not yet visited.
- **Generic (any-key) locked doors**: designers can author a simple, unpaired lock. A locked door with `lockable` but no `color_locked` (or the new `generic_locked_door` actor) is opened by *any* key, and any key can open *any* generic locked door — alongside the existing color-paired key/door system. Stairways and gates remain key-proof.
- **Per-object `default_items` override**: an actor object placed in a Tiled `actors` layer can set a `default_items` custom property to override the starting inventory for that one placement (JSON array, comma-separated list, or empty to hold nothing). For example, a `pedestal` can be made to hold a crown instead of its default key — no new actor type needed. See [docs/MAP.md](docs/MAP.md).
- **Splitting creatures**: an actor with the `splits` attribute (e.g. the new `pink_jelly`) divides when it survives a hit — the struck creature drops to half health and a copy spawns on an adjacent tile at matching health. By default the copy is the same type; an optional `split_into` makes it spawn a *different* type — e.g. the large two-tile `pink_jelly` (which can grab) breaks off smaller single-tile `small_pink_jelly` blobs (which can't grab). Splitting stops once health falls below `split_min_health` (a natural cap) or when no adjacent tile is free; a killing blow never splits.
- **Stuck state + engulfing creatures**: missing a melee attack against a non-solid creature now lets the player blunder onto its tile, taking its collision damage. A creature with a `grab_state` (the new `pink_jelly` uses the new `stuck` state) then holds the player fast — each move attempt rolls an `escape_chance` (~⅓) to break free; a failed struggle costs the turn. An optional `grab_sound` on the creature plays when it grabs (the jelly uses `step_mud`). The `stuck` state is data-driven and reusable for future webs, snares, and bear traps.

### Fixed

- **Deep water submersion**: restored the missing `deep` attribute on the `deep_water` actor, so traversing deep water once again submerges the player (a regression that left submersion working only for deep sewage, while the float-items behavior still worked for both).
- **Input during collapsing-floor fall**: player input is now blocked during the pause when a collapsable floor activates, so the character can no longer move again before falling to the next level.
- **Stairway naming**: unlocking a stairway no longer mislabels it "Stairs Down" regardless of direction; up-stairways are now correctly named.
- **Keys open doors, not stairways or gates**: a key bumped against a locked actor now only unlocks doors — either the color-matched `locked_door` it's paired to, or any *generic* locked door. Previously a carried key would silently unlock *any* openable+locked actor on contact — including win-condition-sealed stairways and switch-driven gates — which let complex levels (key → door → crown → win condition → stairway) be short-circuited.
- **Key/door colors pair regardless of spawn order**: a key and its color-locked door now always share a color, even when the key is authored *before* its door on the map (e.g. a pedestal key listed ahead of the door). Previously the key's color was assigned at spawn time from a not-yet-populated queue, so a key placed before its door got a mismatched random color and couldn't open it. Pairing is now reconciled once after all doors and keys are placed.
- **Pink jelly was inadvertently solid**: the `pink_jelly` never set `solid: false`, so the engine's default (`solid: true`) made it block movement like a wall — the "miss → blunder onto the jelly's tile and get stuck" behavior could never trigger. Marked it non-solid so the engulfing/stuck interaction works.

## [1.9b] 2026-05-24

### Added

- **Item editor** (`item-editor.html`): web tool for creating and editing item definitions with live preview, tile picker, and template presets for weapons, potions, scrolls, rings, staffs, wands, armor, and food
- **Actor editor** (`actor-editor.html`): web tool for creating and editing actor definitions with tile preview, stat configuration, and equipment setup
- **Personality editor** (`personality-editor.html`): web tool for editing behavior-driven AI personalities with drag-reorder behavior lists and contextual parameter fields
- **Parameterized behaviors**: behaviors can now have inputs from personality data instead of just hardcoded values

### Fixed

- **Sidebar shows effective stats**: defense, strength, and accuracy in the HTML sidebar now reflect equipment and passive item bonuses, not just base attribute values (try with shield in labyrinth prototype)

## [1.8b] 2026-05-20

### Added

- **Darkness affects FOV** On dark levels, vision is now limited by available light. No torch means you can only see adjacent tiles; environmental light sources expand your view as you approach. Enemies can only detect you from a distance if you're illuminated. New `dark_vision` attribute on bats, rats, spiders, wraiths, and ghasts bypasses this.
- **Switches** There's now a switchable actor attribute that we are using for levers and trap-style pressure plates. These use either proximity or a "machine-id" attribute to activate actors like gates. switch_effects picks what target attributes are effected and switch_message sets the text feedback. The default lever and pressure plate actors are used by architect for some treasure room variation but this needs lots of testing.
- **New Maze Generator** (see in progress) Trying a more Brogue-like approach than the previous "digger" type, needs testing.
- **Collapsable Floor actor** lots of work around the platform actor attribute, which was just a stub before

### Fixed

- bug where dead actors became visible again after leaving and reentering the viewport
- blinking to an invalid spot goes as far as it can now instead of failing in an ugly way
- torch light appears same turn they are lit
- burning condition displays correctly now
- when confused you are no longer only warned when you are actually about to step on a hazard
- invisible playable characters are translucent, npcs are invisible and hidden from sidebar

## [1.7b] 2026-05-12

### Added

- **Attract screen**: prototypes display a "Click to Play" splash overlay on initial load — solid OPAQUE_FULL_BLOCK grid with randomly flipped tiles and white text rendered from new white tile variants. Click, tap, or any keypress triggers a radial wipe originating from the player's position (or viewport center in observer mode) that reveals the game underneath. Input and the turn engine remain disabled until the wipe completes. Splash only appears on first load; floor transitions skip it.
- **Liquid tracks**: actors walking through liquid tiles leave 3 tiles of connected WHITE_DOTTED_BOX track entities tinted with the liquid's color, with directional tile selection for straight segments and corners.
- **Weapon/armor identification**: Brogue-style — enchantment bonuses, curse status, and descriptions are hidden until identified. Scroll of Identify reveals per-instance (not type-based like potions/scrolls). Weapons auto-identify after 20 successful hits; armor after taking 20 hits. Equipping a cursed item reveals its identity immediately.
- **Ring equipment slots**: two ring slots added to the equipment system. Rings must be equipped to apply their effects (defense, strength, vision range, per-turn bonuses, light). Wear/Remove actions available in inventory. Actors auto-equip rings on spawn.

## [1.6b] 2026-05-08

### Added

- **Stat dependencies**: stats can now depend on other stats and attributes via two new JSON sub-fields. `restore_from` makes a stat's regeneration cost another stat (e.g., health regen debits nutrition). `rate_scaled_by` scales a stat's per-turn rate by an attribute (e.g., nutrition drain increases with strength). See [ACTORS.md](docs/ACTORS.md#stat-dependencies).
- **Dungeon generator improvements**: lakes and abysses now appear in procedurally generated levels
- **Wall digging**: generated levels allow better digging into walls
- **Better FOV epistemology**: sidebar messages for NPC combat, state changes, traps, and environmental effects are now filtered by player field of vision — events in remembered (dark) areas are no longer reported
- **Help window**: press `?` to open an in-game help screen that dynamically lists all key bindings; dismiss with `?` or `Esc`
- **Keybindings data file**: non-movement key bindings moved to `data/keybindings.json` for designer editing; action descriptions used by the help screen are also defined there
- **Bolt attack behavior**: `bolt_attack` NPC behavior reproducing the Staff of Lightning effect — configurable range, cooldown, and damage via personality data
- **Custom actor light radius**: actors can now define `lightRadius` at the data level (previously all light sources defaulted to radius 5)
- **Torch toggle behavior** light/extenguish
- **Inventory item stacking** exact same items stack with a number in inventory
- **Spike item** spike doors like in Moria or throw like darts in Brogue

## [1.5b] 2026-04-30

### Added

- **No wall-adjacent corner movement** Decided to disallow moving around wall corners.
- **Side tile system**: actors can now have a third body tile at an offset from the base tile, defined via `tileIndexSide`, `animationSide`, `flipSideH`/`flipSideV`, and `sideOffset` (`{dx, dy}`). Side tiles are cosmetic (no collision footprint), support independent per-tile lighting, viewport clipping, submersion hiding, and flash effects.
- **Facing direction system**: actors can opt into dynamic horizontal flipping with `facingEnabled: true` and `defaultFacing`. When enabled, moving or attacking left/right flips all actor sprites (base, top, side, equipment) and mirrors the side tile offset. Facing is serialized across save/load. Actors without `facingEnabled` are completely unaffected.
- **Monkey actor**: three-tile creature (head: BULLET, base: LEG, tail: BOX_BOTTOM_RIGHT) with `facingEnabled` — tail mirrors when the monkey changes direction
- **Pickpocket personality**: Brogue-inspired AI behavior chain (`flee_with_loot` > `pickpocket_adjacent` > `pursue_target` > `random_walk`)
  - `pickpocket_adjacent` behavior: steals a random unequipped item from an adjacent player, transfers it to the monkey's inventory
  - `flee_with_loot` behavior: after stealing, flees from the player while pathfinding toward the nearest deep liquid; drops the stolen item into deep liquid if it reaches one

### Fixed

- UI boxes (player info, inventory, dialogs, menus) now position within the visible viewport on multi-screen levels instead of rendering off-screen
- Dead cloud/mist actors no longer apply effects when the player walks over their tile
- Scroll of Magic Mapping no longer silently fails on levels without fog of war — now consumes the scroll with "You already know this place well."
- Scroll of Summon Monsters no longer silently fails when the prototype has no random actor config — now consumes the scroll with "Nothing answers the call."
- Unknown item effects now show "You don't understand a word of it!" and consume the scroll instead of doing nothing

## [1.4b] 2026-03-19

### Added

- Starving state: applied automatically when nutrition drops below 10%, removed when it recovers
  - Each turn while starving, 8% chance to faint (sleep 2 turns) and 12% chance of nausea
  - `duration: -1` sentinel in state definitions for infinite-duration states
  - `player_only` state property: restricts state application to controlled actors
  - `random_apply_states` state property: general-purpose per-turn random sub-state rolls with configurable chance, duration, and message
  - `condition_state` stat property: data-driven state application/removal at stat thresholds — any stat can trigger a state

## [1.3b] 2026-03-17

### Added

- Jackal actor: weak (5 HP) hostile creature that spawns in packs of 3-5 using `aggressive_melee` personality
- Pack spawn mechanic: actors with `pack: true` attribute spawn clustered within Manhattan distance 2 of each other
