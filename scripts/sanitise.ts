// Removes identifying data from a captured Instagram JSON dump while keeping its shape.
// CLI (Node 24 strips the types itself): node scripts/sanitise.ts raw.json out.json
import { readFileSync, writeFileSync } from 'node:fs';

const USERNAME_KEYS = new Set(['username', 'owner_username']);
const TEXT_KEYS = new Set(['full_name', 'biography', 'text', 'text_translation', 'title', 'accessibility_caption', 'name', 'pronouns']);
const CODE_KEY = /(^|_)(short)?code$/;
const TOKEN_KEY = /token|cursor|cache_key|tracking|signature|(^|_)sig$|nonce/i;
const ASSET_EXT = /\.(jpe?g|png|webp|mp4|heic|gif)$/i;
const ID_KEY = /(^|_)id$|^pk$|_pk$/;
const PREFIX = 'for (;;);';

// Long tokens with no spaces (base64 cursors, tracking tokens, hashes). Paths and numeric ids are not opaque.
function isOpaque(s: string): boolean {
    return s.length >= 20 && !s.startsWith('/') && !/^\d+(_\d+)*$/.test(s) && /^[A-Za-z0-9+/_=.:-]+$/.test(s);
}

function parseEmbedded(s: string): { prefix: string; value: unknown } | null {
    const prefix = s.startsWith(PREFIX) ? PREFIX : '';
    const rest = s.slice(prefix.length).trim();
    if (!rest.startsWith('{') && !rest.startsWith('[')) return null;
    try {
        return { prefix, value: JSON.parse(rest) };
    } catch {
        return null;
    }
}

export default function sanitise(input: unknown): unknown {
    const usernames = new Map<string, string>();
    const codes = new Map<string, string>();
    const digits = new Map<string, string>();
    const assets = new Map<string, string>();
    const opaques = new Map<string, string>();
    let textCounter = 0;

    // Pass 1: learn every username so it can be replaced wherever it appears.
    const learnName = (x: string) => {
        if (x && !usernames.has(x)) usernames.set(x, `user_${usernames.size + 1}`);
    };
    const learn = (v: unknown): void => {
        if (Array.isArray(v)) return v.forEach(learn);
        if (v && typeof v === 'object') {
            for (const [k, x] of Object.entries(v)) {
                if (USERNAME_KEYS.has(k) && typeof x === 'string') learnName(x);
                else if (k === 'body' && typeof x === 'string') learn(parseEmbedded(x)?.value);
                else learn(x);
            }
        }
    };
    learn(input);

    const mapDigits = (s: string) =>
        s.replace(/\d{8,}/g, (run) => {
            if (!digits.has(run)) digits.set(run, '9' + String(digits.size + 1).padStart(run.length - 1, '0'));
            return digits.get(run)!;
        });

    const mapUsernames = (s: string) => {
        for (const [real, fake] of usernames) s = s.split(real).join(fake);
        return s.replace(/^(\/stories\/(?:highlights\/)?)([^/]+)/, (_m, a: string, b: string) => a + (b === 'highlights' ? b : `user_x${b.length}`));
    };

    const url = (s: string) => {
        try {
            const segment = new URL(s).pathname.split('/').filter(Boolean).pop() ?? '';
            if (!assets.has(segment)) assets.set(segment, `asset_${assets.size + 1}${segment.match(ASSET_EXT)?.[0] ?? ''}`);
            return `https://scontent.invalid/${assets.get(segment)}`;
        } catch {
            return mapDigits(mapUsernames(s));
        }
    };

    const str = (key: string, s: string): string => {
        if (USERNAME_KEYS.has(key)) {
            learnName(s);
            return usernames.get(s)!;
        }
        if (TEXT_KEYS.has(key)) return `text ${++textCounter}`;
        if (/dash_manifest$/.test(key)) return '<MPD/>';
        if (CODE_KEY.test(key)) {
            if (!codes.has(s)) codes.set(s, `C${codes.size + 1}`.padEnd(s.length, 'x').slice(0, Math.max(s.length, 3)));
            return codes.get(s)!;
        }
        if (TOKEN_KEY.test(key)) return 'redacted';
        if (/^https?:\/\//.test(s)) return url(s);
        if (isOpaque(s)) {
            if (!opaques.has(s)) opaques.set(s, `opaque_${opaques.size + 1}`);
            return opaques.get(s)!;
        }
        return mapDigits(mapUsernames(s))
            .replace(/https?:\/\/[^\s"'<>\\]+/g, 'https://scontent.invalid/u')
            .replace(/@[\w.]+/g, '@user_x');
    };

    const embeddedJson = (s: string): string | null => {
        const parsed = parseEmbedded(s);
        return parsed ? parsed.prefix + JSON.stringify(walk('', parsed.value)) : null;
    };

    const walk = (key: string, v: unknown): unknown => {
        if (typeof v === 'string') return (key === 'body' && embeddedJson(v)) || str(key, v);
        if (typeof v === 'number') return ID_KEY.test(key) && Number.isInteger(v) && v >= 1e8 ? Number(mapDigits(String(v))) : v;
        if (Array.isArray(v)) return v.map((x) => walk(key, x));
        if (v && typeof v === 'object') {
            return Object.fromEntries(Object.entries(v).map(([k, x]) => [mapUsernames(k), walk(k, x)]));
        }
        return v;
    };

    return walk('', input);
}

if (process.argv[1] && /sanitise\.ts$/.test(process.argv[1].replace(/\\/g, '/'))) {
    const [, , inFile, outFile] = process.argv;
    if (!inFile || !outFile) {
        console.error('usage: node scripts/sanitise.ts <raw.json> <out.json>');
        process.exit(1);
    }
    writeFileSync(outFile, JSON.stringify(sanitise(JSON.parse(readFileSync(inFile, 'utf8'))), null, 1));
}
