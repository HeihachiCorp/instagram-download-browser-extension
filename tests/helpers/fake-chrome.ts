export interface FakeChrome {
    local: Record<string, unknown>;
    sync: Record<string, unknown>;
    sent: unknown[];
    /** When > 0, every storage get/set resolves after this many ms (models real async storage). */
    delayMs: number;
}

type Keys = string | string[] | Record<string, unknown> | null | undefined;

/** Installs an in-memory `globalThis.chrome` with storage.local/sync and runtime.sendMessage. */
export function installFakeChrome(seed: Record<string, unknown> = {}): FakeChrome {
    const state: FakeChrome = { local: { ...seed }, sync: {}, sent: [], delayMs: 0 };
    const wait = () => (state.delayMs > 0 ? new Promise((r) => setTimeout(r, state.delayMs)) : Promise.resolve());

    const area = (store: () => Record<string, unknown>) => ({
        async get(keys?: Keys) {
            await wait();
            const data = store();
            if (keys === null || keys === undefined) return { ...data };
            const result: Record<string, unknown> = {};
            if (typeof keys === 'string') {
                if (keys in data) result[keys] = data[keys];
            } else if (Array.isArray(keys)) {
                for (const k of keys) if (k in data) result[k] = data[k];
            } else {
                for (const [k, fallback] of Object.entries(keys)) result[k] = k in data ? data[k] : fallback;
            }
            return result;
        },
        async set(obj: Record<string, unknown>) {
            await wait();
            Object.assign(store(), obj);
        },
    });

    (globalThis as any).chrome = {
        storage: {
            local: area(() => state.local),
            sync: area(() => state.sync),
            onChanged: { addListener() {} },
        },
        runtime: {
            async sendMessage(message: unknown) {
                state.sent.push(message);
            },
            getURL: (p: string) => `moz-extension://test/${p}`,
        },
    };
    return state;
}
