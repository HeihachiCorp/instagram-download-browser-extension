export function createDebugLogger(isOn: () => boolean): (tag: string, ...args: unknown[]) => void {
    return (tag, ...args) => {
        if (isOn()) console.log(`[igdl] ${tag}`, ...args);
    };
}
