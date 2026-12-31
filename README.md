# Minato SDK

The open SDK for Minato, Cosmic Canopy's game platform. A game uses it to talk to Minato, whatever engine it is built on.

**Status: early.** Names may change.

## Web games

[js/src/minato.ts](js/src/minato.ts) works with any engine and has no dependencies. It is written in TypeScript, and its types come with it. A slot is a surface in your game, such as a billboard, that Minato may fill:

```js
import { connect } from "minato";

const minato = await connect();
const slot = minato.slot("plaza-billboard", { art: defaultImage });
slot.onContent((image) => setBillboardTexture(image));

// After each frame is drawn: where the slot is, and how much of it is hidden (0 to 1).
slot.track({ corners, view, projection, covered });
```

- **Your own art is the default.** It shows whenever Minato has nothing for the slot, cannot be reached, or is not there. Outside Minato the SDK sends nothing to anyone.
- **Your game never waits.** Content arrives when it arrives.
- **Content can change during play**, and `onContent` is called again each time. It changes while the slot is out of the player's view, or when they come back after a break. So call `track` for every frame, also when the slot is behind the camera.

**A slot can be interactive.** Your game's listing says which slots are, and whether they may open other games, websites or both. The rest are only looked at. In an interactive slot, `opens` says what the player can go to:

```js
if (slot.opens) showHint(`Press E: ${slot.opens.name}`);      // { to: "game" or "website", name }
slot.open();                                                   // when the player clicks it, or presses the key
```

Minato asks the player before anything opens. Your game keeps running, and never needs an address or a link of its own.

For Three.js, [js/src/three.ts](js/src/three.ts) fills in the numbers from a mesh and a camera:

```js
import { trackMesh } from "minato/three";

renderer.render(scene, camera);
trackMesh(slot, billboard, camera, { hiddenBy: [walls, crates] });
```

To build it, with Node 24 or newer:

```sh
cd js
npm install
npm run build        # writes dist/: plain JavaScript modules that a browser loads as they are, and their types
npm test
npm run lint
```

### Achievements, scores and saved progress

Minato keeps these for the player. They need no account and no server of yours, and `connect` has already loaded them, so every call answers at once.

```js
minato.achievements.unlock("FIRST_TEN");          // Minato shows a banner
minato.stats.add("containers", 1);                // an achievement with a goal unlocks by itself
const isBest = minato.scores.submit("tower", 42);
const best = minato.scores.best("tower");         // null when there is none

minato.save.setItem("level", "7");                // like localStorage, which a game inside Minato does not have
const level = minato.save.getItem("level");
```

What the game has is in a file named `minato.json`, in the same folder as the game's page:

```json
{
  "stats": ["containers"],
  "scores": [{ "id": "tower", "name": "Highest stack", "better": "higher" }],
  "achievements": [
    { "id": "FIRST_TEN", "name": "Ten high", "description": "Stack ten containers", "icon": "art/ten.svg" },
    { "id": "DOCKWORKER", "name": "Dockworker", "description": "Land 1,000 containers", "stat": "containers", "goal": 1000 },
    { "id": "SPLASH", "name": "Splash", "description": "Miss with the first one", "hidden": true }
  ]
}
```

- **Call `unlock` as often as you like.** Only the first time counts.
- **A name that is not in the file does nothing**, and the browser's console says so.
- **A game can save a million characters.** `setItem` says whether there was room.
- **Outside Minato nothing is kept.** `minato.live` says whether Minato is there. Use your own storage when it is not.
- **`achievements.list()` and `achievements.onUnlock(…)`** are for a game that shows its achievements itself.

A game that has Steam achievements through `steamworks.js` can keep its calls and change one line:

```js
import { achievement, stats } from "minato/steamworks";

achievement.activate("FIRST_TEN");
```

## Kama games

The [Kama](https://kama-lang.org) library in this repository, `minato`, gives a game written in Kama the same slots. On the web it uses the JavaScript SDK, which the game's page loads:

```html
<script type="importmap">{ "imports": { "minato": "/sdk/minato.js" } }</script>
<script>var Module = { minato: import("minato") };</script>
<script src="game.js"></script>
```

The game asks each frame whether there is something new to show, and says where the slot is:

```kama
import { minato::Content, minato::Minato, minato::Slot };

Minato minato = Minato.connect();                          // answers at once
Slot slot = minato.slot(name: "plaza-billboard");

// After each frame is drawn:
match (slot.takeContent()) {
    case Some(value: content): {
        match (give content) {
            case Picture(width: w, height: h, pixels: p): { … }      // RGBA, row by row from the top: make a texture of it
            case Own: { … }                                          // back to the game's own art
        };
    }
    case None: { }                                                   // nothing new
};
slot.track(topLeft: a, topRight: b, bottomRight: c, bottomLeft: d,
           view: camera.matrixWorld().inverse(), projection: camera.projectionMatrix(), covered: 0.0);
```

Achievements, scores and saved progress work as in JavaScript, with the same `minato.json`:

```kama
minato.unlock(achievement: "FIRST_TEN");
minato.addToStat(stat: "containers", by: 1.0);
bool isBest = minato.submitScore(board: "tower", score: 42.0);
Optional<float64> best = minato.bestScore(board: "tower");

bool kept = minato.save(name: "level", value: "7");
Optional<string> level = minato.saved(name: "level");
```

`connect` answers before Minato does, so a game that goes on from saved progress waits until `minato.ready()` is true. Outside Minato that takes at most a second, and then nothing is saved.

- **The projection is the camera's own matrix**, with WebGPU's depth from 0 to 1, or from 1 to 0 as `@kama/graphics` has it.
- **`slot.opens()` and `slot.open()`** work as they do in JavaScript.
- **A native build compiles and runs** with the game's own art in every slot. Only the web is connected so far.

To use it, add `"minato": { "path": "../minato-sdk" }` to the `dependencies` in your `kama.json`. It needs Kama 0.9.1331 or newer.

```sh
kama check kama.json
kama build kama.json            # builds libminato.a under out/
```

There is no API for C here yet.

Licensed under either of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
