// The Tooltip's Escape key. The suite has no DOM, so React's hooks are stood in for: `state.pos` is what a hover would
// have set, effects run at once, and `document` is a bare EventTarget.
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Tooltip } from "@/components/Tooltip";

const state = vi.hoisted(() => ({ pos: null as object | null, cleanups: [] as (() => void)[] }));

vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useId: () => "tip",
  useRef: () => ({ current: null }),
  useState: () => [state.pos, (next: object | null) => (state.pos = next)],
  useEffect: (effect: () => (() => void) | undefined) => {
    const cleanup = effect();
    if (cleanup) state.cleanups.push(cleanup);
  },
}));
vi.mock("react-dom", () => ({ createPortal: (node: ReactNode) => node }));

/** A key pressed while focus is somewhere outside the tooltip: only the document sees it. */
function press(key: string) {
  const event = Object.assign(new Event("keydown", { cancelable: true }), { key });
  document.dispatchEvent(event);
  return event;
}

afterEach(() => {
  vi.unstubAllGlobals();
  state.cleanups = [];
});

// Audit pack-argus-handbook-8db9a59f34: the handler sat on the wrapper, which a key pressed elsewhere never reaches.
describe("Tooltip", () => {
  const open = () => ({ x: 0, y: 0, below: false, host: {} });

  it("closes on Escape when hover opened it, and cancels the key so a dialog around it stays open", () => {
    vi.stubGlobal("document", new EventTarget());
    state.pos = open();
    Tooltip({ text: "tip", children: null });
    expect(press("a").defaultPrevented).toBe(false);
    expect(state.pos).not.toBeNull();
    expect(press("Escape").defaultPrevented).toBe(true);
    expect(state.pos).toBeNull();
  });

  it("leaves Escape alone while it is closed", () => {
    vi.stubGlobal("document", new EventTarget());
    state.pos = null;
    Tooltip({ text: "tip", children: null });
    expect(press("Escape").defaultPrevented).toBe(false);

    state.pos = open();
    Tooltip({ text: "tip", children: null });
    for (const cleanup of state.cleanups) cleanup();
    expect(press("Escape").defaultPrevented).toBe(false);
  });
});
