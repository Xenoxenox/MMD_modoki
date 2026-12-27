import { nativeImage, type BrowserWindow, type NativeImage } from "electron";
import type { AutomationViewportFrame } from "../../automation/contracts";
import { AutomationError } from "../../automation/diagnostics";
import type { ViewportCaptureSource, ViewportRect } from "../../automation/viewport-layout";

export function assertViewportCaptureWindow(window: Pick<BrowserWindow, "isDestroyed" | "isMinimized" | "isVisible">): void {
    if (window.isDestroyed()) throw new AutomationError("CAPTURE_UNAVAILABLE", { reason: "window_destroyed" });
    if (!window.isMinimized() && !window.isVisible()) throw new AutomationError("CAPTURE_UNAVAILABLE", { reason: "window_hidden" });
}

export async function captureViewportImage(window: BrowserWindow, rect: ViewportRect, maxEdge: number, frame?: AutomationViewportFrame): Promise<{ picture: NativeImage; captureSource: ViewportCaptureSource }> {
    assertViewportCaptureWindow(window);
    if (!rect || ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.width < 1 || rect.height < 1) throw new AutomationError("CAPTURE_UNAVAILABLE", { reason: "invalid_rect" });
    if (frame) {
        const pixels = Buffer.from(frame.pixels.buffer, frame.pixels.byteOffset, frame.pixels.byteLength);
        // The IPC buffer belongs to this capture; Skia's bitmap input is BGRA, not renderer RGBA.
        for (let i = 0; i < pixels.length; i += 4) {
            const red = pixels[i];
            pixels[i] = pixels[i + 2];
            pixels[i + 2] = red;
        }
        const picture = nativeImage.createFromBitmap(pixels, { width: frame.width, height: frame.height });
        if (picture.isEmpty()) throw new AutomationError("CAPTURE_UNAVAILABLE", { reason: "empty_image" });
        const ratio = frame.pixelRatio ?? 1;
        const width = Math.round(rect.width * ratio);
        const height = Math.round(rect.height * ratio);
        return { picture: fitCaptureImage(picture, width, height, maxEdge), captureSource: "explicit_render" };
    }
    const zoom = window.webContents.getZoomFactor();
    const [width, height] = window.getContentSize();
    const x = Math.max(0, Math.round(rect.x * zoom));
    const y = Math.max(0, Math.round(rect.y * zoom));
    const w = Math.min(width - x, Math.round(rect.width * zoom));
    const h = Math.min(height - y, Math.round(rect.height * zoom));
    if (![x, y, w, h].every(Number.isFinite) || w < 1 || h < 1) throw new AutomationError("CAPTURE_UNAVAILABLE", { reason: "invalid_rect" });
    const picture = await window.webContents.capturePage({ x, y, width: w, height: h });
    if (picture.isEmpty()) throw new AutomationError("CAPTURE_UNAVAILABLE", { reason: "empty_image" });
    const { width: imageWidth, height: imageHeight } = picture.getSize();
    return { picture: Math.max(imageWidth, imageHeight) <= maxEdge ? picture
        : picture.resize(imageWidth >= imageHeight ? { width: maxEdge } : { height: maxEdge }), captureSource: "composited" };
}

function fitCaptureImage(picture: NativeImage, width: number, height: number, maxEdge: number): NativeImage {
    if (Math.max(width, height) > maxEdge) return picture.resize(width >= height ? { width: maxEdge } : { height: maxEdge });
    const original = picture.getSize();
    return width === original.width && height === original.height ? picture : picture.resize({ width, height });
}
