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

## The C library

There is no API here yet.

It is a [Kama](https://kama-lang.org) library named `minato`:

```sh
kama check src/minato.kama
kama build kama.json            # builds libminato.a under out/
```

Licensed under either of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
