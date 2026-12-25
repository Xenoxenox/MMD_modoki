import { isMorphPanelVisible } from "../shared/morph-panel-visibility";

export type MorphInspectionBase = {
    index: number;
    name: string;
    weight: number | null;
    nameUnique: boolean;
    editable: boolean;
    editBlockedReason: string | null;
};

export function projectMorphInspectionItem(item: MorphInspectionBase, category: number) {
    return { ...item, category, panelVisible: isMorphPanelVisible(category) };
}
