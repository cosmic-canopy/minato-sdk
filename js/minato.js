// The Minato SDK for web games: slots that Minato can fill, on any engine.
//
//   import { connect } from "minato";
//   const minato = await connect();
//   const slot = minato.slot("plaza-billboard", { art: defaultImage });
//   slot.onContent((image) => setBillboardTexture(image));
//   slot.track({ corners, view, projection, covered });      // after each frame is drawn
//
// The game never waits on Minato and never fails because of it. Outside Minato, every slot keeps the game's own art and
// nothing is sent anywhere.

const VERSION = 1;
const SAMPLE_MS = 200;
const INPUT_MS = 10000;

// Finds Minato's page around this game. Always resolves; `live` says whether it was found.
export async function connect({ timeout = 1000 } = {}) {
  const port = await findPage(timeout);
  return new Minato(port);
}

function findPage(timeout) {
  if (typeof window === "undefined" || window.parent === window) return Promise.resolve(null);
  return new Promise((resolve) => {
    const finish = (port) => {
      clearTimeout(timer);
      window.removeEventListener("message", hear);
      resolve(port);
    };
    const hear = (event) => {
      if (event.source === window.parent && event.data?.minato === VERSION && event.data.type === "welcome") finish(event.ports[0] ?? null);
    };
    const timer = setTimeout(() => finish(null), timeout);
    window.addEventListener("message", hear);
    window.parent.postMessage({ minato: VERSION, type: "hello" }, "*");
  });
}

class Minato {
  #port;
  #slots = new Map();
  #lastInput = now();
  #saidInput = -Infinity;

  constructor(port) {
    this.#port = port;
    if (!port) return;
    port.onmessage = ({ data }) => {
      if (data?.type === "content") this.#slots.get(data.slot)?.receive(data.image, data.opens ?? null);
      if (data?.type === "own") this.#slots.get(data.slot)?.restore();
    };
    for (const kind of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) {
      window.addEventListener(kind, () => this.#input(), { passive: true, capture: true });
    }
    setInterval(() => this.#sample(), SAMPLE_MS);
  }

  // Whether this game is running inside Minato.
  get live() { return this.#port !== null; }

  // A slot named in the game's listing. `art` is what it shows whenever Minato has nothing for it.
  slot(name, { art = null } = {}) {
    if (this.#slots.has(name)) return this.#slots.get(name).slot;
    const entry = makeSlot(name, art, (type) => this.#port?.postMessage({ type, slot: name }));
    this.#slots.set(name, entry);
    this.#port?.postMessage({ type: "slot", slot: name });
    return entry.slot;
  }

  // The page around the game does not see the player's input. It hears that there was some, and not what.
  #input() {
    this.#lastInput = now();
    if (this.#lastInput - this.#saidInput < INPUT_MS) return;
    this.#saidInput = this.#lastInput;
    this.#port.postMessage({ type: "input" });
  }

  #sample() {
    const idle = Math.max(0, Math.round(now() - this.#lastInput));
    for (const [slot, entry] of this.#slots) {
      const pose = entry.take();
      if (pose) this.#port.postMessage({ type: "sample", slot, idle, ...pose });
    }
  }
}

function makeSlot(name, art, say) {
  let image = art;
  let opens = null;
  let filled = false;
  let shown = false;
  let latest = null;
  const listeners = [];
  return {
    receive(next, leads) {
      image = next;
      opens = leads;
      filled = true;
      shown = false;
      latest = null;
      for (const listener of listeners) listener(image);
    },
    // Back to the game's own art.
    restore() {
      image = art;
      opens = null;
      filled = false;
      latest = null;
      if (image) for (const listener of listeners) listener(image);
    },
    // The newest pose since the last call. None while the game is paused or shows its own art.
    take() {
      const pose = latest;
      latest = null;
      return pose;
    },
    slot: {
      name,
      // Calls back with the image to show: the game's own art at once, Minato's when it arrives, and again whenever it changes.
      onContent(listener) {
        listeners.push(listener);
        if (image) listener(image);
      },
      // What the player can open from this slot: { to, name }, where `to` is "game" or "website". Null when there is nothing,
      // which is always so unless the game's listing makes the slot interactive.
      get opens() { return opens; },
      // Call this when the player chooses the slot, with a click or a key. Minato asks them before anything opens, and the
      // game stays where it is. It does nothing when `opens` is null.
      open() { if (opens) say("open"); },
      // Where the slot was in the frame just drawn. Call it for every frame, also when the slot is out of view, because
      // that is when Minato may change what it shows.
      //   corners     its corners in the world: top left, top right, bottom right, bottom left, seen from the front
      //   view        the camera's world-to-camera matrix, 16 numbers, column by column
      //   projection  the camera's projection matrix, the same way (depth from -1 to 1)
      //   covered     how much of it something in front hides, 0 to 1
      track({ corners, view, projection, covered = 0 }) {
        if (!filled) return;
        if (!shown) { shown = true; say("shown"); }
        latest = { corners: corners.map((c) => [c[0], c[1], c[2]]), view: Array.from(view), projection: Array.from(projection), covered };
      },
    },
  };
}

const now = () => performance.now();
