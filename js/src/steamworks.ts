// For a web game that already has Steam achievements through steamworks.js: the same calls, with the same names, kept by Minato.
//
//   import { achievement, stats } from "minato/steamworks";      // was: const { achievement, stats } = steamworks.init(480)
//   achievement.activate("FIRST_TEN");
//
// The achievements' ids and the stats' names are the ones on Steam, in the game's list for Minato. Importing this waits until
// Minato's page has answered, and at most a second.

import { connect } from "./minato.ts";

const minato = await connect();

export const achievement = {
  activate(id: string): boolean { minato.achievements.unlock(id); return minato.live; },
  isActivated: (id: string): boolean => minato.achievements.isUnlocked(id),
  names: (): string[] => minato.achievements.list().map((one) => one.id),
  /** Minato takes nothing back that a player has earned. */
  clear: (_id: string): boolean => false,
};

export const stats = {
  getInt: (name: string): number | null => minato.stats.get(name),
  setInt(name: string, value: number): boolean { minato.stats.set(name, value); return minato.live; },
  /** Minato stores each change by itself. */
  store: (): boolean => minato.live,
  resetAll: (_achievementsToo: boolean): boolean => false,
};

/** What steamworks.js gives a game when it starts. */
export const init = (_appId?: number) => ({ achievement, stats });
