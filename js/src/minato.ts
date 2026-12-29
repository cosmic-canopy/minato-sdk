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

/** Where a slot was in the frame just drawn. Any engine can fill this in, and `minato/three` does it for Three.js. */
export interface Pose {
  /** Its corners in the world: top left, top right, bottom right, bottom left, seen from the front. */
  corners: readonly ArrayLike<number>[];
  /** The camera's world-to-camera matrix, 16 numbers, column by column. */
  view: ArrayLike<number>;
  /** The camera's projection matrix, the same way (depth from -1 to 1). */
  projection: ArrayLike<number>;
  /** How much of it something in front hides, 0 to 1. Nothing, if left out. */
  covered?: number;
}

/** What the player can open from a slot. */
export interface Opens {
  readonly to: "game" | "website";
  readonly name: string;
}

/** A surface in the game that Minato may fill. `Art` is whatever the game uses for its own picture. */
export interface Slot<Art = never> {
  readonly name: string;
  /**
   * What the player can open from this slot. Null when there is nothing, which is always so unless the game's listing makes
   * the slot interactive.
   */
  readonly opens: Opens | null;
  /** Calls back with the image to show: the game's own art at once, Minato's when it arrives, and again whenever it changes. */
  onContent(listener: (image: ImageBitmap | Art) => void): void;
  /**
   * Call this when the player chooses the slot, with a click or a key. Minato asks them before anything opens, and the game
   * stays where it is. It does nothing when `opens` is null.
   */
  open(): void;
  /** Call it for every frame, also when the slot is out of view, because that is when Minato may change what it shows. */
  track(pose: Pose): void;
}

export type { Minato };

interface Sample { corners: number[][]; view: number[]; projection: number[]; covered: number }

// What this side of a slot keeps, around the part that the game sees.
interface Entry<Art> {
  receive(next: ImageBitmap, leads: Opens | null): void;
  restore(): void;
  take(): Sample | null;
  readonly slot: Slot<Art>;
}

type FromPage =
  | { type: "content"; slot: string; image: ImageBitmap; opens?: Opens | null }
  | { type: "own"; slot: string };

/** Finds Minato's page around this game. Always resolves; `live` says whether it was found. */
export async function connect({ timeout = 1000 }: { timeout?: number } = {}): Promise<Minato> {
  const port = await findPage(timeout);
  return new Minato(port);
}

function findPage(timeout: number): Promise<MessagePort | null> {
  if (typeof window === "undefined" || window.parent === window) return Promise.resolve(null);
  return new Promise((resolve) => {
    const finish = (port: MessagePort | null) => {
      clearTimeout(timer);
      window.removeEventListener("message", hear);
      resolve(port);
    };
    const hear = (event: MessageEvent<{ minato?: unknown; type?: unknown } | null>) => {
      if (event.source === window.parent && event.data?.minato === VERSION && event.data.type === "welcome") finish(event.ports[0] ?? null);
    };
    const timer = setTimeout(() => finish(null), timeout);
    window.addEventListener("message", hear);
    window.parent.postMessage({ minato: VERSION, type: "hello" }, "*");
  });
}

class Minato {
  #port: MessagePort | null;
  #slots = new Map<string, Entry<unknown>>();
  #lastInput = now();
  #saidInput = -Infinity;

  constructor(port: MessagePort | null) {
    this.#port = port;
    if (!port) return;
    port.onmessage = ({ data }: MessageEvent<FromPage | null>) => {
      if (data?.type === "content") this.#slots.get(data.slot)?.receive(data.image, data.opens ?? null);
      if (data?.type === "own") this.#slots.get(data.slot)?.restore();
    };
    for (const kind of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) {
      window.addEventListener(kind, () => this.#input(), { passive: true, capture: true });
    }
    setInterval(() => this.#sample(), SAMPLE_MS);
  }

  /** Whether this game is running inside Minato. */
  get live(): boolean { return this.#port !== null; }

  /**
   * A slot named in the game's listing. `art` is what it shows whenever Minato has nothing for it. Asking for a slot again
   * gives the same one, with the art it had.
   */
  slot<Art = never>(name: string, { art = null }: { art?: Art | null } = {}): Slot<Art> {
    const known = this.#slots.get(name);
    if (known) return known.slot as Slot<Art>;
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
    this.#port?.postMessage({ type: "input" });
  }

  #sample() {
    const idle = Math.max(0, Math.round(now() - this.#lastInput));
    for (const [slot, entry] of this.#slots) {
      const pose = entry.take();
      if (pose) this.#port?.postMessage({ type: "sample", slot, idle, ...pose });
    }
  }
}

function makeSlot<Art>(name: string, art: Art | null, say: (type: "shown" | "open") => void): Entry<Art> {
  let image: ImageBitmap | Art | null = art;
  let opens: Opens | null = null;
  let filled = false;
  let shown = false;
  let latest: Sample | null = null;
  const listeners: ((image: ImageBitmap | Art) => void)[] = [];
  return {
    receive(next, leads) {
      image = next;
      opens = leads;
      filled = true;
      shown = false;
      latest = null;
      for (const listener of listeners) listener(next);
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
      onContent(listener) {
        listeners.push(listener);
        if (image) listener(image);
      },
      get opens() { return opens; },
      open() { if (opens) say("open"); },
      track({ corners, view, projection, covered = 0 }) {
        if (!filled) return;
        if (!shown) { shown = true; say("shown"); }
        latest = { corners: corners.map((c) => [c[0], c[1], c[2]]), view: Array.from(view), projection: Array.from(projection), covered };
      },
    },
  };
}

const now = () => performance.now();
