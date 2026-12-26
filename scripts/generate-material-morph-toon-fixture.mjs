import { mkdir, writeFile } from "node:fs/promises";
import { writePmx } from "./generate-external-parent-test-models.mjs";

const output = new URL("../test/fixtures/material-morph-toon/", import.meta.url);
const vertices = [];
const materialGroups = ["Morph target", "Toon reference"].map((name, index) => {
    const x = index * 4 - 2;
    const start = vertices.length;
    for (const position of [[x - 1.5, 6, 0], [x + 1.5, 6, 0], [x, 11, 0]]) {
        vertices.push({ position, normal: [0, 0, -1], uv: [0, 0] });
    }
    return {
        name, englishName: name, indices: [start, start + 2, start + 1],
        diffuse: [0.8, 0.7, 0.6, 1], ambient: [0, 0, 0], edge: false, doubleSided: true,
    };
});

await mkdir(output, { recursive: true });
await writeFile(new URL("material-morph-toon.pmx", output), writePmx({
    modelName: "Material morph Toon fixture",
    englishModelName: "Material morph Toon fixture",
    comment: "",
    vertices,
    materialGroups,
    // The PMX writer assigns shared Toon 1 by default. Keep alpha opaque so the
    // target continues binding uniforms when the RGB multiplier reaches zero.
    materialMorphs: [{ name: "Toon multiply", materialIndex: 0, diffuse: [0, 0, 0, 1], toon: [0, 0, 0, 1] }],
    groupMorphs: [{ name: "Toon group", elements: [{ index: 0, ratio: 1 }] }],
}));
