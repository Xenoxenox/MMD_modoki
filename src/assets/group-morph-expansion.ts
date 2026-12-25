import { PmxObject } from "babylon-mmd/esm/Loader/Parser/pmxObject";
import type { MmdModelMetadata } from "babylon-mmd/esm/Loader/mmdModelMetadata";

export function expandGroupMorphs(morphs: readonly MmdModelMetadata.Morph[]): {
    morphs: readonly MmdModelMetadata.Morph[];
    cycleDetected: boolean;
} {
    let cycleDetected = false;
    const expanded = morphs.map((morph, morphIndex) => {
        if (morph.type !== PmxObject.Morph.Type.GroupMorph) return morph;

        const indices: number[] = [];
        const ratios: number[] = [];
        const path = new Set<number>([morphIndex]);
        const stack: Array<{ index: number; ratio: number; next: number }> = [
            { index: morphIndex, ratio: 1, next: 0 },
        ];
        while (stack.length > 0) {
            const current = stack[stack.length - 1];
            const group = morphs[current.index];
            if (group?.type !== PmxObject.Morph.Type.GroupMorph || current.next >= group.indices.length) {
                path.delete(current.index);
                stack.pop();
                continue;
            }

            const elementIndex = current.next++;
            const childIndex = group.indices[elementIndex];
            const child = morphs[childIndex];
            const ratio = current.ratio * group.ratios[elementIndex];
            if (!child) continue;
            if (child.type === PmxObject.Morph.Type.GroupMorph) {
                if (path.has(childIndex)) {
                    cycleDetected = true;
                    continue;
                }
                path.add(childIndex);
                stack.push({ index: childIndex, ratio, next: 0 });
            } else {
                indices.push(childIndex);
                ratios.push(ratio);
            }
        }
        return { ...morph, indices: Int32Array.from(indices), ratios: Float32Array.from(ratios) };
    });
    return { morphs: expanded, cycleDetected };
}
