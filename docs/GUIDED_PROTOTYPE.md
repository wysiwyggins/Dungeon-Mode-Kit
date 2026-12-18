# Guided New Prototypes (Plan)

This is a planning document. Phases 1 and 2 are built: guided state, every prototype step and Show all settings, in `editors/scripts/proto-guided.js`. The links to the actor and item editors open them, but those editors don't guide a new record yet (phases 3 and 4).

## Goal

A blank workspace opens the whole prototype editor at once: Identity, Mechanics, Win state, Maps, Map generator, Default floor, Void tile, Item catalog, Spawns, Biome plan, Variables and Advanced, plus floor tabs. Someone starting from nothing has to work out which of these matter and in what order. Guided mode asks one question at a time instead, and shows a section only once the decisions it depends on have been made. Making the prototype's own actors and items works the same way in their editors.

Guided mode is only for workspaces made with **New… → Blank prototype**. A copy of a server prototype, a duplicated workspace or an imported zip already has its decisions made, so it opens the normal editor.

Spells, personalities, VFX and biome authoring aren't part of guided mode. They stay in their normal editors, and they're easy to find once guided mode ends.

## How the Editors Work Today

The New dialog's blank branch in `createFromDialog()` (`editors/scripts/proto-workspace.js`) writes `blankPrototype()` from `proto-state.js` and opens it. `renderForm()` in `proto-sections.js` then builds every section. Only two questions sit above the sections: `cutsceneToggle()`, which hides everything but Identity and the cutscene settings, and `multiLevelToggle()`, which adds the floor count, the floor tabs and the Biome plan.

The section helper `section()` in `proto-widgets.js` already supports an on/off toggle (`optional`) and a per-floor override (`inheritKey`). The actor editor sorts its attributes into `ATTR_GROUPS` and uses `ATTR_DEPENDS` to hide a field until its parent attribute is set. Guided mode applies the same idea to the whole editor.

## Guided State

Whether a workspace is guided is kept in `localStorage` as `dmk.guided.<workspace>`, holding `{ answers: { <step id>: <choice> } }`. Only the blank branch of `createFromDialog()` creates it. Deleting the workspace, finishing the last step or choosing Show all removes it, and so does making or importing another workspace under the same name.

It lives in `localStorage` rather than in a workspace file because it is editor state, not prototype data. It never ends up in an exported zip, and `Workspace.duplicate`, `copyFromServer` and zip import never copy it, so the "blank only" rule needs no extra checks.

A step counts as answered once its choice is in `answers`, because a blank prototype's defaults (its name, for example) would otherwise answer steps nobody has seen. A step can also check the data: the generator step reopens if `map_generator` has since been removed. A stored choice that no longer applies, such as Some of each after going back to one floor, doesn't count.

## The Steps

Each step is a plain question with a few choice buttons. Picking a choice writes the data and reveals the section it unlocks, built by the same function the normal editor uses. An answered step collapses to one line ("Floors: 5 · Change") and the next unanswered step opens. A step whose dependencies aren't answered yet isn't shown.

| # | Question | Choices | Writes / reveals | Depends on |
|---|----------|---------|------------------|------------|
| 1 | What are you making? | A playable level · A cutscene | `cutscene` | — |
| 2 | What's it called? | (fields) | `name`, `description` | 1 |
| 3 | How many floors? | One level · Several floors | `floors` | 1 = level |
| 4 | Where do the maps come from? | Drawn in Tiled · Generated · Some of each | `sectionMaps()` | 3 |
| 4b | What kind of map should be generated? | One per generator type | `map_generator.type`, `sectionMapGenerator()` | 4 = Generated or Some of each |
| 5 | Who does the player play? | The default adventurer · Your own | link to the guided actor editor | 4 |
| 6 | What can the player see? | Lit · Dark, with a light · Pitch dark | `darkness`, `player_auto_light` | 4 |
| 6b | Is the map hidden until explored? | Hidden until explored · Shown from the start | `fog_of_war` | 4 |
| 6c | Does the view scroll? | Show the whole map · Scroll a smaller view | `viewport_width`, `viewport_height` | map bigger than the screen |
| 7 | How is it won? | Find an item · Reach the exit · Meet conditions · No win | `goal_item`, `win_state`, `win_conditions` | 3 |
| 8 | Who lives here? | Nobody · From the library · Make a new one (· Ramp by depth with biomes) | `random_actors`, `sectionBiomePlan()` | 4 |
| 9 | What can be found? | Nothing · Specific items · Random treasure by category | `random_items`, `sectionItemCatalog()` | 4 |
| 10 | Any hazards or puzzles? | None · Choose some | `trapsSwitchesBody()` | 4 |
| 11 | Finishing touches? | Skip for now · Set them now | sound, speed, linked prototypes, tiles, variables | 2 |

**1. What are you making?** This replaces `cutsceneToggle()`. A cutscene goes straight to the name, `sectionCutscene()` (flipbook upload and skippable) and the turn speed, labelled as time per frame, and then Finish.

**2. What's it called?** The name is filled in from the folder name, as it is today. The description is the intro text shown when the level loads.

**3. How many floors?** "Several floors" asks for a count and writes `floors`, the same as `multiLevelToggle()`.

**4. Where do the maps come from?** Tiled reveals the Maps section. Uploading can wait, because a designer may download the zip, draw the map and come back, so the step counts as answered once the choice is made and Playtest warns if floor 1 has no map. Generated and Some of each lead to step 4b, which asks for the generator type as a list of choices, each with a sentence about the kind of map it makes. The answer reveals the Map generator section, minus its placed features (step 10 covers those). "Some of each" is offered only with several floors. It shows the Maps section, which already uploads a map for any floor, so guided mode has no floor tabs.

**5. Who does the player play?** The default adventurer needs nothing written. "Your own" opens the actor editor on a new guided actor with the key `player`, which overrides the library's player in this workspace. With a Tiled map the hint says the player is placed on the map.

**6. What can the player see?** Lit sets `darkness: false`. Dark with a light and pitch dark both keep the darkness and differ in `player_auto_light`. Step 6b sets whether explored places stay remembered (`fog_of_war`). Step 6c, **Does the view scroll?**, appears only once floor 1's size is known, from an uploaded `map.tmj` or the generator's size (30 by 30 when unset), and only when that is bigger than the window at the game's tile size. Scrolling starts at a 40 by 24 view and reveals its width and height. Because a map uploaded later can make 6c apply, it can appear after the steps that follow it have been answered.

**7. How is it won?** The choices map onto the fields `sectionWinState()` edits, using the defaults `applyPrototypeDefaults` in `engine/prototype.js` fills in:

| Choice | What's written |
|--------|----------------|
| Find an item | `goal_item` left out (the amulet) or set to a chosen item; `win_state` left to its default, holding that item. With several floors the default is to carry it back out through floor 1 (`via: escape`), and the step says so. |
| Reach the exit | `goal_item: null` and `win_state: { via: "exit" }`. The last floor gets a down stairway, and taking it wins. Optional conditions must hold first. |
| Meet conditions | A `win_state` with the conditions editor open. With one floor, `win_conditions` can unlock the exit instead. |
| No win | `goal_item: null` and `win_state: null`. |

**8. Who lives here?** "From the library" reveals a Creatures section with the `random_actors` list. "Make a new one" shows the same list with a link to the actor editor, and the new actor appears in the list once it's saved. With several floors that aren't all drawn there's a fourth choice, **Ramp by depth with biomes**, which reveals the Biome plan. With Tiled maps the hint says actors can also be placed on the map.

**9. What can be found?** "Specific items" reveals `random_items`. "Random treasure by category" reveals the Item catalog and budget. Both offer "Make a new one", which opens the guided item editor.

**10. Any hazards or puzzles?** Choose some reveals the placed features from `trapsSwitchesBody()`: traps, fungus and switch puzzles. They apply to drawn maps as well as generated ones. A switch puzzle's pattern editor appears only once switch puzzles are turned on.

**11. Finishing touches?** Skip for now, or set them now: a Presentation section (loaded sound, turn speed, next and previous prototype, intro cutscene), Default floor (not for drawn maps), Void tile and Variables. **Finish** ends guided mode.

### Left out of guided mode

Some settings stay hidden until guided mode ends, because they tune something that already works:

- **Advanced** only lists keys the editor can't edit, and a blank prototype has none.
- **Floor tabs and floor overrides** hand-author one floor of a multi-level prototype. A floor's map is uploaded from the Maps section instead.
- **`ai_margin`** is a speed setting for big scrolling maps.
- **`connect_regions` and `connect_door_chance`** tune how drawn maps join generated areas. The defaults are fine to start with.
- **`viewport_max_width` and `viewport_max_height`** let the view grow on big screens. That's polish.
- **The treasure room slider** tunes how often treasure rooms appear.

### Changing an earlier answer

Change reopens a step. If the new choice would remove settings made in later steps, such as switching from Generated to Tiled, which deletes `map_generator`, the editor asks first. The steps that depended on the old answer are then marked unanswered again.

## The Prototype Editor

`renderForm()` gets a guided branch, `renderGuidedForm()` in `editors/scripts/proto-guided.js`, loaded after `proto-sections.js`. It builds the steps from `GUIDED_STEPS`, where each entry has an `id`, its `question`, either `choices` or `fields`, an `applies` check (its dependencies), an optional `isAnswered` check, a one-line `summary`, and a `reveal` that returns sections from the existing builders. The question cards are drawn by `proto-guided.js` itself, so `section()` is unchanged.

The header gets a **Show all settings** button. It asks for confirmation, ends guided mode and shows the normal editor. A progress line above the steps shows something like "Step 4 of 11". Once every step is answered, a last card offers Finish. The JSON panel works as it does now.

## Guided Actors and Items

A new record is guided when the workspace has a `dmk.guided.<name>` entry and the designer starts a new one, either with the New button or from a link in a step (for example `actor-editor.html?workspace=<name>&new=player`). Existing records always open the full form. Saving still writes through `putEntry` and posts to `BroadcastChannel('dmk-workspace')`, so the prototype editor's lists pick up the new id through `onWorkspaceChange` and `reloadWorkspaceData`.

### Actors

1. **What's it called?** The key is derived from the name and can still be edited.
2. **What kind of thing is it?** The actor types from `data/types.json`, each shown with its description. The type supplies the defaults, so this choice decides what comes next.
3. **What does it look like?** The Appearance section.
4. **The type's own settings.** Only the sections and attribute groups the type needs:

| Types | Sections shown |
|-------|----------------|
| beast, prey, aquatic, undead, humanoid, arcane, jelly | Stats, Combat, AI / Personality, Default Items, and the Combat & Durability and Movement & Senses groups |
| terrain, liquid, gas | Terrain & Hazards |
| doorway | Doors & Locks |
| switch | Mechanisms |
| vent | Traps & Vents |
| container | Default Items (what it drops) |

5. **Description.** The flavor text.

The `player` actor made from step 5 starts with `controlled` set and skips AI / Personality. Until there's a player type, it uses a creature type's sections.

### Items

1. **What's it called?**
2. **What kind of thing is it?** The item types from `data/types.json`.
3. **What does it look like?** Appearance. The unidentified template appears only for types that start unidentified.
4. **The type's own settings:**

| Types | Sections shown |
|-------|----------------|
| weapon | Collision / Melee, Equipment |
| armor, ring | Equipment |
| potion, scroll, wand, staff, food | Use Effect |
| illuminator | Light Source |
| treasure | Stats (its value) |
| quest | Special Properties |

This table is a draft, to be checked against `item-editor.html` when it's built.

## Phases

1. **Done.** Guided state, `proto-guided.js` with steps 1 to 4, and Show all settings.
2. **Done.** Steps 5 to 11.
3. Guided new actors.
4. Guided new items.
5. Changing an earlier answer with confirmation, and the Playtest warnings.

## Open Questions

There's no `player` type yet, and the player should become one. Should "Your own" in step 5 wait for it? Should beginners be offered biomes at all, or only after guided mode ends? When a new actor is made from step 8, should saving it add it to `random_actors` automatically? Should an imported zip whose `prototype.json` is empty start guided mode?
