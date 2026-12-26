import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MmdStandardMaterial } from "babylon-mmd/esm/Loader/mmdStandardMaterial";
import { describe, expect, it } from "vitest";
import { applyToonShadowInfluenceToMeshes } from "../scene/light-shadow-controller";
import { SwitchableMaterialProxy } from "./switchable-material-proxy";

type SceneShadingHost = Parameters<typeof applyToonShadowInfluenceToMeshes>[0];

function withToonMaterial(test: (material: MmdStandardMaterial, mesh: Mesh, scene: Scene) => void) {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
        const material = new MmdStandardMaterial("toon", scene);
        material.toonTexture = new Texture(null, scene);
        const mesh = new Mesh("toon mesh", scene);
        mesh.material = material;
        test(material, mesh, scene);
    } finally { scene.dispose(); engine.dispose(); }
}

function applySceneShading(mesh: Mesh, shadowColor = new Color3(0.2, 0.3, 0.4)) {
    applyToonShadowInfluenceToMeshes({
        lightColorScaleValue: new Color3(1.2, 1.3, 1.4),
        lightFlatStrengthValue: 0.6,
        shadowGroundColorValue: shadowColor,
        toonShadowInfluenceValue: 0.75,
        markMaterialShaderDirty: () => {},
    } as SceneShadingHost, [mesh]);
}

function sceneShadingForShader(material: MmdStandardMaterial) {
    return {
        light: material.toonTextureMultiplicativeColor.asArray(),
        shadow: material.toonTextureAdditiveColor.asArray(),
    };
}

function applyMultiplyMorph(proxy: SwitchableMaterialProxy, weight: number) {
    proxy.reset();
    proxy.toonTextureMultiplicativeColor.fill(1 - weight);
    proxy.applyChanges();
}

describe("switchable material morph bridge", () => {
    it("restores scene Toon shading after a material morph passes through 0.001 and 1", () => {
        withToonMaterial((material, mesh) => {
            applySceneShading(mesh);
            const before = sceneShadingForShader(material);
            expect(before).toEqual({ light: [1.2, 1.3, 1.4, 0.6], shadow: [0.2, 0.3, 0.4, 0.75] });
            const proxy = new SwitchableMaterialProxy(material, []);
            applyMultiplyMorph(proxy, 0.001);
            applyMultiplyMorph(proxy, 1);
            applyMultiplyMorph(proxy, 0);
            expect(sceneShadingForShader(material)).toEqual(before);
        });
    });
    it("retargets a retained proxy and restores each material's unmorphed baseline", () => {
        const engine = new NullEngine();
        const scene = new Scene(engine);
        try {
            const a = new PBRMaterial("a", scene);
            const b = new PBRMaterial("b", scene);
            a.albedoColor.set(0.2, 0.3, 0.4);
            b.albedoColor.set(0.7, 0.8, 0.9);
            const bridge = new SwitchableMaterialProxy(a, []);
            bridge.diffuse[0] = 0.5;
            bridge.applyChanges();
            SwitchableMaterialProxy.retarget(a, b);
            bridge.diffuse[0] += 0.1;
            bridge.applyChanges();
            expect(a.albedoColor.r).toBe(0.5);
            expect(b.albedoColor.r).toBeCloseTo(0.8);
            SwitchableMaterialProxy.retarget(b, a);
            bridge.reset();
            bridge.applyChanges();
            expect(a.albedoColor.r).toBe(0.2);
            expect(b.albedoColor.r).toBeCloseTo(0.8);
        } finally { scene.dispose(); engine.dispose(); }
    });
});
