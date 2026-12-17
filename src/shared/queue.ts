/** Returns a function that runs async tasks strictly one at a time, in submission order. */
export function createQueue(): <T>(task: () => Promise<T>) => Promise<T> {
    let tail: Promise<unknown> = Promise.resolve();
    return <T>(task: () => Promise<T>): Promise<T> => {
        const result = tail.then(() => task());
        tail = result.catch(() => undefined);
        return result;
    };
}
