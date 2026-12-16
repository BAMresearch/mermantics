// Local storage shared across workspaces.
export const MINE_KEY = "mermantics-my-patterns";
export const WHEEL_KEY = "mermantics.wheel";
// Still reserved because startup clears the old section preference.
export const OLD_CHOSEN_KEY = "mermantics-mode";

export const reservedStorage = { local: [MINE_KEY, OLD_CHOSEN_KEY, WHEEL_KEY] } as const;
