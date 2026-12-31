// The Minato SDK for web games: slots that Minato can fill, achievements, scores and saved progress, on any engine.
//
//   import { connect } from "minato";
//   const minato = await connect();
//
//   const slot = minato.slot("plaza-billboard", { art: defaultImage });
//   slot.onContent((image) => setBillboardTexture(image));
//   slot.track({ corners, view, projection, covered });      // after each frame is drawn
//
//   minato.achievements.unlock("FIRST_TEN");
//   minato.stats.add("containers", 1);
//   minato.scores.submit("tower", 42);
//   minato.save.setItem("level", "7");
//
// The game never waits on Minato and never fails because of it. Outside Minato, every slot keeps the game's own art and
// nothing is sent or kept anywhere.

const VERSION = 1;
const SAMPLE_MS = 200;
const INPUT_MS = 10000;
const MOST_SAVED = 1_000_000;      // characters, names and values together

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

/** One of the game's achievements, as its list for Minato has it, and how far this player is. */
export interface Achievement {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Minato shows only that it exists, until it is unlocked. */
  readonly hidden: boolean;
  readonly unlocked: boolean;
  readonly unlockedAt: Date | null;
  /** How much of `goal` is reached. For one that no stat counts toward, `goal` is 1. */
  readonly progress: number;
  readonly goal: number;
}

export interface Achievements {
  /** The player has earned it. Calling this again does no harm. Minato shows a banner. */
  unlock(id: string): void;
  isUnlocked(id: string): boolean;
  /** All of them, in the order of the game's list. None outside Minato. */
  list(): readonly Achievement[];
  /** Calls back when one is unlocked, also by a stat. Only for a game that wants to do something of its own. */
  onUnlock(listener: (achievement: Achievement) => void): void;
}

/** Numbers that Minato keeps for this player. An achievement with a goal unlocks by itself when its stat gets there. */
export interface Stats {
  add(name: string, by?: number): void;
  set(name: string, value: number): void;
  /** 0 when there is none yet. */
  get(name: string): number;
}

export interface Scores {
  /** Says whether it is this player's best so far. The game's list says whether higher or lower is better. */
  submit(board: string, score: number): boolean;
  /** This player's best. Null when there is none, and always outside Minato. */
  best(board: string): number | null;
}

/**
 * The game's own progress, as text under names, like the browser's `localStorage`, which a game inside Minato does not have.
 * It is there as soon as `connect` is done. Outside Minato it lasts until the page is closed.
 */
export interface Save {
  getItem(name: string): string | null;
  /** Says whether there was room. A game has a million characters. */
  setItem(name: string, value: string): boolean;
  removeItem(name: string): void;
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

interface Board { better: "higher" | "lower"; best: number | null }
// How far the player is, which the page sends again whenever it changes.
interface Reached { achievements?: readonly Achievement[]; scores?: ReadonlyMap<string, Board> }
// What the page has kept. A page older than this SDK sends none of it.
interface Kept extends Reached { stats?: ReadonlyMap<string, number>; saved?: ReadonlyMap<string, string> }

type FromPage =
  | { type: "content"; slot: string; image: ImageBitmap; opens?: Opens | null }
  | { type: "own"; slot: string }
  | ({ type: "reached" } & Reached);

type Say = (message: { type: string; [more: string]: unknown }) => void;

const connections = new WeakMap<object, Promise<Minato>>();

/**
 * Finds Minato's page around this game. Always resolves; `live` says whether it was found. Every call gives the same
 * connection, so any part of a game may ask for it.
 */
export function connect({ timeout = 1000 }: { timeout?: number } = {}): Promise<Minato> {
  if (typeof window === "undefined") return Promise.resolve(new Minato(null, {}));
  const known = connections.get(window);
  if (known) return known;
  const connecting = findPage(timeout).then(({ port, kept }) => new Minato(port, kept));
  connections.set(window, connecting);
  return connecting;
}

function findPage(timeout: number): Promise<{ port: MessagePort | null; kept: Kept }> {
  if (window.parent === window) return Promise.resolve({ port: null, kept: {} });
  return new Promise((resolve) => {
    const finish = (port: MessagePort | null, kept: Kept = {}) => {
      clearTimeout(timer);
      window.removeEventListener("message", hear);
      resolve({ port, kept });
    };
    const hear = (event: MessageEvent<({ minato?: unknown; type?: unknown } & Kept) | null>) => {
      if (event.source === window.parent && event.data?.minato === VERSION && event.data.type === "welcome") finish(event.ports[0] ?? null, event.data);
    };
    const timer = setTimeout(() => finish(null), timeout);
    window.addEventListener("message", hear);
    window.parent.postMessage({ minato: VERSION, type: "hello" }, "*");
  });
}

class Minato {
  readonly achievements: Achievements;
  readonly stats: Stats;
  readonly scores: Scores;
  readonly save: Save;
  #port: MessagePort | null;
  #slots = new Map<string, Entry<unknown>>();
  #lastInput = now();
  #saidInput = -Infinity;

  constructor(port: MessagePort | null, kept: Kept) {
    this.#port = port;
    const say: Say = (message) => port?.postMessage(message);
    const achievements = makeAchievements(kept, say);
    const scores = makeScores(kept, say);
    this.achievements = achievements.part;
    this.stats = makeStats(kept, say);
    this.scores = scores.part;
    this.save = makeSave(kept, say);
    if (!port) return;
    port.onmessage = ({ data }: MessageEvent<FromPage | null>) => {
      if (data?.type === "content") this.#slots.get(data.slot)?.receive(data.image, data.opens ?? null);
      if (data?.type === "own") this.#slots.get(data.slot)?.restore();
      if (data?.type === "reached") { scores.receive(data); achievements.receive(data); }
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

function makeAchievements(kept: Kept, say: Say): { receive(now: Reached): void; part: Achievements } {
  let list = kept.achievements ?? [];
  const asked = new Set<string>();
  const listeners: ((achievement: Achievement) => void)[] = [];
  const isUnlocked = (id: string) => list.some((one) => one.id === id && one.unlocked);
  return {
    receive(now) {
      const before = new Set(list.filter((one) => one.unlocked).map((one) => one.id));
      list = now.achievements ?? list;
      for (const one of list) if (one.unlocked && !before.has(one.id)) for (const listener of listeners) listener(one);
    },
    part: {
      unlock(id) {
        if (asked.has(id) || isUnlocked(id)) return;
        asked.add(id);
        say({ type: "unlock", achievement: id });
      },
      isUnlocked,
      list: () => list,
      onUnlock(listener) { listeners.push(listener); },
    },
  };
}

// A game may add to a stat many times in one frame. The page hears it once.
function makeStats(kept: Kept, say: Say): Stats {
  const values = new Map(kept.stats);
  const news = new Map<string, { set: number | null; add: number }>();
  const change = (name: string, { set, add }: { set: number | null; add: number }) => {
    if (!Number.isFinite((set ?? 0) + add)) return;
    values.set(name, (set ?? values.get(name) ?? 0) + add);
    if (news.size === 0) queueMicrotask(() => {
      for (const [stat, all] of news) say({ type: "stat", stat, ...all });
      news.clear();
    });
    news.set(name, set === null ? { set: news.get(name)?.set ?? null, add: (news.get(name)?.add ?? 0) + add } : { set, add });
  };
  return {
    add: (name, by = 1) => change(name, { set: null, add: by }),
    set: (name, value) => change(name, { set: value, add: 0 }),
    get: (name) => values.get(name) ?? 0,
  };
}

function makeScores(kept: Kept, say: Say): { receive(now: Reached): void; part: Scores } {
  const boards = new Map(kept.scores);
  const isBetter = (score: number, { better, best }: Board) => best === null || (better === "higher" ? score > best : score < best);
  return {
    // What the page knows may be older than what the game has said since.
    receive(now) {
      for (const [name, board] of now.scores ?? []) {
        const known = boards.get(name)?.best ?? null;
        boards.set(name, known !== null && isBetter(known, board) ? { ...board, best: known } : board);
      }
    },
    part: {
      submit(name, score) {
        say({ type: "score", board: name, score });
        const board = boards.get(name);
        if (!board || !Number.isFinite(score) || !isBetter(score, board)) return false;
        boards.set(name, { ...board, best: score });
        return true;
      },
      best: (name) => boards.get(name)?.best ?? null,
    },
  };
}

function makeSave(kept: Kept, say: Say): Save {
  const saved = new Map(kept.saved);
  let size = [...saved].reduce((sum, [name, value]) => sum + name.length + value.length, 0);
  const sizeOf = (name: string) => { const value = saved.get(name); return value === undefined ? 0 : name.length + value.length; };
  return {
    getItem: (name) => saved.get(name) ?? null,
    setItem(name, value) {
      const next = size - sizeOf(name) + name.length + value.length;
      if (next > MOST_SAVED) {
        console.warn(`Minato has no room for "${name}": a game can save ${MOST_SAVED} characters.`);
        return false;
      }
      size = next;
      saved.set(name, value);
      say({ type: "save", name, value });
      return true;
    },
    removeItem(name) {
      if (!saved.has(name)) return;
      size -= sizeOf(name);
      saved.delete(name);
      say({ type: "save", name, value: null });
    },
  };
}

const now = () => performance.now();
