import { getLocale, t } from "../i18n";
import type { MmdModelHeaderPreview } from "../shared/mmd-model-header";

export type ModelCommentConfirmation = "confirmed" | "remembered";

const STORAGE_KEY = "mmd_modoki.modelComment.confirmedFingerprints.v1";
const MAX_FINGERPRINTS = 200;

export async function modelNoticeFingerprint(header: MmdModelHeaderPreview): Promise<string> {
    const tuple = [header.format, header.version, header.modelName, header.englishModelName, header.comment, header.englishComment];
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(tuple)));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function readFingerprints(): string[] {
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
        if (stored?.version !== 1 || Object.keys(stored).length !== 2 || !Array.isArray(stored.fingerprints) || stored.fingerprints.length > MAX_FINGERPRINTS) return [];
        const fingerprints: unknown[] = stored.fingerprints;
        if (!fingerprints.every((digest): digest is string => typeof digest === "string" && digest.length === 64 && /^[0-9a-f]{64}$/.test(digest))) return [];
        if (new Set(fingerprints).size !== fingerprints.length) return [];
        return fingerprints;
    } catch {
        return [];
    }
}

export type ModelCommentNoticeContent = {
    title: string;
    comment: string;
    formatVersion: string;
};

export function resolveModelCommentNoticeContent(
    header: MmdModelHeaderPreview,
    preferEnglish: boolean,
): ModelCommentNoticeContent {
    const primaryComment = preferEnglish ? header.englishComment : header.comment;
    const fallbackComment = preferEnglish ? header.comment : header.englishComment;
    const primaryName = preferEnglish ? header.englishModelName : header.modelName;
    const fallbackName = preferEnglish ? header.modelName : header.englishModelName;
    return {
        title: primaryName.trim() || fallbackName.trim() || t("viewport.modelComment.unnamed"),
        comment: primaryComment.trim() || fallbackComment.trim() || t("viewport.modelComment.noComment"),
        formatVersion: `${header.format.toUpperCase()} ver${header.version}`,
    };
}

export class ModelCommentNoticeController {
    private readonly root: HTMLElement | null;
    private readonly title: HTMLElement | null;
    private readonly meta: HTMLElement | null;
    private readonly body: HTMLElement | null;
    private readonly closeButton: HTMLButtonElement | null;
    private readonly okButton: HTMLButtonElement | null;
    private readonly cancelButton: HTMLButtonElement | null;
    private pendingResolve: ((confirmed: boolean) => void) | null = null;
    private currentHeader: MmdModelHeaderPreview | null = null;
    private readonly waitingListeners = new Set<(waiting: boolean) => void>();
    private confirmationRequest = 0;
    private fallbackFingerprints: string[] | null = null;

    constructor() {
        this.root = document.getElementById("model-comment-notice");
        this.title = document.getElementById("model-comment-notice-title");
        this.meta = document.getElementById("model-comment-notice-meta");
        this.body = document.getElementById("model-comment-notice-body");
        this.closeButton = document.getElementById("model-comment-notice-close") as HTMLButtonElement | null;
        this.okButton = document.getElementById("model-comment-notice-ok") as HTMLButtonElement | null;
        this.cancelButton = document.getElementById("model-comment-notice-cancel") as HTMLButtonElement | null;
        this.closeButton?.addEventListener("click", () => this.finish(false));
        this.okButton?.addEventListener("click", () => this.finish(true));
        this.cancelButton?.addEventListener("click", () => this.finish(false));
        document.addEventListener("keydown", (event) => {
            if (!this.pendingResolve) return;
            if (event.key === "Escape") {
                event.preventDefault();
                this.finish(false);
            }
        });
    }

    public async confirm(header: MmdModelHeaderPreview): Promise<ModelCommentConfirmation | null> {
        const request = ++this.confirmationRequest;
        this.finish(false);
        const fingerprint = await modelNoticeFingerprint(header);
        if (request !== this.confirmationRequest) return null;
        const fingerprints = this.fallbackFingerprints ?? readFingerprints();
        if (fingerprints.includes(fingerprint)) {
            this.remember(fingerprint, fingerprints);
            return "remembered";
        }
        if (!this.root) return null;
        this.currentHeader = header;
        this.render();
        this.root.hidden = false;
        this.okButton?.focus();
        const confirmed = await new Promise<boolean>((resolve) => {
            this.pendingResolve = resolve;
            for (const listener of this.waitingListeners) listener(true);
        });
        if (!confirmed) return null;
        this.remember(fingerprint, this.fallbackFingerprints ?? readFingerprints());
        return "confirmed";
    }

    private remember(fingerprint: string, fingerprints: string[]): void {
        const next = fingerprints.filter(digest => digest !== fingerprint);
        next.push(fingerprint);
        if (next.length > MAX_FINGERPRINTS) next.shift();
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, fingerprints: next }));
            this.fallbackFingerprints = null;
        } catch {
            this.fallbackFingerprints = next;
        }
    }

    public isAwaitingConfirmation(): boolean { return this.pendingResolve !== null; }

    public onWaitingChanged(listener: (waiting: boolean) => void): () => void {
        this.waitingListeners.add(listener);
        return () => { this.waitingListeners.delete(listener); };
    }

    public refreshLocale(): void {
        if (!this.currentHeader || !this.pendingResolve) return;
        this.render();
    }

    private render(): void {
        if (!this.currentHeader || !this.title || !this.meta || !this.body) return;
        const content = resolveModelCommentNoticeContent(this.currentHeader, getLocale() === "en");
        this.title.textContent = t("viewport.modelComment.title", { name: content.title });
        this.meta.textContent = content.formatVersion;
        this.body.textContent = content.comment;
        this.body.scrollTop = 0;
        if (this.okButton) this.okButton.textContent = t("viewport.modelComment.ok");
        if (this.cancelButton) this.cancelButton.textContent = t("viewport.modelComment.cancel");
    }

    private finish(confirmed: boolean): void {
        const resolve = this.pendingResolve;
        this.pendingResolve = null;
        this.currentHeader = null;
        if (this.root) this.root.hidden = true;
        if (resolve) for (const listener of this.waitingListeners) listener(false);
        resolve?.(confirmed);
    }
}
