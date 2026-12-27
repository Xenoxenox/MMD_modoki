import { EngineStore } from "@babylonjs/core/Engines/engineStore";

// Observe a real frame without altering draw state or judging rendered pixels.
export function readMaterialDrawSubmissions(materialNames) {
    const scene = EngineStore.LastCreatedScene;
    const submitted = materialNames.map(() => false);
    const observers = materialNames.flatMap((name, index) => {
        const material = scene.materials.find(item => item.name === name);
        if (!material) return [];
        return [[material, material.onBindObservable.add(() => { submitted[index] = true; })]];
    });
    return new Promise(resolve => scene.onAfterRenderObservable.addOnce(() => {
        for (const [material, observer] of observers) material.onBindObservable.remove(observer);
        resolve(submitted);
    }));
}
