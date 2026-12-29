// A stand-in for a browser window, with or without Minato's page around it.
import { mock } from "node:test";

export function page({ minato = true, answers = true } = {}) {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  let time = 0;
  mock.method(performance, "now", () => time);
  const listeners = {};
  const said = [];                 // what the game told Minato's page, in order
  const parentHeard = [];          // what the game sent out of its frame before they were connected
  const port = { postMessage: (message) => said.push(structuredClone(message)), onmessage: null };
  const window = {
    addEventListener: (kind, listener) => (listeners[kind] ??= []).push(listener),
    removeEventListener: (kind, listener) => { listeners[kind] = listeners[kind].filter((l) => l !== listener); },
  };
  const fire = (kind, event = {}) => { for (const listener of [...(listeners[kind] ?? [])]) listener(event); };
  const parent = {
    postMessage(message) {
      parentHeard.push(message);
      if (answers) fire("message", { source: parent, data: { minato: 1, type: "welcome" }, ports: [port] });
    },
  };
  window.parent = minato ? parent : window;
  globalThis.window = window;
  return {
    said, parentHeard, fire, parent, port,
    tick(ms) { time += ms; mock.timers.tick(ms); },
    send: (data) => port.onmessage({ data }),
    close() { mock.timers.reset(); mock.restoreAll(); delete globalThis.window; },
  };
}
