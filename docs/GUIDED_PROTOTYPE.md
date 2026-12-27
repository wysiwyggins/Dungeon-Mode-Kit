# Guided Prototypes

A new blank prototype opens in guided mode. The prototype editor asks one question at a time and shows a section once the answer it depends on is in. Every answer writes ordinary prototype data, so nothing about the result is special. **Show all settings** or **Finish** leaves guided mode for good.

## The steps

| Step | What it sets |
|---|---|
| What are you making? | A level, or a `cutscene` |
| What's it called? | `name`, `description` |
| How many floors? | `floors` |
| Where do the maps come from? | Tiled maps, `map_generator`, or both |
| What kind of map should be generated? | `map_generator.type` and its options |
| Who does the player play? | The `player` entry in `actors.json` |
| What can the player see? | `visibility`, `ambient_light`, `fog_of_war` |
| Does the view scroll? | `viewport_width`, `viewport_height`. Only asked when the map is bigger than the screen |
| How is it won? | `goal_item`, `win_state` |
| Who lives here? | `random_actors`, or biomes by depth |
| What can be found? | `random_items`, or `item_catalog` and `item_budget` |
| Any hazards or puzzles? | `traps`, `fungus`, `switch_puzzles` |
| Finishing touches? | Sound, speed, linked prototypes, floor tiles, variables |

## The Dungeon's player

Choosing **Rodney, from The Dungeon** copies that prototype's player into yours, where you can edit it freely.

- **Hunger:** `nutrition` runs down every turn, faster with more strength. Running low brings warnings, then starvation, then death. Healing uses it up too, so make sure there's food to find.
- **Combat:** `accuracy` is the percent chance to hit, `defense` makes the player harder to hit, and `strength` scales damage (10 is normal).

## Automated heroes

Choosing **Nobody: it plays itself** makes a `player` actor with the `hero` personality. It works for one level or several floors, and with any of the wins on offer. The hero plays by a player's rules and can die, so a hard prototype may take it several tries.

## Answers that stop applying

Going back to an earlier step can rule out a later answer. That step then opens again to be answered afresh. Where the data itself shows the answer, such as who the player is, the step follows the data, so changes made in another editor count.

## Creatures by biome

The creature list can add a whole biome's creatures at once. Each becomes its own row, with a chance that places about as many per floor as the biome would. A biome's floor ranges don't carry over, so a single level can mix its early and late creatures. To have them get harder with depth, choose **Ramp by depth with biomes** instead.

## Randomize

Creatures, items, the map generator and hazards each have a Randomize button, here and in the full form. It asks before replacing anything you've changed yourself. Switch puzzles aren't randomized, because their switch, target and effects have to match.

Guided state is kept in the browser (`localStorage`), not in the workspace, so an exported prototype never carries it. The code is in `editors/scripts/proto-guided.js`.
