import { mkdir, writeFile } from "node:fs/promises";
import { writePmx } from "./generate-external-parent-test-models.mjs";

const output = new URL("../test/fixtures/zero-alpha-material/", import.meta.url);
const vertices = [];
const materialGroups = [["Front plate", 1, -0.015, 0], ["Back plate", 3, 0, 1]].map(([name, halfWidth, z, alpha]) => {
    const start = vertices.length;
    for (const [x, y] of [[-halfWidth, 6], [halfWidth, 6], [halfWidth, 11], [-halfWidth, 11]]) {
        vertices.push({ position: [x, y, z], normal: [0, 0, -1], uv: [0, 0] });
    }
    return {
        name, englishName: name, indices: [start, start + 2, start + 1, start, start + 3, start + 2],
        diffuse: [0.7, 0.5, 0.4, alpha], ambient: [0, 0, 0], edge: name === "Front plate", doubleSided: true,
    };
});
await mkdir(output, { recursive: true });
await writeFile(new URL("plates.pmx", output), writePmx({
    modelName: "Zero-alpha material fixture",
    englishModelName: "Zero-alpha material fixture",
    comment: "",
    vertices,
    materialGroups,
    materialMorphs: [{ name: "Reveal plate", materialIndex: 0, operation: "add", diffuse: [0, 0, 0, 1], toon: [0, 0, 0, 0] }],
    groupMorphs: [
        { name: "Reveal helper", category: 0, elements: [{ index: 0, ratio: 1 }] },
        { name: "Reveal group", elements: [{ index: 1, ratio: 1 }] },
    ],
}));
