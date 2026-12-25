import { describe, expect, it } from "vitest";
import { projectMorphInspectionItem } from "./morph-inspection";

describe("projectMorphInspectionItem", () => {
    it("adds panel metadata while preserving existing MCP fields", () => {
        const item = { index: 3, name: "Hidden helper", weight: 0.4, nameUnique: true, editable: true, editBlockedReason: null };
        expect(projectMorphInspectionItem(item, 0)).toEqual({ ...item, category: 0, panelVisible: false });
        expect(projectMorphInspectionItem(item, 4)).toEqual({ ...item, category: 4, panelVisible: true });
    });
});
