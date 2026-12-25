import { describe, expect, it } from "vitest";
import { PmxObject } from "babylon-mmd/esm/Loader/Parser/pmxObject";
import type { MmdModelMetadata } from "babylon-mmd/esm/Loader/mmdModelMetadata";
import { expandGroupMorphs } from "./group-morph-expansion";

function group(name: string, indices: number[], ratios: number[]): MmdModelMetadata.GroupMorph {
    return {
        name,
        englishName: name,
        category: PmxObject.Morph.Category.Other,
        type: PmxObject.Morph.Type.GroupMorph,
        indices: Int32Array.from(indices),
        ratios: Float32Array.from(ratios),
    };
}

function leaf(name: string): MmdModelMetadata.VertexMorph {
    return {
        name,
        englishName: name,
        category: PmxObject.Morph.Category.Other,
        type: PmxObject.Morph.Type.VertexMorph,
        morphTargets: [],
    };
}

describe("expandGroupMorphs", () => {
    it("multiplies ratios through nested groups and keeps repeated leaf paths", () => {
        const result = expandGroupMorphs([
            leaf("vertex"),
            group("child", [0], [0.5]),
            group("parent", [1, 0], [0.4, 0.2]),
        ]);

        expect(result.cycleDetected).toBe(false);
        expect(Array.from((result.morphs[2] as MmdModelMetadata.GroupMorph).indices)).toEqual([0, 0]);
        expect(Array.from((result.morphs[2] as MmdModelMetadata.GroupMorph).ratios)).toEqual([0.20000000298023224, 0.20000000298023224]);
    });

    it("cuts self and mutual cycle edges while retaining reachable leaves", () => {
        const result = expandGroupMorphs([
            leaf("vertex"),
            group("self", [1, 0], [1, 0.75]),
            group("first", [3, 0], [0.5, 0.25]),
            group("second", [2, 0], [0.5, 0.5]),
        ]);

        expect(result.cycleDetected).toBe(true);
        expect(Array.from((result.morphs[1] as MmdModelMetadata.GroupMorph).indices)).toEqual([0]);
        expect(Array.from((result.morphs[1] as MmdModelMetadata.GroupMorph).ratios)).toEqual([0.75]);
        expect(Array.from((result.morphs[2] as MmdModelMetadata.GroupMorph).indices)).toEqual([0, 0]);
        expect(Array.from((result.morphs[2] as MmdModelMetadata.GroupMorph).ratios)).toEqual([0.25, 0.25]);
    });
});
