import { AutomationError } from "./diagnostics";

export type ViewportRect = { x: number; y: number; width: number; height: number };
export type ViewportCaptureSource = "composited" | "explicit_render";

export function resolveViewportRect(rect: ViewportRect | undefined, lastValid: ViewportRect | undefined, minimized: boolean): ViewportRect {
    if (!rect) throw new AutomationError("CAPTURE_UNAVAILABLE", { reason: "viewport_missing" });
    const { x, y, width, height } = rect;
    if (width >= 1 && height >= 1) return { x, y, width, height };
    if (minimized && lastValid) return lastValid;
    throw new AutomationError("CAPTURE_UNAVAILABLE", { reason: "invalid_rect" });
}
