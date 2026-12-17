import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installHooks, type HookWindow } from '../src/page-hook';
import { CAPTURE_TAG } from '../src/shared/capture';

const ORIGIN = 'https://www.instagram.com';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class FakeXHR {
    listeners: Record<string, Array<() => void>> = {};
    status = 200;
    responseText = '';
    open(_method: string, _url: string) {}
    addEventListener(type: string, fn: () => void) {
        (this.listeners[type] ||= []).push(fn);
    }
    fireLoad() {
        this.listeners.load?.forEach((f) => f.call(this));
    }
}

function makeWindow(fetchImpl: (input: any, init?: any) => Promise<Response>) {
    const posted: any[] = [];
    const win = {
        location: { origin: ORIGIN },
        fetch: fetchImpl as unknown as typeof fetch,
        XMLHttpRequest: FakeXHR as unknown as typeof XMLHttpRequest,
        postMessage: (m: unknown) => posted.push(m),
    } as HookWindow;
    return { win, posted };
}

const okJson = (body: string, init: ResponseInit = {}) => async () => new Response(body, { status: 200, ...init });

test('a watched fetch posts one capture and the caller still reads the original body', async () => {
    const { win, posted } = makeWindow(okJson('{"a":1}'));
    installHooks(win);
    const res = await win.fetch('/api/graphql', { method: 'POST' });
    assert.equal(await res.text(), '{"a":1}');
    await sleep(5);
    assert.deepEqual(posted, [{ tag: CAPTURE_TAG, method: 'POST', url: `${ORIGIN}/api/graphql`, body: '{"a":1}' }]);
});

test('a Request object is classified by its own url and method', async () => {
    const { win, posted } = makeWindow(okJson('{}'));
    installHooks(win);
    await win.fetch(new Request(`${ORIGIN}/api/graphql`, { method: 'POST' }));
    await sleep(5);
    assert.equal(posted.length, 1);
});

test('an unwatched fetch posts nothing', async () => {
    const { win, posted } = makeWindow(okJson('{}'));
    installHooks(win);
    await win.fetch('/some/other/endpoint', { method: 'POST' });
    await sleep(5);
    assert.equal(posted.length, 0);
});

test('a non-OK response posts nothing', async () => {
    const { win, posted } = makeWindow(async () => new Response('x', { status: 500 }));
    installHooks(win);
    await win.fetch('/api/graphql', { method: 'POST' });
    await sleep(5);
    assert.equal(posted.length, 0);
});

test('a body that cannot be read never reaches the caller and raises no unhandled rejection', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => unhandled.push(e);
    process.on('unhandledRejection', onUnhandled);
    const broken = { ok: true, status: 200, clone: () => ({ text: () => Promise.reject(new Error('stream broke')) }) } as unknown as Response;
    const { win, posted } = makeWindow(async () => broken);
    installHooks(win);
    const res = await win.fetch('/api/graphql', { method: 'POST' });
    assert.equal(res, broken);
    await sleep(20);
    process.off('unhandledRejection', onUnhandled);
    assert.equal(posted.length, 0);
    assert.equal(unhandled.length, 0);
});

test('a failing fetch still rejects for the caller and nothing is posted', async () => {
    const { win, posted } = makeWindow(async () => {
        throw new Error('offline');
    });
    installHooks(win);
    await assert.rejects(win.fetch('/api/graphql', { method: 'POST' }), /offline/);
    await sleep(5);
    assert.equal(posted.length, 0);
});

test('a watched XHR posts its response on load, with a relative url resolved', async () => {
    const { win, posted } = makeWindow(okJson('{}'));
    installHooks(win);
    const xhr = new win.XMLHttpRequest() as unknown as FakeXHR;
    xhr.open('POST', '/api/graphql');
    xhr.responseText = '{"b":2}';
    xhr.fireLoad();
    assert.deepEqual(posted, [{ tag: CAPTURE_TAG, method: 'POST', url: `${ORIGIN}/api/graphql`, body: '{"b":2}' }]);
});

test('an XHR whose body cannot be read is ignored', () => {
    const { win, posted } = makeWindow(okJson('{}'));
    installHooks(win);
    const xhr = new win.XMLHttpRequest() as unknown as FakeXHR;
    Object.defineProperty(xhr, 'responseText', { get() { throw new Error('blob response'); } });
    xhr.open('POST', '/api/graphql');
    assert.doesNotThrow(() => xhr.fireLoad());
    assert.equal(posted.length, 0);
});

test('installing twice does not post twice', async () => {
    const { win, posted } = makeWindow(okJson('{}'));
    installHooks(win);
    installHooks(win);
    await win.fetch('/api/graphql', { method: 'POST' });
    await sleep(5);
    assert.equal(posted.length, 1);
});
