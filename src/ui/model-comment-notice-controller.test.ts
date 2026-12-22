import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import type { MmdModelHeaderPreview } from "../shared/mmd-model-header";
import { ModelCommentNoticeController, modelNoticeFingerprint, resolveModelCommentNoticeContent } from "./model-comment-notice-controller";

const header: MmdModelHeaderPreview = {
    format: "pmx",
    version: "2.1",
    modelName: "モデル名",
    englishModelName: "Model name",
    comment: "日本語の注記",
    englishComment: "English notice",
};

describe("resolveModelCommentNoticeContent", () => {
    it("uses the native PMX fields for non-English UI", () => {
        expect(resolveModelCommentNoticeContent(header, false)).toEqual({
            title: "モデル名",
            comment: "日本語の注記",
            formatVersion: "PMX ver2.1",
        });
    });

    it("uses the English PMX fields for English UI", () => {
        expect(resolveModelCommentNoticeContent(header, true)).toEqual({
            title: "Model name",
            comment: "English notice",
            formatVersion: "PMX ver2.1",
        });
    });

    it("falls back across languages", () => {
        expect(resolveModelCommentNoticeContent({ ...header, englishComment: "" }, true).comment).toBe("日本語の注記");
    });
});

const storageKey = "mmd_modoki.modelComment.confirmedFingerprints.v1";

function setupNotice(stored: string | null = null, storageUnavailable = false) {
    const root = { hidden: true };
    const doc = new EventTarget();
    const buttons = new Map(["ok", "cancel", "close"].map(id => [id, Object.assign(new EventTarget(), { focus: () => undefined })]));
    const elements = new Map<string, unknown>([["model-comment-notice", root],
        ...Array.from(buttons, ([id, button]): [string, EventTarget] => [`model-comment-notice-${id}`, button])]);
    vi.stubGlobal("document", Object.assign(doc, { getElementById: (id: string) => elements.get(id) ?? null }));
    vi.stubGlobal("localStorage", {
        getItem: (key: string) => {
            if (storageUnavailable) throw new Error("Storage unavailable");
            return key === storageKey ? stored : null;
        },
        setItem: (key: string, value: string) => {
            if (storageUnavailable) throw new Error("Storage unavailable");
            if (key === storageKey) stored = value;
        },
    });
    const controller = new ModelCommentNoticeController();
    const waiting = vi.fn();
    controller.onWaitingChanged(waiting);
    const respond = async (action: string) => {
        await vi.waitFor(() => expect(root.hidden).toBe(false));
        if (action === "escape") doc.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" }));
        else buttons.get(action)?.dispatchEvent(new Event("click"));
    };
    return { controller, waiting, respond, stored: () => stored, root };
}

afterEach(() => vi.unstubAllGlobals());

describe("Model Notice Fingerprint", () => {
    it("hashes the canonical parsed tuple using SHA-256", async () => {
        const expected = createHash("sha256").update(JSON.stringify([header.format, header.version, header.modelName, header.englishModelName, header.comment, header.englishComment])).digest("hex");
        const reexported = { ...header, path: "different.pmx", geometry: [1, 2, 3] };
        expect(await modelNoticeFingerprint(header)).toBe(expected);
        expect(await modelNoticeFingerprint(reexported)).toBe(expected);
    });

    it.each<Partial<MmdModelHeaderPreview>>([
        { format: "bpmx" }, { format: "pmd" }, { version: "2.0" }, { modelName: "更新" },
        { englishModelName: "Changed name" }, { comment: "利用条件更新" }, { englishComment: "Changed terms" },
    ])("does not equate a changed header field (%j)", async change => {
        expect(await modelNoticeFingerprint({ ...header, ...change })).not.toBe(await modelNoticeFingerprint(header));
    });
});

describe("interactive model notice memory", () => {
    it.each(["cancel", "escape", "close"])("requires a new confirmation after %s", async action => {
        const notice = setupNotice();
        const first = notice.controller.confirm(header);
        await notice.respond(action);
        expect(await first).toBeNull();
        expect(notice.stored()).toBeNull();
        const second = notice.controller.confirm(header);
        await notice.respond("ok");
        expect(await second).toBe("confirmed");
        expect(notice.waiting.mock.calls).toEqual([[true], [false], [true], [false]]);
        const digest = await modelNoticeFingerprint(header);
        expect(JSON.parse(notice.stored() ?? "null")).toEqual({ version: 1, fingerprints: [digest] });
        // A new controller reads only the persisted digest, with no pending wait phase.
        const reloaded = setupNotice(notice.stored());
        expect(await reloaded.controller.confirm(header)).toBe("remembered");
        expect(reloaded.root.hidden).toBe(true);
        expect(reloaded.waiting).not.toHaveBeenCalled();
        expect(reloaded.stored()).toBe(notice.stored());
    });

    it("touches a hit and evicts the least recently used digest on OK", async () => {
        const oldest = await modelNoticeFingerprint(header);
        const nextHeader = { ...header, comment: "Second terms" };
        const nextOldest = await modelNoticeFingerprint(nextHeader);
        const fillers = Array.from({ length: 198 }, (_, i) => i.toString(16).padStart(64, "0"));
        const notice = setupNotice(JSON.stringify({ version: 1, fingerprints: [oldest, nextOldest, ...fillers] }));
        expect(await notice.controller.confirm(header)).toBe("remembered");
        expect(JSON.parse(notice.stored() ?? "null").fingerprints).toEqual([nextOldest, ...fillers, oldest]);
        const newHeader = { ...header, comment: "New terms" };
        const pending = notice.controller.confirm(newHeader);
        await notice.respond("ok");
        expect(await pending).toBe("confirmed");
        expect(JSON.parse(notice.stored() ?? "null")).toEqual({ version: 1, fingerprints: [...fillers, oldest, await modelNoticeFingerprint(newHeader)] });
        const evicted = notice.controller.confirm(nextHeader);
        await notice.respond("cancel");
        expect(await evicted).toBeNull();
        expect(await notice.controller.confirm(header)).toBe("remembered");
    });

    it("ignores malformed stores even if they contain the matching fingerprint", async () => {
        const digest = await modelNoticeFingerprint(header);
        const malformed = ["{broken", "null", JSON.stringify({ version: 2, fingerprints: [digest] }),
            JSON.stringify({ version: 1, fingerprints: [digest, "private model path"] }),
            JSON.stringify({ version: 1, fingerprints: [digest, digest] }),
            JSON.stringify({ version: 1, fingerprints: [digest, ...Array.from({ length: 200 }, (_, i) => i.toString(16).padStart(64, "0"))] }),
            JSON.stringify({ version: 1, fingerprints: [digest], path: "private model path" }),
        ];
        for (const stored of malformed) {
            const notice = setupNotice(stored);
            const pending = notice.controller.confirm(header);
            await notice.respond("ok");
            expect(await pending).toBe("confirmed");
            expect(JSON.parse(notice.stored() ?? "null")).toEqual({ version: 1, fingerprints: [digest] });
        }
    });

    it("allows confirmation when storage is unavailable and remembers in memory", async () => {
        const notice = setupNotice(null, true);
        const pending = notice.controller.confirm(header);
        await notice.respond("ok");
        expect(await pending).toBe("confirmed");
        expect(await notice.controller.confirm(header)).toBe("remembered");
        expect(notice.waiting.mock.calls).toEqual([[true], [false]]);
    });
});
