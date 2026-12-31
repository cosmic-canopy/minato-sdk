import { afterEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { connect, type Achievement } from "../src/minato.ts";
import { close, page, type Options, type Page } from "./page.ts";

let around: Page;
afterEach(close);
const start = (options?: Options) => { around = page(options); return connect(); };
const soon = () => new Promise<void>((done) => { queueMicrotask(done); });

const one = (id: string, more: Partial<Achievement> = {}): Achievement =>
  ({ id, name: id, description: "", hidden: false, unlocked: false, unlockedAt: null, progress: 0, goal: 1, ...more });
const earned = (id: string) => one(id, { unlocked: true, unlockedAt: new Date(0), progress: 1 });
const board = (better: "higher" | "lower", best: number | null = null) => ({ better, best });

describe("achievements", () => {
  test("the page is asked once, however often the game calls", async () => {
    const minato = await start({ kept: { achievements: [one("TEN"), earned("OLD")] } });
    for (let i = 0; i < 3; i++) { minato.achievements.unlock("TEN"); minato.achievements.unlock("OLD"); }
    assert.deepEqual(around.said, [{ type: "unlock", achievement: "TEN" }]);
    assert.deepEqual([minato.achievements.isUnlocked("TEN"), minato.achievements.isUnlocked("OLD"), minato.achievements.isUnlocked("no such")], [false, true, false]);
  });

  test("the game hears of each one once, when the page says so", async () => {
    const minato = await start({ kept: { achievements: [one("TEN"), earned("OLD"), one("HUNDRED", { goal: 100 })] } });
    const heard: string[] = [];
    minato.achievements.onUnlock((a) => heard.push(a.id));
    around.send({ type: "reached", achievements: [one("TEN"), earned("OLD"), one("HUNDRED", { goal: 100, progress: 60 })] });
    assert.deepEqual([heard, minato.achievements.list()[2].progress], [[], 60]);
    for (let i = 0; i < 2; i++) around.send({ type: "reached", achievements: [earned("TEN"), earned("OLD"), one("HUNDRED")] });
    assert.deepEqual(heard, ["TEN"]);
    assert.equal(minato.achievements.isUnlocked("TEN"), true);
  });

  test("a page that is older than this has none, and that is no error", async () => {
    const minato = await start();
    minato.achievements.unlock("TEN");
    assert.deepEqual(minato.achievements.list(), []);
    assert.equal(minato.live, true);
  });
});

describe("stats", () => {
  test("what changes in one go is said once, and is there at once", async () => {
    const minato = await start({ kept: { stats: new Map([["crates", 5]]) } });
    for (let i = 0; i < 1000; i++) minato.stats.add("crates");
    minato.stats.set("best", 3);
    minato.stats.add("best", 0.5);
    assert.deepEqual([minato.stats.get("crates"), minato.stats.get("best"), minato.stats.get("no such")], [1005, 3.5, 0]);
    assert.deepEqual(around.said, []);
    await soon();
    assert.deepEqual(around.said, [{ type: "stat", stat: "crates", set: null, add: 1000 }, { type: "stat", stat: "best", set: 3, add: 0.5 }]);
    minato.stats.add("crates");
    await soon();
    assert.deepEqual(around.said.slice(2), [{ type: "stat", stat: "crates", set: null, add: 1 }]);
  });

  test("a set after an add replaces it", async () => {
    const minato = await start();
    minato.stats.add("crates", 7);
    minato.stats.set("crates", 2);
    await soon();
    assert.deepEqual(around.said, [{ type: "stat", stat: "crates", set: 2, add: 0 }]);
  });

  test("what is not a number changes nothing", async () => {
    const minato = await start();
    minato.stats.add("crates", NaN);
    minato.stats.set("crates", Infinity);
    await soon();
    assert.deepEqual([minato.stats.get("crates"), around.said], [0, []]);
  });
});

describe("scores", () => {
  test("a score says whether it is the best so far, whichever way is better", async () => {
    const minato = await start({ kept: { scores: new Map([["tower", board("higher", 10)], ["time", board("lower")]]) } });
    const { scores } = minato;
    assert.deepEqual([scores.submit("tower", 9), scores.submit("tower", 10), scores.submit("tower", 11), scores.submit("tower", 11)], [false, false, true, false]);
    assert.deepEqual([scores.submit("time", 60), scores.submit("time", 61), scores.submit("time", 59)], [true, false, true]);
    assert.deepEqual([scores.best("tower"), scores.best("time"), scores.best("no such")], [11, 59, null]);
    assert.equal(around.said.length, 7, "Minato hears of every score");
  });

  test("what is not a number is no score", async () => {
    const minato = await start({ kept: { scores: new Map([["tower", board("higher")]]) } });
    assert.deepEqual([minato.scores.submit("tower", NaN), minato.scores.submit("tower", Infinity), minato.scores.best("tower")], [false, false, null]);
  });

  test("news from the page never takes back what the game has just reached", async () => {
    const minato = await start({ kept: { scores: new Map([["tower", board("higher", 3)]]) } });
    minato.scores.submit("tower", 8);
    around.send({ type: "reached", scores: new Map([["tower", board("higher", 5)]]) });
    assert.equal(minato.scores.best("tower"), 8);
    around.send({ type: "reached", scores: new Map([["tower", board("higher", 12)]]) });
    assert.equal(minato.scores.best("tower"), 12);
  });
});

describe("saved progress", () => {
  test("what was kept is there at once, and what changes is told", async () => {
    const minato = await start({ kept: { saved: new Map([["level", "7"]]) } });
    const { save } = minato;
    assert.deepEqual([save.getItem("level"), save.getItem("no such")], ["7", null]);
    assert.equal(save.setItem("level", "8"), true);
    save.removeItem("level");
    save.removeItem("level");
    assert.equal(save.getItem("level"), null);
    assert.deepEqual(around.said, [{ type: "save", name: "level", value: "8" }, { type: "save", name: "level", value: null }]);
  });

  test("there is room for a million characters, and what does not fit changes nothing", async () => {
    const warn = mock.method(console, "warn", () => undefined);
    const minato = await start();
    const { save } = minato;
    assert.equal(save.setItem("a", "x".repeat(999_999)), true);
    assert.equal(save.setItem("b", ""), false);
    assert.equal(save.setItem("a", "x".repeat(1_000_000)), false);
    assert.equal(save.getItem("a")?.length, 999_999);
    assert.equal(warn.mock.callCount(), 2);
    save.removeItem("a");
    assert.equal(save.setItem("b", "fits"), true);
  });
});

test("outside Minato everything can be called, stats and saves last as long as the page, and nothing is sent", async () => {
  const minato = await start({ minato: false });
  minato.achievements.unlock("TEN");
  minato.stats.add("crates", 2);
  minato.save.setItem("level", "2");
  assert.deepEqual([minato.scores.submit("tower", 5), minato.scores.best("tower")], [false, null]);
  await soon();
  assert.deepEqual([minato.achievements.list(), minato.stats.get("crates"), minato.save.getItem("level")], [[], 2, "2"]);
  assert.deepEqual([around.said, around.parentHeard], [[], []]);
});

test("every part of a game that connects gets the same connection", async () => {
  const [a, b] = [await start(), await connect()];
  assert.equal(a, b);
  assert.equal(around.parentHeard.length, 1);
});

test("a game made for steamworks.js keeps its calls", async () => {
  around = page({ kept: { achievements: [one("TEN"), earned("OLD")], stats: new Map([["crates", 5]]) } });
  const { achievement, init, stats } = await import("../src/steamworks.ts");
  assert.equal(init(480).achievement, achievement);
  assert.deepEqual([achievement.activate("TEN"), achievement.isActivated("OLD"), achievement.clear("OLD"), achievement.names()], [true, true, false, ["TEN", "OLD"]]);
  assert.deepEqual([stats.getInt("crates"), stats.setInt("crates", 6), stats.getInt("crates"), stats.store()], [5, true, 6, true]);
  await soon();
  assert.deepEqual(around.said, [{ type: "unlock", achievement: "TEN" }, { type: "stat", stat: "crates", set: 6, add: 0 }]);
});
