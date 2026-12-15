import {createGzip, gunzipSync} from 'node:zlib';
import {pipeline} from 'node:stream/promises';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import gameExecution from '../src/gameExecution.js';

const HASH_PATTERN = /^[0-9a-f]{20}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const SAFE_TAG_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$/;
const SAFE_REHEARSAL_ROOT_PATTERN = /^\/tmp\/rhospital-release-rehearsal(?:\/|$)/;
const SAFE_GATEWAY_ID_PATTERN = /^[0-9A-Za-z._-]+$/;

function safePath(name) {
    return typeof name === 'string' && name.startsWith('/') && !name.includes('..') &&
        !/[\\%?#:\x00-\x1f\x7f]/.test(name) && name.slice(1).split('/').every(part => part && part !== '.');
}

export function parseManifest(text) {
    const entries = text.replace(/\r?\n$/, '').split(/\r?\n/).map((line, index) => {
        const fields = line.split('\t');
        if (fields.length !== 4) {
            throw new Error(`manifest line ${index + 1} must contain four tab-separated fields`);
        }
        const [publicHash, sha256, sizeText, publicPath] = fields;
        const size = Number(sizeText);
        if (!HASH_PATTERN.test(publicHash) || !SHA256_PATTERN.test(sha256)) {
            throw new Error(`manifest line ${index + 1} contains an invalid hash`);
        }
        if (publicHash !== sha256.slice(0, 20)) {
            throw new Error(`manifest line ${index + 1} public hash does not match SHA-256`);
        }
        if (!/^(0|[1-9][0-9]*)$/.test(sizeText) || !Number.isSafeInteger(size)) {
            throw new Error(`manifest line ${index + 1} contains an invalid size`);
        }
        if (!safePath(publicPath)) {
            throw new Error(`manifest line ${index + 1} contains an unsafe public path`);
        }
        return { publicHash, sha256, size, publicPath };
    });
    if (entries.length === 0) {
        throw new Error('static asset manifest is empty');
    }
    const keys = new Set();
    for (const entry of entries) {
        const key = entry.publicPath;
        if (keys.has(key)) {
            throw new Error(`duplicate static asset manifest entry: ${key}`);
        }
        keys.add(key);
    }
    return entries;
}

export function objectRelativePath(entry) {
    return path.join('objects', entry.publicHash, 'assets', ...entry.publicPath.slice(1).split('/'));
}

export function validateArtifact(artifactRoot) {
    artifactRoot = path.resolve(artifactRoot);
    const manifestPath = path.join(artifactRoot, 'manifest.tsv');
    if (!fs.lstatSync(artifactRoot).isDirectory()) throw Error('unsafe artifact root');
    const manifest = fs.lstatSync(manifestPath);
    if (!manifest.isFile() || manifest.nlink !== 1 || manifest.size > limit) throw Error('unsafe manifest');
    const entries = parseManifest(new TextDecoder('utf8', {fatal: true, ignoreBOM: true}).decode(fs.readFileSync(manifestPath)));
    for (const entry of entries) {
        const filePath = path.join(artifactRoot, objectRelativePath(entry));
        for (let dir = path.dirname(filePath); dir !== path.resolve(artifactRoot); dir = path.dirname(dir)) {
            if (!fs.lstatSync(dir).isDirectory()) throw Error('unsafe artifact directory');
        }
        const stat = fs.lstatSync(filePath);
        if (!stat.isFile() || stat.nlink !== 1 || stat.size !== entry.size) {
            throw new Error(`static asset size mismatch: ${entry.publicPath}`);
        }
        const sha256 = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
        if (sha256 !== entry.sha256) {
            throw new Error(`static asset hash mismatch: ${entry.publicPath}`);
        }
    }
    return entries;
}

function run(command, args, options = {}) {
    const result = spawnSync(command, args, {
        encoding: 'utf8',
        windowsHide: true, maxBuffer: limit,
        stdio: options.input === undefined ? ['ignore', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe'],
        input: options.input
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
        throw new Error(`${command} failed: ${(result.stderr || result.stdout || '').trim()}`);
    }
    return options.rawOutput ? result.stdout : (result.stdout || '').trim();
}

function extractArtifact(imageTag, outputRoot, dockerContext = '') {
    const dockerPrefix = dockerContext ? ['--context', dockerContext] : [];
    const containerId = run('docker', [...dockerPrefix, 'create', imageTag]);
    try {
        run('docker', [...dockerPrefix, 'cp', `${containerId}:/frontend-assets/.`, outputRoot]);
    } finally {
        run('docker', [...dockerPrefix, 'rm', '-f', containerId]);
    }
}

function sshArgs(gateway) {
    const args = [];
    if (gateway.keyPath) {
        args.push('-i', gateway.keyPath);
    }
    args.push('-p', String(gateway.port || '22'), `${gateway.username}@${gateway.host}`);
    return args;
}

function scpArgs(gateway) {
    const args = [];
    if (gateway.keyPath) {
        args.push('-i', gateway.keyPath);
    }
    args.push('-P', String(gateway.port || '22'));
    return args;
}

const limit = 64 * 1024 * 1024;
const hash = data => crypto.createHash('sha256').update(data).digest('hex');

function remote(send, gateway, request) {
    const code = fs.readFileSync(new URL('./gateway-delta.py', import.meta.url), 'utf8');
    const payload = Buffer.from(JSON.stringify(request)).toString('base64');
    return send('ssh', [...sshArgs(gateway), 'python3', '-I', '-'], {
        input: code + "\nmain(json.loads(base64.b64decode('" + payload + "')))\n"
    });
}

function planDelta(entries, output, stats) {
    const compressed = Buffer.from(output, 'base64');
    if (compressed.toString('base64') !== output) throw Error('invalid inventory encoding');
    stats.inventoryBytes = Buffer.byteLength(output) + 1;
    const inventory = JSON.parse(gunzipSync(compressed, {maxOutputLength: limit}));
    if (!Array.isArray(inventory) || inventory.length !== 2) throw Error('invalid inventory');
    const [latest, objects] = inventory;
    if (!latest || typeof latest !== 'object' || Array.isArray(latest) || !Array.isArray(objects))
        throw Error('invalid inventory shape');
    const actual = new Map(), sources = new Map(), missing = new Map(), reuse = new Map();
    for (const [name, value] of Object.entries(latest)) {
        if (!Array.isArray(value) || value.length !== 2 || !safePath(name) ||
            !SHA256_PATTERN.test(value[0]) || !Number.isSafeInteger(value[1]) || value[1] < 0)
            throw Error('invalid history');
    }
    for (const row of objects) {
        const [prefix, name, sha, size] = row;
        if (!Array.isArray(row) || row.length !== 4 || !HASH_PATTERN.test(prefix) || !safePath(name) ||
            !SHA256_PATTERN.test(sha) || !Number.isSafeInteger(size) || size < 0 || actual.has(prefix + name))
            throw Error('invalid object inventory');
        actual.set(prefix + name, {sha, size});
        if (sha.startsWith(prefix)) sources.set(sha, {name, size});
        else stats.corrupt++;
    }
    const conflicts = [];
    for (const {publicHash, publicPath: name, sha256: sha, size} of entries) {
        const previous = latest[name], existing = actual.get(publicHash + name);
        if (!previous) stats.added++;
        else if (previous[0] !== sha) stats.changed++;
        else if (!existing) stats.lost++;
        if (existing && (existing.sha !== sha || existing.size !== size)) {
            conflicts.push(name);
            continue;
        }
        const source = sources.get(sha);
        if (source && source.size !== size) throw Error('inventory size conflict');
        if (source || missing.has(sha)) {
            stats.reused++;
            stats.reusedBytes += size;
            if (source && !existing) reuse.set(sha, source.name);
        } else {
            missing.set(sha, name);
            stats.rawBytes += size;
        }
    }
    stats.uploadFiles = missing.size;
    stats.conflicts = conflicts.length;
    if (conflicts.length) throw Error('immutable conflict: ' + conflicts.slice(0, 5).join(', '));
    return {missing, reuse: Object.fromEntries(reuse)};
}

async function pack(file, root, entries, missing) {
    const seen = new Set();
    async function* bodies() {
        for (const entry of entries) {
            if (!missing.has(entry.sha256) || seen.has(entry.sha256)) continue;
            seen.add(entry.sha256);
            yield* fs.createReadStream(path.join(root, objectRelativePath(entry)));
        }
    }
    const digest = crypto.createHash('sha256');
    const gzip = createGzip();
    gzip.on('data', chunk => digest.update(chunk));
    await pipeline(bodies(), gzip, fs.createWriteStream(file, {flags: 'wx'}));
    return digest.digest('hex');
}

export async function stageGateways(gateways, artifact, tag, send = run, log = console.log, runId = '') {
    validateGatewayList(gateways);
    if (!SAFE_TAG_PATTERN.test(tag)) throw Error('unsafe tag');
    if (runId && (!/^rehearsal-[0-9a-f-]+$/.test(runId) ||
        gateways.some(g => !SAFE_REHEARSAL_ROOT_PATTERN.test(g.remoteAssetRoot)))) throw Error('unsafe rehearsal');
    const entries = validateArtifact(artifact);
    log(`static_asset_artifact=PASS files=${entries.length}`);
    const manifest = path.join(artifact, 'manifest.tsv');
    const manifestHash = hash(fs.readFileSync(manifest));
    const candidateBytes = entries.reduce((sum, entry) => sum + entry.size, 0);
    const plans = [];
    function report(stats, start, result) {
        stats.savedBytes = result === 'PASS' ? candidateBytes - stats.rawBytes : null;
        stats.savedPercent = result === 'PASS' && candidateBytes ? +(100 * stats.savedBytes / candidateBytes).toFixed(2) : null;
        stats.durationMs += Date.now() - start;
        stats.verification = result;
        log('gateway_static_delta=' + JSON.stringify(stats));
    }
    // Complete both independent reads before the first transfer.
    for (const gateway of gateways) {
        const start = Date.now();
        const root = runId ? [gateway.remoteAssetRoot, runId, gateway.id].join('/') : gateway.remoteAssetRoot;
        const request = {root, tag, action: 'inventory'};
        const stats = {gateway: gateway.id, candidates: entries.length, candidateBytes, reused: 0,
            reusedBytes: 0, added: 0, changed: 0, lost: 0, corrupt: 0, conflicts: 0, uploadFiles: 0,
            rawBytes: 0, compressedBytes: 0, uploadedBytes: 0, manifestBytes: 0, inventoryBytes: 0, durationMs: 0};
        try {
            const delta = planDelta(entries, remote(send, gateway, request), stats);
            stats.durationMs = Date.now() - start;
            plans.push({gateway, request, stats, ...delta});
        } catch (error) {
            report(stats, start, 'FAIL');
            throw Error(gateway.id + ': ' + error.message);
        }
    }
    for (const {gateway, request, stats, missing, reuse} of plans) {
        const start = Date.now();
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-delta-'));
        try {
            const file = path.join(tmp, 'body.gz');
            const packageHash = missing.size ? await pack(file, artifact, entries, missing) : null;
            if (missing.size) stats.compressedBytes = fs.statSync(file).size;
            const work = remote(send, gateway, {...request, action: 'prepare'});
            if (path.posix.dirname(work) !== request.root || !/^\.delta-[a-z0-9_]+$/.test(path.posix.basename(work)))
                throw Error('unsafe remote workspace');
            function upload(source, key) {
                stats[key] = null; // Partial SCP failures have no trustworthy byte count.
                send('scp', [...scpArgs(gateway), source, gateway.username + '@' + gateway.host + ':' + work + '/']);
                stats[key] = fs.statSync(source).size;
            }
            upload(manifest, 'manifestBytes');
            if (missing.size) upload(file, 'uploadedBytes');
            const result = remote(send, gateway, {...request, action: 'install', work, manifest: manifestHash,
                package: packageHash, missing: [...missing.keys()], reuse});
            if (result !== 'verified ' + entries.length + ' ' + manifestHash) throw Error('missing verification receipt');
            if (runId) rehearseGateway(gateway, tag, runId, send, log);
            else log('gateway_static_stage=PASS gateway=' + gateway.id + ' files=' + entries.length +
                     ' manifest=' + request.root + '/manifests/' + tag + '.tsv');
            report(stats, start, 'PASS');
        } catch (error) {
            report(stats, start, 'FAIL');
            throw Error(gateway.id + ': ' + error.message);
        } finally {
            fs.rmSync(tmp, {recursive: true, force: true});
        }
    }
}

export function buildRehearsalRemoteScript() {
    return String.raw`set -eu
base="$1"
tag="$2"
run_id="$4"
gateway_id="$5"
production_root="$6"
domain="$7"
case "$base" in
  /tmp/rhospital-release-rehearsal|/tmp/rhospital-release-rehearsal/*) ;;
  *) echo "unsafe rehearsal root" >&2; exit 1 ;;
esac
case "$run_id" in
  rehearsal-[0-9A-Za-z._-]*) ;;
  *) echo "unsafe rehearsal id" >&2; exit 1 ;;
esac
case "$gateway_id" in
  [0-9A-Za-z._-]*) ;;
  *) echo "unsafe gateway id" >&2; exit 1 ;;
esac
case "$production_root" in
  ''|/*) ;;
  *) echo "unsafe production asset root" >&2; exit 1 ;;
esac
case "$domain" in
  [0-9A-Za-z.-]*) ;;
  *) echo "unsafe gateway domain" >&2; exit 1 ;;
esac
run_root="$base/$run_id"
root="$run_root/$gateway_id"
incoming="$root"
cleanup() { rm -rf "$run_root"; rmdir "$base" 2>/dev/null || true; }
trap cleanup EXIT

check_loaded_route() {
  if test -z "$production_root"; then
    echo "gateway_static_route=SKIP gateway=$gateway_id reason=no-production-root"
    echo "gateway_static_http_probe=SKIP gateway=$gateway_id reason=no-production-root"
    return 0
  fi
  route_dump=''
  if command -v nginx >/dev/null 2>&1; then
    if ! route_dump="$(nginx -T 2>&1)"; then
      echo "ERROR: gateway_static_route=FAIL gateway=$gateway_id reason=nginx-config-dump" >&2
      return 1
    fi
  elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx 'openresty'; then
    if ! route_dump="$(docker exec openresty sh -lc 'openresty -T 2>&1 || nginx -T 2>&1')"; then
      echo "ERROR: gateway_static_route=FAIL gateway=$gateway_id reason=openresty-config-dump" >&2
      return 1
    fi
  else
    echo "ERROR: gateway_static_route=FAIL gateway=$gateway_id reason=no-nginx-inspector" >&2
    return 1
  fi
  for marker in \
    'location ^~ /assets/' \
    'rhospital-assets/objects/$rhospital_asset_object_key;' \
    'try_files $uri @asset_origin;' \
    'add_header X-Cache "LOCAL" always;' \
    'add_header X-Asset-Source "gate-object" always;' \
    'add_header Service-Worker-Allowed "/" always;'; do
    if ! printf '%s\n' "$route_dump" | grep -Fq -- "$marker"; then
      echo "ERROR: gateway_static_route=FAIL gateway=$gateway_id missing=$marker" >&2
      return 1
    fi
  done
  echo "gateway_static_route=PASS gateway=$gateway_id root=$production_root"

  if ! command -v curl >/dev/null 2>&1; then
    echo "gateway_static_http_probe=SKIP gateway=$gateway_id reason=no-curl"
    return 0
  fi
  manifest=''
  if test -d "$production_root/manifests"; then
    manifest="$(find "$production_root/manifests" -maxdepth 1 -type f -name '*.tsv' -printf '%T@ %p\n' 2>/dev/null | sort -nr | sed -n '1s/^[^ ]* //p')"
  fi
  if test -z "$manifest"; then
    echo "gateway_static_http_probe=SKIP gateway=$gateway_id reason=no-production-manifest"
    return 0
  fi
  first_line="$(sed -n '1p' "$manifest")"
  IFS="$tab" read -r probe_public_hash probe_full_hash probe_size probe_public_path <<EOF
$first_line
EOF
  probe_url="https://$domain/assets$probe_public_path?h=$probe_public_hash"
  if ! response="$(curl --silent --show-error --head --max-time 15 --resolve "$domain:443:127.0.0.1" "$probe_url" 2>&1)"; then
    echo "ERROR: gateway_static_http_probe=FAIL gateway=$gateway_id url=$probe_url" >&2
    return 1
  fi
  if ! printf '%s\n' "$response" | grep -Eiq '^HTTP/[0-9.]+[[:space:]]+200([[:space:]]|$)'; then
    echo "ERROR: gateway_static_http_probe=FAIL gateway=$gateway_id reason=status url=$probe_url" >&2
    return 1
  fi
  if ! printf '%s\n' "$response" | grep -Eiq '^X-Cache:[[:space:]]*LOCAL([[:space:]]|$)'; then
    echo "ERROR: gateway_static_http_probe=FAIL gateway=$gateway_id reason=x-cache url=$probe_url" >&2
    return 1
  fi
  if ! printf '%s\n' "$response" | grep -Eiq '^X-Asset-Source:[[:space:]]*gate-object([[:space:]]|$)'; then
    echo "ERROR: gateway_static_http_probe=FAIL gateway=$gateway_id reason=x-asset-source url=$probe_url" >&2
    return 1
  fi
  echo "gateway_static_http_probe=PASS gateway=$gateway_id url=$probe_url"
}

sed 's/\r$//' "$root/manifests/$tag.tsv" > "$incoming/manifest.tsv"
if test -n "$(tail -c1 "$incoming/manifest.tsv")"; then printf '\n' >> "$incoming/manifest.tsv"; fi
tab="$(printf '\t')"
validate_objects() {
  count=0
  while IFS="$tab" read -r public_hash full_hash size public_path; do
    destination="$root/objects/$public_hash/assets$public_path"
    if ! test -f "$destination"; then
      return 1
    fi
    if ! test "$(wc -c < "$destination" | tr -d ' ')" = "$size"; then
      return 1
    fi
    if ! test "$(sha256sum "$destination" | awk '{print $1}')" = "$full_hash"; then
      return 1
    fi
    count=$((count + 1))
  done < "$incoming/manifest.tsv"
  test "$count" -gt 0
}
validate_objects
echo "rehearsal_create_validate=PASS gateway=$gateway_id files=$count"
first_line="$(sed -n '1p' "$incoming/manifest.tsv")"
IFS="$tab" read -r first_public_hash first_full_hash first_size first_public_path <<EOF
$first_line
EOF
first_destination="$root/objects/$first_public_hash/assets$first_public_path"
cp "$first_destination" "$root/saved"
rm -f "$first_destination"
if validate_objects; then
  echo "rehearsal_delete_detection=FAIL gateway=$gateway_id" >&2
  exit 1
fi
echo "rehearsal_delete_detection=PASS gateway=$gateway_id"
install -D -m 0644 "$root/saved" "$first_destination"
validate_objects
echo "rehearsal_restore_validate=PASS gateway=$gateway_id"
check_loaded_route
trap - EXIT
rm -rf "$run_root"
test ! -e "$run_root"
rmdir "$base" 2>/dev/null || true
test ! -e "$base"
echo "gateway_static_rehearsal=PASS gateway=$gateway_id files=$count"
`;
}

function rehearseGateway(gateway, appTag, runId, send, log) {
    const output = send('ssh', [
        ...sshArgs(gateway), 'bash', '-s', '--', gateway.remoteAssetRoot, appTag, 'delta', runId,
        gateway.id, gateway.productionAssetRoot || "''", gateway.domain
    ], { input: buildRehearsalRemoteScript() });
    for (const line of output.split(/\r?\n/).filter(Boolean)) log(line);
}

export function validateAssetContentType(publicPath, contentType) {
    const extension = path.posix.extname(publicPath).toLowerCase();
    if (!['.js', '.mjs'].includes(extension)) return;
    const normalized = String(contentType || '').split(';', 1)[0].trim().toLowerCase();
    if (!['application/javascript', 'text/javascript'].includes(normalized)) {
        throw new Error(`${publicPath} requires a JavaScript MIME type, received ${contentType || '(missing)'}`);
    }
}

function headAsset(gateway, entry) {
    const requestPath = `/assets${entry.publicPath}?h=${entry.publicHash}`;
    return new Promise((resolve, reject) => {
        const request = https.request({
            host: gateway.host,
            port: 443,
            servername: gateway.domain,
            method: 'HEAD',
            path: requestPath,
            headers: { Host: gateway.domain },
            rejectUnauthorized: true,
            timeout: 15000
        }, response => {
            response.resume();
            const responseEvidence = [
                `server=${response.headers.server || '(missing)'}`,
                `content-type=${response.headers['content-type'] || '(missing)'}`,
                `x-cache=${response.headers['x-cache'] || '(missing)'}`,
                `x-asset-source=${response.headers['x-asset-source'] || '(missing)'}`
            ].join(' ');
            if (response.statusCode !== 200) {
                reject(new Error(`${gateway.id} ${requestPath} returned HTTP ${response.statusCode} (${responseEvidence})`));
                return;
            }
            if (String(response.headers['x-cache'] || '').toUpperCase() !== 'LOCAL'
                    || response.headers['x-asset-source'] !== 'gate-object') {
                reject(new Error(`${gateway.id} ${requestPath} was not served by the local immutable store (${responseEvidence})`));
                return;
            }
            try {
                validateAssetContentType(entry.publicPath, response.headers['content-type']);
            } catch (error) {
                reject(new Error(`${gateway.id} ${requestPath} has an invalid Content-Type: ${error.message} (${responseEvidence})`));
                return;
            }
            if (entry.publicPath === '/sw.js' && response.headers['service-worker-allowed'] !== '/') {
                reject(new Error(`${gateway.id} ${requestPath} does not allow the root service worker scope`));
                return;
            }
            resolve();
        });
        request.on('timeout', () => request.destroy(new Error(`${gateway.id} ${requestPath} timed out`)));
        request.on('error', reject);
        request.end();
    });
}

export function latestGatewayManifestEntry(gateway, probePath, runCommand = run) {
    const selected = gameExecution.validateGatewayProbePath(probePath);
    // SSH joins remote arguments as shell input. Send quoted data in stdin instead.
    const literal = value => "'" + value.replaceAll("'", "'\\''") + "'";
    const script = String.raw`set -euo pipefail
root=${literal(gateway.remoteAssetRoot)}
probe=${literal(selected)}
manifest="$(find "$root/manifests" -maxdepth 1 -type f -name '*.tsv' -printf '%T@ %p\n' | sort -nr | sed -n '1s/^[^ ]* //p')"
test -n "$manifest"
awk -F '\t' -v probe="$probe" '{ sub(/\r$/, "") } $4 == probe { print; if (++matches == 2) exit }' "$manifest"`;
    // Return at most two rows, even for manifests larger than spawnSync's output buffer.
    const rows = runCommand('ssh', [...sshArgs(gateway), 'bash', '-s'], {
        input: script, rawOutput: true
    });
    const matches = rows.split(/\r?\n/).filter(line => line.split('\t')[3] === selected);
    if (matches.length !== 1) {
        throw new Error(`${gateway.id} latest manifest requires exactly one entry for ${selected}, found ${matches.length}`);
    }
    return parseManifest(matches[0])[0];
}

export async function verifyGatewayRoutes(gateways, probePath, readEntry = latestGatewayManifestEntry, probe = headAsset) {
    const selected = gameExecution.validateGatewayProbePath(probePath);
    for (const gateway of gateways) {
        const entry = readEntry(gateway, selected);
        if (entry.publicPath !== selected) throw new Error(`${gateway.id} unexpected probe path`);
        await probe(gateway, entry);
        console.log(`gateway_static_route_preflight=PASS gateway=${gateway.id} sample=${entry.publicPath}`);
    }
}

async function verifyGateway(gateway, entries, concurrency = 16) {
    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, entries.length) }, async () => {
        while (cursor < entries.length) {
            const entry = entries[cursor++];
            await headAsset(gateway, entry);
        }
    });
    await Promise.all(workers);
    console.log(`gateway_static_http=PASS gateway=${gateway.id} files=${entries.length}`);
}

async function verifyGateways(gateways, entries) {
    const results = await Promise.allSettled(gateways.map(gateway => verifyGateway(gateway, entries)));
    const failures = results
        .filter(result => result.status === 'rejected')
        .map(result => result.reason instanceof Error ? result.reason.message : String(result.reason));
    if (failures.length > 0) {
        throw new Error(failures.join('\n'));
    }
}

function validateGatewayList(gateways) {
    if (!Array.isArray(gateways) || gateways.length !== 2) {
        throw new Error('gateway config must declare exactly two gateways');
    }
    for (const gateway of gateways) {
        for (const field of ['id', 'host', 'username', 'domain', 'remoteAssetRoot']) {
            if (!gateway[field]) {
                throw new Error(`static gateway is missing ${field}`);
            }
        }
    }
    for (const g of gateways) {
        if (![g.id, g.host, g.username, g.domain].every(x => typeof x === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(x))
            || !/^\d{1,5}$/.test(String(g.port ?? 22))
            || ![g.remoteAssetRoot, g.productionAssetRoot ?? '/unused'].every(x =>
                typeof x === 'string' && /^(\/[A-Za-z0-9_.-]+)+$/.test(x) && safePath(x)))
            throw Error('unsafe gateway configuration');
    }
    if (gateways[0].id === gateways[1].id || gatewayHostPort(gateways[0]) === gatewayHostPort(gateways[1]))
        throw Error('duplicate gateway');
    return gateways;
}

function gatewayIdentity(gateway) {
    return `${String(gateway.host).toLowerCase()}:${String(gateway.port || '22')}:${String(gateway.domain).toLowerCase()}`;
}

function gatewayHostPort(gateway) {
    return `${String(gateway.host).toLowerCase()}:${String(gateway.port || '22')}`;
}

export function validateRehearsalConfig(config, productionConfig = null) {
    if (!config || config.environment !== 'rehearsal') {
        throw new Error('remote rehearsal gateway config must set environment=rehearsal');
    }
    const gateways = validateGatewayList(config.gateways);
    const allowProductionHosts = config.allowProductionHosts === true;
    if (allowProductionHosts && config.scope !== 'production-temp-root') {
        throw new Error('production host rehearsal must set scope=production-temp-root');
    }
    const productionGateways = productionConfig ? validateGatewayList(productionConfig.gateways) : [];
    if (allowProductionHosts && productionGateways.length === 0) {
        throw new Error('production host rehearsal requires the production gateway config');
    }
    const productionIdentities = new Set(productionGateways.map(gatewayIdentity));
    const productionByHostPort = new Map(productionGateways.map(gateway => [gatewayHostPort(gateway), gateway]));
    for (const gateway of gateways) {
        if (!SAFE_GATEWAY_ID_PATTERN.test(String(gateway.id))) {
            throw new Error(`rehearsal gateway ${gateway.id} has an unsafe id`);
        }
        if (!SAFE_REHEARSAL_ROOT_PATTERN.test(String(gateway.remoteAssetRoot))
                || String(gateway.remoteAssetRoot).includes('..')
                || String(gateway.remoteAssetRoot).includes('\\')) {
            throw new Error(`rehearsal gateway ${gateway.id} must use /tmp/rhospital-release-rehearsal`);
        }
        const identity = gatewayIdentity(gateway);
        const hostPort = gatewayHostPort(gateway);
        const productionGateway = productionByHostPort.get(hostPort);
        if (!allowProductionHosts && (productionIdentities.has(identity) || productionGateway)) {
            throw new Error(`rehearsal gateway ${gateway.id} duplicates a production gateway identity`);
        }
        if (allowProductionHosts && (!productionGateway || !productionIdentities.has(identity))) {
            throw new Error(`production host rehearsal gateway ${gateway.id} must match a production gateway identity`);
        }
        if (allowProductionHosts
                && (String(gateway.username) !== String(productionGateway.username)
                    || String(gateway.keyPath || '') !== String(productionGateway.keyPath || ''))) {
            throw new Error(`production host rehearsal gateway ${gateway.id} must reuse production SSH credentials`);
        }
    }
    return gateways;
}

function loadConfig(configPath, options = {}) {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (options.rehearsal) {
        const productionConfig = options.productionConfigPath
            ? JSON.parse(fs.readFileSync(options.productionConfigPath, 'utf8'))
            : null;
        const gateways = validateRehearsalConfig(config, productionConfig);
        const productionByHostPort = new Map(
            (productionConfig?.gateways || []).map(gateway => [gatewayHostPort(gateway), gateway])
        );
        return gateways.map(gateway => {
            const productionGateway = productionByHostPort.get(gatewayHostPort(gateway));
            return productionGateway
                ? {...gateway, productionAssetRoot: productionGateway.remoteAssetRoot}
                : gateway;
        });
    }
    return validateGatewayList(config.gateways);
}

export function parseArgs(argv) {
    const values = {};
    for (let index = 0; index < argv.length; index += 2) {
        const name = argv[index];
        const value = argv[index + 1];
        if (!name?.startsWith('--') || value === undefined) {
            throw new Error(`invalid argument near ${name || '(empty)'}`);
        }
        if (name === '--probe-path' && Object.hasOwn(values, 'probe-path')) throw new Error('duplicate --probe-path');
        values[name.slice(2)] = value;
    }
    if (!['validate', 'stage', 'verify', 'rehearse', 'route-check'].includes(values.mode)) {
        throw new Error('--mode must be validate, stage, verify, rehearse or route-check');
    }
    if (values.mode !== 'route-check' && (!values.image || !SAFE_TAG_PATTERN.test(values['app-tag'] || ''))) {
        throw new Error('--image and a safe --app-tag are required');
    }
    if (values.mode === 'route-check' && !values.config) {
        throw new Error('--config is required for route-check');
    }
    if (values.mode === 'route-check') {
        if (!values['probe-path']) throw new Error('--probe-path is required for route-check');
        gameExecution.validateGatewayProbePath(values['probe-path']);
    } else if (Object.hasOwn(values, 'probe-path')) {
        throw new Error('--probe-path is only valid for route-check');
    }
    if (values.mode === 'rehearse' && !values['production-config']) {
        throw new Error('--production-config is required for rehearsal');
    }
    return values;
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.mode === 'route-check') {
        const gateways = loadConfig(path.resolve(args.config));
        await verifyGatewayRoutes(gateways, args['probe-path']);
        return;
    }
    const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rhospital-static-assets-'));
    try {
        const artifactRoot = path.join(workRoot, 'artifact');
        fs.mkdirSync(artifactRoot);
        extractArtifact(args.image, artifactRoot, args['docker-context'] || '');
        const distributing = ['stage', 'rehearse'].includes(args.mode);
        const entries = distributing ? null : validateArtifact(artifactRoot);
        if (entries) console.log(`static_asset_artifact=PASS files=${entries.length}`);
        const configPath = path.resolve(args.config || 'release/game-static-gateways.json');
        const gateways = loadConfig(configPath, {
            rehearsal: args.mode === 'rehearse',
            productionConfigPath: args['production-config']
        });
        console.log(`static_gateway_config=PASS gateways=${gateways.length}`);
        if (args.mode === 'validate') {
            return;
        }
        if (distributing) {
            await stageGateways(gateways, artifactRoot, args['app-tag'], run, console.log,
                args.mode === 'rehearse' ? 'rehearsal-' + crypto.randomUUID() : '');
        } else {
            await verifyGateways(gateways, entries);
        }
    } finally {
        fs.rmSync(workRoot, { recursive: true, force: true });
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
