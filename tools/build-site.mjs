import { hash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const output = join(root, 'dist');
const catalogReleaseBase = 'https://github.com/nine9797/vice-city-radio/releases/download/';
const catalogReleasePrefix = 'radio-media-20261127';
const runFile = promisify(execFile);
const catalogs = [
  'vcrr-live-media.js',
  'vcrr-live-news.js',
  'radio-stations.js',
  'radio-artwork.js',
  'radio-track-titles.js',
  'radio-station-voices.js',
];
const staticFiles = [
  ...catalogs,
  'vcrr-schedule.js',
  'radio-player.js',
  'radio-theme.css',
  'radio-sunset.webp',
  'release-test.js',
  'audio-diagnostics.html',
];

async function listMedia({vcrrOnly = false} = {}) {
  const scope = { window: {} };
  for (const file of catalogs) {
    const data = await readFile(join(root, file), 'utf8');
    runInNewContext(data, scope, { filename: file, timeout: 1000 });
  }

  const files = new Set(['vcrr-cover/008452.png']);
  function collect(value) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.id === 'string' && Number.isFinite(value.seconds)) {
      files.add(value.url ?? `vcrr-live-media/${value.id}.mp3`);
      return;
    }
    for (const child of Object.values(value)) collect(child);
  }

  collect(scope.window.VCRR_MEDIA);
  collect(scope.window.VCRR_NEWS);
  if (!vcrrOnly) {
    for (const art of Object.values(scope.window.RADIO_ARTWORK)) files.add(art);
    collect(scope.window.ADDITIONAL_RADIO_STATIONS);
    collect(scope.window.RADIO_STATION_VOICES);
  }
  return [...files].sort();
}

function readMediaBase(variable) {
  const value = process.env[variable]?.trim();
  if (!value) throw new Error(`Set ${variable} to the public HTTPS base URL of your media.`);
  if (value === './' && variable !== 'RADIO_MEDIA_RELEASE_BASE_URL') return value;
  const url = new URL(value);
  const local = !process.env.VERCEL && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((!local && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) {
    throw new Error(`${variable} must be an HTTPS base URL without credentials, a query, or a fragment.`);
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}

async function planReleases(prefix = process.env.RADIO_MEDIA_RELEASE_TAG_PREFIX?.trim()) {
  if (!prefix || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(prefix)) {
    throw new Error('Set RADIO_MEDIA_RELEASE_TAG_PREFIX to a versioned release tag prefix.');
  }
  const names = new Set();
  const paths = await listMedia();
  return paths.map((path, index) => {
    const filename = path.replaceAll('/', '--');
    const key = filename.toLowerCase();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(filename) || names.has(key)) {
      throw new Error(`Media path cannot be used as a unique release filename: ${path}`);
    }
    names.add(key);
    const tag = `${prefix}-${String(Math.floor(index / 1000) + 1).padStart(2, '0')}`;
    return {path, tag, filename};
  });
}

async function hasLocalFile(path) {
  try {
    const file = await stat(path);
    return file.isFile() && file.size > 0;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

async function mirrorMedia(plan, baseUrl, {resume = false} = {}) {
  let next = 0;
  async function download() {
    while (next < plan.length) {
      const {path, tag, filename} = plan[next++];
      const destination = join(output, path);
      if (resume && await hasLocalFile(destination)) continue;
      const temporary = `${destination}.part`;
      await mkdir(dirname(destination), {recursive: true});
      for (let attempt = 1; ; attempt++) {
        try {
          const response = await fetch(new URL(`${tag}/${filename}`, baseUrl), {signal: AbortSignal.timeout(60000)});
          const length = Number(response.headers.get('content-length'));
          if (!response.ok || !response.body || !length) {
            await response.body?.cancel();
            throw new Error(`Invalid download response (HTTP ${response.status})`);
          }
          await pipeline(response.body, createWriteStream(temporary));
          if ((await stat(temporary)).size !== length) throw new Error('Incomplete download');
          await rename(temporary, destination);
          break;
        } catch (error) {
          await rm(temporary, {force: true});
          if (attempt === 4) throw new Error(`Could not mirror ${path}: ${error.message}`);
          await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
      }
    }
  }
  await Promise.all(Array.from({length: 8}, download));
}

async function downloadLocalMedia() {
  const iphone = process.argv.includes('--iphone');
  if (iphone) {
    try {
      await runFile('ffmpeg', ['-version']);
    } catch {
      throw new Error('Install FFmpeg and make it available on PATH to prepare iPhone audio.');
    }
  }
  const plan = await planReleases(catalogReleasePrefix);
  console.log(`Downloading ${plan.length} catalog files into dist. Existing files will be reused.`);
  await mirrorMedia(plan, catalogReleaseBase, {resume: true});
  if (iphone) {
    for (const {path} of plan) {
      if (!path.endsWith('.opus')) continue;
      const input = join(output, path);
      const destination = `${input}.m4a`;
      if (await hasLocalFile(destination)) continue;
      const temporary = `${destination}.part`;
      try {
        await runFile('ffmpeg', [
          '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', input,
          '-vn', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-f', 'mp4', temporary,
        ]);
        await rename(temporary, destination);
      } finally {
        await rm(temporary, {force: true});
      }
    }
  }
  console.log('Local media is ready.');
}

async function build() {
  const local = process.argv.includes('--local');
  const useReleases = !local && Boolean(process.env.RADIO_MEDIA_RELEASE_BASE_URL?.trim());
  const mediaBaseUrl = local ? './' : readMediaBase(useReleases ? 'RADIO_MEDIA_RELEASE_BASE_URL' : 'RADIO_MEDIA_BASE_URL');
  const source = await readFile(join(root, 'vcrr-live.html'), 'utf8');
  const playerTag = '<script src="radio-player.js">';
  if (!source.includes(playerTag)) throw new Error('Radio player script tag missing from the page.');
  const playerVersion = hash('sha256', await readFile(join(root, 'radio-player.js'))).slice(0, 12);
  const playerSource = `radio-player.js?v=${playerVersion}`;
  const escapeAttribute = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  const iphoneMediaBase = local
    ? (process.argv.includes('--iphone') ? './' : '')
    : (process.env.RADIO_MEDIA_IPHONE_BASE_URL?.trim() ? readMediaBase('RADIO_MEDIA_IPHONE_BASE_URL') : '');
  const iphoneBase = iphoneMediaBase ? ` data-iphone-media-base-url="${escapeAttribute(iphoneMediaBase)}"` : '';
  const support = process.env.RADIO_SUPPORT_URL?.trim();
  let supportLink = '';
  if (support) {
    const url = new URL(support);
    if (url.protocol !== 'https:' || url.username || url.password) {
      throw new Error('RADIO_SUPPORT_URL must be an HTTPS URL without credentials.');
    }
    supportLink = `<footer class="radio-support"><a href="${escapeAttribute(url.href)}" target="_blank" rel="noopener noreferrer">Support the project</a></footer>`;
  }
  let mediaPaths = '';
  let mirror = [];
  if (useReleases) {
    const plan = await planReleases();
    const paths = Object.fromEntries(plan.map(({path, tag, filename}) => [path, `${tag}/${filename}`]));
    mediaPaths = `<script type="application/json" id="radio-media-paths">${JSON.stringify(paths).replaceAll('<', '\\u003c')}</script>\n`;
    if (process.argv.includes('--mirror-vcrr')) {
      const vcrrPaths = new Set(await listMedia({vcrrOnly: true}));
      mirror = plan.filter(({path}) => vcrrPaths.has(path));
      mediaPaths += `<script type="application/json" id="radio-pages-media">${JSON.stringify([...vcrrPaths]).replaceAll('<', '\\u003c')}</script>\n`;
    }
  }
  const html = source
    .replace('<!-- radio-support -->', () => supportLink)
    .replace(playerTag, `${mediaPaths}<script src="${playerSource}" data-media-base-url="${escapeAttribute(mediaBaseUrl)}"${iphoneBase}>`);
  let preview = source.replace('Tune into 23 stations on Vice City Radio.', 'Test live playback from GitHub Releases.')
    .replace('<title>Vice City Radio</title>', '<title>Release Test</title>')
    .replace('Vice City <span>Radio</span>', 'Release <span>Test</span>')
    .replace(playerTag, `<script src="release-test.js"></script>\n<script src="${playerSource}" data-preference-key="vcrr-release-test">`);
  for (const file of catalogs) preview = preview.replace(`<script src="${file}"></script>`, '');

  await mkdir(output, { recursive: true });
  const expected = new Set(['index.html', 'release-test.html', ...staticFiles]);
  const mediaDirectories = new Set((local ? await listMedia() : mirror.map(({path}) => path)).map(path => path.split('/')[0]));
  const unexpected = (await readdir(output)).filter(file => !expected.has(file) && !mediaDirectories.has(file));
  if (unexpected.length) throw new Error(`Move unexpected files out of dist before building: ${unexpected.join(', ')}`);

  await Promise.all(staticFiles.map(file => copyFile(join(root, file), join(output, file))));
  if (mirror.length) await mirrorMedia(mirror, mediaBaseUrl);
  await writeFile(join(output, 'index.html'), html);
  await writeFile(join(output, 'release-test.html'), preview);
  console.log(`Built ${expected.size + mirror.length} files in dist.`);
}

if (process.argv.includes('--media-list')) {
  console.log((await listMedia()).join('\n'));
} else if (process.argv.includes('--release-plan')) {
  console.log(JSON.stringify(await planReleases(), null, 2));
} else if (process.argv.includes('--download-media')) {
  await downloadLocalMedia();
} else {
  await build();
}
