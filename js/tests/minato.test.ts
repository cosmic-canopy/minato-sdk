import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../src/minato.ts";
import { close, page, type Options, type Page, type Sample } from "./page.ts";

let around: Page;
afterEach(close);
const start = async (options?: Options) => {
  around = page(options);
  const connecting = connect({ timeout: 1000 });
  if (options?.answers === false) around.tick(1000);
  return connecting;
};
const matrix = Array.from({ length: 16 }, (_, i) => i);
const pose = { corners: [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]], view: matrix, projection: matrix };

describe("without Minato", () => {
  test("a game opened by itself connects at once, and is not live", async () => {
    const minato = await start({ minato: false });
    assert.equal(minato.live, false);
  });

  test("a page that never answers is given up on", async () => {
    const minato = await start({ answers: false });
    assert.equal(minato.live, false);
  });

  test("a slot shows the game's own art, and nothing is sent", async () => {
    const minato = await start({ minato: false });
    const shown: unknown[] = [];
    const slot = minato.slot("billboard", { art: "own" });
    slot.onContent((image) => shown.push(image));
    slot.track(pose);
    slot.open();
    around.tick(5000);
    assert.equal(slot.opens, null);
    assert.deepEqual(shown, ["own"]);
    assert.deepEqual([around.said, around.parentHeard], [[], []]);
  });

  test("it works where there is no window at all", async () => {
    assert.equal((await connect()).live, false);
  });
});

describe("inside Minato", () => {
  test("only an answer from the page around the game counts", async () => {
    around = page({ answers: false });
    const connecting = connect({ timeout: 1000 });
    const welcome = { minato: 1, type: "welcome" };
    around.fire("message", { source: {}, data: welcome, ports: [around.port] });                                  // some other window
    around.fire("message", { source: around.parent, data: { ...welcome, minato: 2 }, ports: [around.port] });      // another version
    around.fire("message", { source: around.parent, data: "hello", ports: [] });
    around.tick(1000);
    assert.equal((await connecting).live, false);
  });

  test("a slot asks once, shows the game's art, then what arrives", async () => {
    const minato = await start();
    assert.equal(minato.live, true);
    const shown: unknown[] = [];
    const slot = minato.slot("billboard", { art: "own" });
    slot.onContent((image) => shown.push(image));
    assert.equal(minato.slot("billboard"), slot);
    around.send({ type: "content", slot: "billboard", image: "new" });
    around.send({ type: "content", slot: "no such slot", image: "lost" });
    assert.deepEqual(shown, ["own", "new"]);
    assert.deepEqual(around.said, [{ type: "slot", slot: "billboard" }]);
  });

  test("a listener added late gets the newest image", async () => {
    const minato = await start();
    const slot = minato.slot("billboard");
    const early: unknown[] = [];
    const late: unknown[] = [];
    slot.onContent((image) => early.push(image));
    around.send({ type: "content", slot: "billboard", image: "new" });
    slot.onContent((image) => late.push(image));
    assert.deepEqual([early, late], [["new"], ["new"]]);
  });

  test("tracking the game's own art sends nothing", async () => {
    const minato = await start();
    const slot = minato.slot("billboard", { art: "own" });
    slot.track(pose);
    around.tick(1000);
    assert.deepEqual(around.said, [{ type: "slot", slot: "billboard" }]);
  });

  test("it says once that it was shown, then sends the newest pose five times a second", async () => {
    const minato = await start();
    const slot = minato.slot("billboard");
    around.send({ type: "content", slot: "billboard", image: "new" });
    around.said.length = 0;
    for (let frame = 0; frame < 60; frame++) { slot.track({ ...pose, covered: frame / 100 }); around.tick(1000 / 60); }
    assert.equal(around.said[0].type, "shown");
    const samples = around.said.slice(1) as Sample[];
    assert.ok(samples.every((s) => s.type === "sample" && s.slot === "billboard"));
    assert.ok(samples.length >= 4 && samples.length <= 5, `${samples.length} samples`);
    assert.deepEqual(samples.map((s) => s.covered), samples.map((s) => s.covered).toSorted((a, b) => a - b));
    assert.deepEqual(samples[0].corners, pose.corners);
  });

  test("each new content is shown in its turn", async () => {
    const minato = await start();
    const slot = minato.slot("billboard");
    const shown = () => around.said.filter((s) => s.type === "shown").length;
    around.send({ type: "content", slot: "billboard", image: "one" });
    slot.track(pose);
    slot.track(pose);
    assert.equal(shown(), 1);
    around.send({ type: "content", slot: "billboard", image: "two" });
    around.tick(200);
    assert.ok(!around.said.some((s) => s.type === "sample"), "a pose from before the change says nothing of what is there now");
    slot.track(pose);
    slot.track(pose);
    assert.equal(shown(), 2);
  });

  test("a slot can go back to the game's own art, and is filled again later", async () => {
    const minato = await start();
    const slot = minato.slot("billboard", { art: "own" });
    const seen: unknown[] = [];
    slot.onContent((image) => seen.push(image));
    around.send({ type: "content", slot: "billboard", image: "one", opens: { to: "game", name: "Another Game" } });
    slot.track(pose);
    around.send({ type: "own", slot: "billboard" });
    around.said.length = 0;
    slot.track(pose);
    slot.open();
    around.tick(1000);
    assert.equal(slot.opens, null);
    assert.deepEqual(around.said, []);
    around.send({ type: "content", slot: "billboard", image: "two" });
    assert.deepEqual(seen, ["own", "one", "own", "two"]);
  });

  test("a slot without art of its own keeps its picture when there is no more content", async () => {
    const minato = await start();
    const slot = minato.slot("billboard");
    const seen: unknown[] = [];
    slot.onContent((image) => seen.push(image));
    around.send({ type: "content", slot: "billboard", image: "one" });
    around.send({ type: "own", slot: "billboard" });
    around.send({ type: "own", slot: "no such slot" });
    assert.deepEqual(seen, ["one"]);
  });

  test("the page hears that the player did something, at most every ten seconds, and not what", async () => {
    await start();
    around.tick(5000);
    assert.deepEqual(around.said, [], "nobody has done anything");
    for (let i = 0; i < 100; i++) { around.fire("keydown", { code: "KeyW" }); around.fire("pointermove"); around.tick(100); }
    assert.deepEqual(around.said, [{ type: "input" }]);
    around.fire("pointerdown");
    assert.deepEqual(around.said, [{ type: "input" }, { type: "input" }]);
  });

  test("a slot that is only looked at opens nothing", async () => {
    const minato = await start();
    const slot = minato.slot("billboard", { art: "own" });
    slot.open();
    around.send({ type: "content", slot: "billboard", image: "new" });
    slot.open();
    assert.equal(slot.opens, null);
    assert.deepEqual(around.said, [{ type: "slot", slot: "billboard" }]);
  });

  test("an interactive slot says what it opens, and asks the page to open it", async () => {
    const minato = await start();
    const slot = minato.slot("billboard");
    const opens = { to: "game", name: "Another Game" };
    around.send({ type: "content", slot: "billboard", image: "new", opens });
    assert.deepEqual(slot.opens, opens);
    around.said.length = 0;
    slot.open();
    assert.deepEqual(around.said, [{ type: "open", slot: "billboard" }]);
    around.send({ type: "content", slot: "billboard", image: "newer" });
    assert.equal(slot.opens, null);
  });

  test("a paused game sends nothing", async () => {
    const minato = await start();
    const slot = minato.slot("billboard");
    around.send({ type: "content", slot: "billboard", image: "new" });
    slot.track(pose);
    around.tick(200);
    around.said.length = 0;
    around.tick(2000);
    assert.deepEqual(around.said, []);
  });

  test("a pose is copied, so the engine may reuse its arrays", async () => {
    const minato = await start();
    const slot = minato.slot("billboard");
    around.send({ type: "content", slot: "billboard", image: "new" });
    const view = new Float32Array(16).fill(1);
    slot.track({ ...pose, view });
    view.fill(9);
    around.tick(200);
    assert.deepEqual((around.said.at(-1) as Sample).view, Array(16).fill(1));
  });

  test("time since the last input is counted from that input", async () => {
    const minato = await start();
    const slot = minato.slot("billboard");
    around.send({ type: "content", slot: "billboard", image: "new" });
    around.tick(1000);
    slot.track(pose);
    around.tick(200);
    assert.equal((around.said.at(-1) as Sample).idle, 1200);
    around.fire("keydown");
    slot.track(pose);
    around.tick(200);
    assert.equal((around.said.at(-1) as Sample).idle, 200);
  });
});
