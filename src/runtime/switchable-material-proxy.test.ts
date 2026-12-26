import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MmdStandardMaterial } from "babylon-mmd/esm/Loader/mmdStandardMaterial";
import { describe, expect, it, vi } from "vitest";
import { applyToonShadowInfluenceToMeshes } from "../scene/light-shadow-controller";
import { SwitchableMaterialProxy } from "./switchable-material-proxy";
import { getToonMorphColors } from "./scene-toon-material-proxy";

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
        markMaterialShaderDirty: vi.fn(),
    } as unknown as SceneShadingHost, [mesh]);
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
            for (const [weight, multiply] of [[0.001, 0.999], [1, 0], [0, 1]]) {
                applyMultiplyMorph(proxy, weight);
                expect(sceneShadingForShader(material)).toEqual(before);
                expect(getToonMorphColors(material)).toEqual({
                    multiply: [multiply, multiply, multiply, multiply], add: [0, 0, 0, 0],
                });
            }
        });
    });

    it("keeps a new scene shadow color during and after an active Toon morph", () => {
        withToonMaterial((material, mesh) => {
            applySceneShading(mesh);
            const proxy = new SwitchableMaterialProxy(material, []);
            applyMultiplyMorph(proxy, 1);
            applySceneShading(mesh, new Color3(0.7, 0.2, 0.1));
            expect(sceneShadingForShader(material).shadow).toEqual([0.7, 0.2, 0.1, 0.75]);
            expect(getToonMorphColors(material).multiply).toEqual([0, 0, 0, 0]);
            applyMultiplyMorph(proxy, 0);
            expect(sceneShadingForShader(material).shadow).toEqual([0.7, 0.2, 0.1, 0.75]);
        });
    });

    it("preserves an authored nonuniform Toon multiply and an independent add", () => {
        withToonMaterial((material, mesh) => {
            applySceneShading(mesh);
            const proxy = new SwitchableMaterialProxy(material, []);
            proxy.toonTextureMultiplicativeColor[1] = 0.6;
            proxy.toonTextureAdditiveColor[0] = 0.2;
            proxy.toonTextureAdditiveColor[2] = -0.1;
            proxy.applyChanges();
            expect(getToonMorphColors(material)).toEqual({ multiply: [1, 0.6, 1, 1], add: [0.2, 0, -0.1, 0] });
            expect(sceneShadingForShader(material).shadow).toEqual([0.2, 0.3, 0.4, 0.75]);
            applyMultiplyMorph(proxy, 0);
            expect(getToonMorphColors(material)).toEqual({ multiply: [1, 1, 1, 1], add: [0, 0, 0, 0] });
        });
    });

    it("preserves the existing material morph behavior without a Toon texture", () => {
        withToonMaterial((material, mesh) => {
            material.toonTexture?.dispose();
            material.toonTexture = null;
            applySceneShading(mesh);
            const proxy = new SwitchableMaterialProxy(material, []);
            proxy.diffuse[1] = 0.4;
            proxy.toonTextureAdditiveColor[2] = 0.3;
            proxy.applyChanges();
            expect(material.diffuseColor.g).toBe(0.4);
            expect(material.toonTextureAdditiveColor.asArray()).toEqual([0, 0, 0.3, 0]);
            expect(getToonMorphColors(material).add).toEqual([0, 0, 0, 0]);
            applyMultiplyMorph(proxy, 0);
            expect(material.diffuseColor.g).toBe(1);
            expect(material.toonTextureAdditiveColor.asArray()).toEqual([0, 0, 0, 0]);
        });
    });

    it("retargets the morph without copying either material's scene Toon shading", () => {
        withToonMaterial((first, mesh, scene) => {
            applySceneShading(mesh);
            const second = new MmdStandardMaterial("second", scene);
            second.toonTexture = first.toonTexture;
            const secondMesh = new Mesh("second mesh", scene);
            secondMesh.material = second;
            applySceneShading(secondMesh, new Color3(0.5, 0.6, 0.7));
            const proxy = new SwitchableMaterialProxy(first, []);
            applyMultiplyMorph(proxy, 1);
            SwitchableMaterialProxy.retarget(first, second);
            expect(getToonMorphColors(second).multiply).toEqual([1, 1, 1, 1]);
            applyMultiplyMorph(proxy, 0.5);
            expect(getToonMorphColors(first).multiply).toEqual([0, 0, 0, 0]);
            expect(getToonMorphColors(second).multiply).toEqual([0.5, 0.5, 0.5, 0.5]);
            SwitchableMaterialProxy.retarget(second, first);
            expect(getToonMorphColors(first).multiply).toEqual([1, 1, 1, 1]);
            expect(sceneShadingForShader(first).shadow).toEqual([0.2, 0.3, 0.4, 0.75]);
            expect(sceneShadingForShader(second).shadow).toEqual([0.5, 0.6, 0.7, 0.75]);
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
