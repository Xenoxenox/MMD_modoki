import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MmdStandardMaterial } from "babylon-mmd/esm/Loader/mmdStandardMaterial";
import { describe, expect, it, vi } from "vitest";
import { SwitchableMaterialProxy } from "../runtime/switchable-material-proxy";
import { MaterialVisibilityController } from "./material-visibility-controller";

describe("material draw visibility", () => {
    it("excludes a zero-alpha material on load even when the mesh and material are shown", () => {
        const engine = new NullEngine();
        const scene = new Scene(engine);
        try {
            const mesh = MeshBuilder.CreateBox("model", {}, scene);
            const material = new PBRMaterial("material", scene);
            material.alpha = 0;
            mesh.material = material;
            new MaterialVisibilityController().sync([mesh], () => true);
            expect(mesh.subMeshes).toHaveLength(0);
            expect(mesh.isVisible).toBe(true);
            expect(material.alpha).toBe(0);
        } finally { scene.dispose(); engine.dispose(); }
    });
    it("follows effective alpha reversibly without overriding the user's hide toggle", () => {
        const engine = new NullEngine();
        const scene = new Scene(engine);
        try {
            const mesh = MeshBuilder.CreateBox("model", {}, scene);
            const material = new PBRMaterial("material", scene);
            material.transparencyMode = 0;
            mesh.material = material;
            const ranges = mesh.subMeshes;
            const proxy = new SwitchableMaterialProxy(material);
            const controller = new MaterialVisibilityController();
            let shown = false;
            SwitchableMaterialProxy.observeAlphaVisibility(material, () => controller.sync([mesh], () => shown));
            controller.sync([mesh], () => shown);
            expect(mesh.subMeshes).toEqual([]);
            expect(material.alpha).toBe(1);
            proxy.diffuse[3] = 0;
            proxy.applyChanges();
            expect(mesh.subMeshes).toEqual([]);
            proxy.diffuse[3] = 0.4;
            proxy.applyChanges();
            expect(mesh.subMeshes).toEqual([]);
            shown = true;
            controller.sync([mesh], () => shown);
            expect(mesh.subMeshes).toBe(ranges);
            expect(material.alpha).toBe(0.4);
            proxy.diffuse[3] = 0;
            proxy.applyChanges();
            expect(mesh.subMeshes).toEqual([]);
            expect(mesh.isVisible).toBe(true);
            proxy.reset();
            proxy.applyChanges();
            expect(mesh.subMeshes).toBe(ranges);
        } finally { scene.dispose(); engine.dispose(); }
    });

    it("excludes only the zero-alpha range from mesh, shadow and outline submission", () => {
        const engine = new NullEngine();
        const scene = new Scene(engine);
        try {
            const mesh = MeshBuilder.CreateBox("model", {}, scene);
            mesh.releaseSubMeshes();
            const front = new SubMesh(0, 0, 24, 0, 18, mesh);
            const back = new SubMesh(1, 0, 24, 18, 18, mesh);
            const multi = new MultiMaterial("multi", scene);
            const hidden = new MmdStandardMaterial("front", scene);
            hidden.alpha = 0;
            hidden.renderOutline = true;
            hidden.outlineAlpha = 0.8;
            multi.subMaterials = [hidden, new MmdStandardMaterial("back", scene)];
            mesh.material = multi;
            const shadow = new ShadowGenerator(16, new DirectionalLight("light", Vector3.Down(), scene));
            shadow.addShadowCaster(mesh);
            const shadowRanges = () => shadow.getShadowMap()?.renderList?.flatMap(caster => caster.subMeshes);
            const outlineRanges = () => mesh.subMeshes.filter(range => range.getMaterial() === hidden && hidden.renderOutline);
            const controller = new MaterialVisibilityController();
            controller.sync([mesh], () => true);
            expect(mesh.subMeshes).toEqual([back]);
            expect(shadowRanges()).toEqual([back]);
            expect(outlineRanges()).toEqual([]);
            hidden.alpha = 1;
            controller.sync([mesh], () => true);
            expect(mesh.subMeshes).toEqual([front, back]);
            expect(shadowRanges()).toEqual([front, back]);
            expect(outlineRanges()).toEqual([front]);
            expect(hidden.outlineAlpha).toBe(0.8);
        } finally { scene.dispose(); engine.dispose(); }
    });

    it("filters MultiMaterial ranges independently and re-evaluates replaced materials", () => {
        const engine = new NullEngine();
        const scene = new Scene(engine);
        try {
            const mesh = MeshBuilder.CreateBox("accessory", {}, scene);
            mesh.releaseSubMeshes();
            const a = new SubMesh(0, 0, 24, 0, 18, mesh);
            const b = new SubMesh(1, 0, 24, 18, 18, mesh);
            const material = new MultiMaterial("multi", scene);
            const first = new PBRMaterial("first", scene);
            const second = new PBRMaterial("second", scene);
            material.subMaterials = [first, second];
            mesh.material = material;
            const controller = new MaterialVisibilityController();
            controller.sync([mesh], value => value !== first);
            expect(mesh.subMeshes).toEqual([b]);
            expect([a.indexStart, a.indexCount, b.indexStart, b.indexCount]).toEqual([0, 18, 18, 18]);
            controller.sync([mesh], () => false);
            expect(mesh.subMeshes).toEqual([]);
            material.subMaterials = [second, first];
            const resetA = vi.spyOn(a, "resetDrawCache");
            controller.sync([mesh], value => value !== first);
            expect(mesh.subMeshes).toEqual([a]);
            expect(resetA).toHaveBeenCalledTimes(1);
            controller.sync([mesh], () => true);
            expect(mesh.subMeshes).toEqual([a, b]);
            const disposeA = vi.spyOn(a, "dispose");
            const disposeB = vi.spyOn(b, "dispose");
            controller.sync([mesh], value => value !== first);
            mesh.dispose();
            expect(disposeA).toHaveBeenCalledTimes(1);
            expect(disposeB).toHaveBeenCalledTimes(1);
        } finally { scene.dispose(); engine.dispose(); }
    });
});
