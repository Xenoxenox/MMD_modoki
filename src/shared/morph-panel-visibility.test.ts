import { describe, expect, it } from "vitest";
import { isMorphPanelVisible } from "./morph-panel-visibility";

describe("isMorphPanelVisible", () => {
    it("hides only PMX system category 0", () => {
        expect([0, 1, 2, 3, 4].map(isMorphPanelVisible)).toEqual([false, true, true, true, true]);
    });
});
