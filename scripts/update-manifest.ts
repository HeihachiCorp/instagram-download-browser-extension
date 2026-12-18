// Builds the updates.json that Firefox reads (through update_url in the manifest) to find a newer signed build.
// CLI (Node 24 strips the types itself), after signing:
//   node scripts/update-manifest.ts <signed.xpi> [out/updates.json]
// Reads the version from package.json, the add-on id and minimum Firefox from src/manifest.firefox.json.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const REPO_URL = 'https://github.com/HeihachiCorp/instagram-download-browser-extension';
export const UPDATE_URL = `${REPO_URL}/releases/latest/download/updates.json`;

export interface UpdateInput {
    id: string;
    version: string;
    fileName: string;
    sha256: string;
    minVersion: string;
}

export interface UpdateManifest {
    addons: Record<string, { updates: Array<{ version: string; update_link: string; update_hash: string; applications: { gecko: { strict_min_version: string } } }> }>;
}

export function sha256Of(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
}

/** Where the signed file of a version is attached to its GitHub release (tag v<version>). */
export function releaseAssetUrl(version: string, fileName: string): string {
    return `${REPO_URL}/releases/download/v${version}/${encodeURIComponent(fileName)}`;
}

export function buildUpdateManifest({ id, version, fileName, sha256, minVersion }: UpdateInput): UpdateManifest {
    if (!/^\d+(\.\d+){0,3}$/.test(version)) throw new Error(`version must be dotted numbers, got "${version}"`);
    return {
        addons: {
            [id]: {
                updates: [
                    {
                        version,
                        update_link: releaseAssetUrl(version, fileName),
                        update_hash: `sha256:${sha256}`,
                        applications: { gecko: { strict_min_version: minVersion } },
                    },
                ],
            },
        },
    };
}

function main(args: string[]): void {
    const [xpiPath, outPath = 'release/updates.json'] = args;
    if (!xpiPath) throw new Error('usage: node scripts/update-manifest.ts <signed.xpi> [out/updates.json]');
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    const gecko = JSON.parse(readFileSync('src/manifest.firefox.json', 'utf8')).browser_specific_settings.gecko;
    const fileName = path.basename(xpiPath);
    if (!fileName.includes(pkg.version)) throw new Error(`"${fileName}" does not carry version ${pkg.version} from package.json: wrong file or version not raised before signing`);
    const manifest = buildUpdateManifest({
        id: gecko.id,
        version: pkg.version,
        fileName,
        sha256: sha256Of(readFileSync(xpiPath)),
        minVersion: gecko.strict_min_version,
    });
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n');
    console.log(`wrote ${outPath} for ${pkg.version} (${fileName})`);
}

// Only when run directly: the test bundle must not trigger the CLI.
if (process.argv[1]?.endsWith('update-manifest.ts')) main(process.argv.slice(2));
