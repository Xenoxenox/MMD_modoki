import { EngineStore } from "@babylonjs/core/Engines/engineStore";

// WebGPU effects may share a buffer between materials, so sample each material
// during its own bind and drop the observers after the frame.
export function readMaterialMorphToonUniforms() {
    const scene = EngineStore.LastCreatedScene;
    const result = { target: null, reference: null };
    const observers = [];
    for (const [key, name] of [["target", "Morph target"], ["reference", "Toon reference"]]) {
        const material = scene.materials.find(item => item.name === name);
        if (!material?.toonTexture) continue;
        const observer = material.onBindObservable.add(mesh => {
            const effect = mesh.subMeshes.find(subMesh => subMesh.getMaterial() === material)?.effect;
            if (!effect?.fragmentSourceCode.includes("mmdApplyToonMorph")) return;
            const buffer = material._uniformBuffer.useUbo
                ? material._uniformBuffer : effect.getPipelineContext().uniformBuffer;
            const data = buffer?.getData();
            if (!data) return;
            const read = (uniform) => {
                const offset = buffer._uniformLocations[uniform];
                return offset === undefined ? null : Array.from(data.subarray(offset, offset + 4));
            };
            result[key] = {
                toon: material.toonTexture.name,
                light: read("toonTextureMultiplicativeColor"),
                shadow: read("toonTextureAdditiveColor"),
                multiply: read("mmdToonMorphMultiply"),
                add: read("mmdToonMorphAdd"),
            };
        });
        observers.push([material, observer]);
    }
    return new Promise(resolve => scene.onAfterRenderObservable.addOnce(() => {
        for (const [material, observer] of observers) material.onBindObservable.remove(observer);
        resolve(result);
    }));
}
