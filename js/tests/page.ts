// A stand-in for a browser window, with or without Minato's page around it.
import { mock } from "node:test";

export interface Said { type: string; slot?: string }
export interface Sample extends Said { idle: number; corners: number[][]; view: number[]; projection: number[]; covered: number }
// What a listener of the SDK's may read of an event.
interface Happened { source?: unknown; data?: unknown; ports?: unknown[]; code?: string }
type Listener = (event: Happened) => void;
export interface Options { minato?: boolean; answers?: boolean; kept?: object }
export type Page = ReturnType<typeof page>;

// `kept` is what Minato's page has for this player.
export function page({ minato = true, answers = true, kept = {} }: Options = {}) {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  let time = 0;
  mock.method(performance, "now", () => time);
  const listeners: Record<string, Listener[] | undefined> = {};
  const said: Said[] = [];                 // what the game told Minato's page, in order
  const parentHeard: unknown[] = [];       // what the game sent out of its frame before they were connected
  const port = { postMessage: (message: Said) => said.push(structuredClone(message)), onmessage: null as Listener | null };
  const fire = (kind: string, event: Happened = {}) => { for (const listener of [...(listeners[kind] ?? [])]) listener(event); };
  const parent = {
    postMessage(message: unknown) {
      parentHeard.push(message);
      if (answers) fire("message", { source: parent, data: { minato: 1, type: "welcome", ...kept }, ports: [port] });
    },
  };
  const window = {
    addEventListener: (kind: string, listener: Listener) => (listeners[kind] ??= []).push(listener),
    removeEventListener: (kind: string, listener: Listener) => { listeners[kind] = listeners[kind]?.filter((l) => l !== listener); },
    parent: null as unknown,
  };
  window.parent = minato ? parent : window;
  Object.assign(globalThis, { window });
  return {
    said, parentHeard, fire, parent, port,
    tick(ms: number) { time += ms; mock.timers.tick(ms); },
    send(data: unknown) {
      if (!port.onmessage) throw new Error("the game is not connected");
      port.onmessage({ data });
    },
  };
}

// Takes the window away again, if there is one.
export function close() {
  mock.timers.reset();
  mock.restoreAll();
  Reflect.deleteProperty(globalThis, "window");
}
