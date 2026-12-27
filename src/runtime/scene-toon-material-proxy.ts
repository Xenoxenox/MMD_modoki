import type { MmdStandardMaterial } from "babylon-mmd/esm/Loader/mmdStandardMaterial";
import type { Vec4 } from "babylon-mmd/esm/Loader/Parser/mmdTypes";
import { StandardMaterialProxy } from "babylon-mmd/esm/Runtime/standardMaterialProxy";

const identity = { multiply: [1, 1, 1, 1], add: [0, 0, 0, 0] } as const;
type ToonMorphColors = { multiply: Vec4; add: Vec4 };
const toonMorphColors = new WeakMap<MmdStandardMaterial, ToonMorphColors>();

export function getToonMorphColors(material: MmdStandardMaterial) {
    return toonMorphColors.get(material) ?? identity;
}

export class SceneToonMaterialProxy extends StandardMaterialProxy {
    private readonly initialEdgeColor: Vec4;
    private readonly initialEdgeSize: number;

    constructor(private readonly material: MmdStandardMaterial) {
        // The app owns draw-range visibility. The upstream proxy must not hide
        // entire meshes, which can contain other materials or be hidden by the user.
        super(material, []);
        this.initialEdgeColor = [material.outlineColor.r, material.outlineColor.g, material.outlineColor.b, material.outlineAlpha];
        this.initialEdgeSize = material.outlineWidth;
        this.reset();
    }

    public override reset(): void {
        super.reset();
        for (let i = 0; i < 4; i++) this.edgeColor[i] = this.initialEdgeColor[i];
        this.edgeSize = this.initialEdgeSize;
        this.textureMultiplicativeColor.fill(1);
        this.textureAdditiveColor.fill(0);
        this.sphereTextureMultiplicativeColor.fill(1);
        this.sphereTextureAdditiveColor.fill(0);
        this.toonTextureMultiplicativeColor.fill(1);
        this.toonTextureAdditiveColor.fill(0);
    }

    public override applyChanges(): void {
        super.applyChanges();
        const material = this.material;
        material.outlineColor.set(this.edgeColor[0], this.edgeColor[1], this.edgeColor[2]);
        material.outlineAlpha = this.edgeColor[3];
        material.outlineWidth = this.edgeSize;
        material.textureMultiplicativeColor.set(...this.textureMultiplicativeColor);
        material.textureAdditiveColor.set(...this.textureAdditiveColor);
        material.sphereTextureMultiplicativeColor.set(...this.sphereTextureMultiplicativeColor);
        material.sphereTextureAdditiveColor.set(...this.sphereTextureAdditiveColor);
        if (!material.toonTexture) {
            // Keep the original proxy behavior on the Toon-less path.
            material.toonTextureMultiplicativeColor.set(...this.toonTextureMultiplicativeColor);
            material.toonTextureAdditiveColor.set(...this.toonTextureAdditiveColor);
        }
        // The built-in shader binds these separately from the scene's Toon colors.
        let colors = toonMorphColors.get(material);
        if (!colors) {
            colors = { multiply: [1, 1, 1, 1], add: [0, 0, 0, 0] };
            toonMorphColors.set(material, colors);
        }
        for (let i = 0; i < 4; i++) {
            colors.multiply[i] = this.toonTextureMultiplicativeColor[i];
            colors.add[i] = this.toonTextureAdditiveColor[i];
        }
    }
}
