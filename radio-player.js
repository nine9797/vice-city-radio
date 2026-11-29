'use strict';

const mediaBaseUrl = document.currentScript.dataset.mediaBaseUrl;
const iphoneMediaBaseUrl = document.currentScript.dataset.iphoneMediaBaseUrl;
const mediaPaths = JSON.parse(document.querySelector('#radio-media-paths')?.textContent ?? '{}');
const singleDeck = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel');
const pagesMedia = new Set(JSON.parse(document.querySelector('#radio-pages-media')?.textContent ?? '[]'));
function assetUrl(file) {
  if (singleDeck) {
    if (pagesMedia.has(file)) return file;
    if (iphoneMediaBaseUrl) {
      return new URL(file.endsWith('.opus') ? `${file}.m4a` : file, new URL(iphoneMediaBaseUrl, document.baseURI)).href;
    }
  }
  return mediaBaseUrl ? new URL(mediaPaths[file] ?? file, new URL(mediaBaseUrl, document.baseURI)).href : file;
}

const stationArtwork = {
  vcrr: 'vcrr-cover/008452.png',
  'flash-fm': 'vcrr-cover/002400.png',
  'v-rock': 'vcrr-cover/000449.png',
  ...window.RADIO_ARTWORK
};
const stations = [...(window.ADDITIONAL_RADIO_STATIONS ?? [])];
const rap = {id:'vcrr', name:'Vice City Rap Radio', news:true, media:window.VCRR_MEDIA};
const rapSlot = stations.findIndex(station => station.id === 'vice-city-fm');
stations.splice(rapSlot < 0 ? 0 : rapSlot, 0, rap);
for (let index = stations.length - 1; index >= 0; index--) {
  if (!stations[index].media?.music?.length) stations.splice(index, 1);
}
for (const station of stations) {
  const stationVoice = window.RADIO_STATION_VOICES?.[station.id];
  if (stationVoice) Object.assign(station.media, stationVoice);
  if (station.news !== false && window.VCRR_NEWS?.length) station.media.news = window.VCRR_NEWS;
  for (const clip of [...station.media.music, ...(station.media.musicNight ?? [])]) {
    const metadata = window.RADIO_TRACK_TITLES?.[clip.id];
    if (metadata && !clip.title) Object.assign(clip, metadata);
  }
}
const epoch = Date.UTC(2026, 10, 1);
let player = new Audio();
let standby = new Audio();
const voice = new Audio();

const stationName = document.querySelector('#station-name');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const carousel = document.querySelector('.station-carousel');
const tiles = document.querySelector('#station-tiles');
const trackTitle = document.querySelector('#track-title');
const artist = document.querySelector('#artist');
const kind = document.querySelector('#kind');
const notice = document.querySelector('#notice');
const onAir = document.querySelector('#on-air');
const mute = document.querySelector('#mute');
const playLabel = document.querySelector('#play-label');
const playSymbol = document.querySelector('#play-symbol');
function alertPlayback(message) {
  notice.textContent = message;
  notice.hidden = !message;
}
const play = document.querySelector('#play');
const preferenceKey = document.currentScript.dataset.preferenceKey ?? 'vcrr-listener';
let preference = {};
try {
  preference = JSON.parse(localStorage.getItem(preferenceKey)) ?? {};
} catch {}
const volumeSlider = document.querySelector("#volume");
if (Number.isFinite(preference.volume)) volumeSlider.value = preference.volume;
let listeningVolume = Number(volumeSlider.value) / 100;
let muted = preference.muted === true || listeningVolume === 0;
function savePreference(listening = preference.listening !== false) {
  preference = {listening, volume: Number(volumeSlider.value), muted, station: stations[stationIndex]?.id};
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(preference));
  } catch {}
}
const labels = {music:'Music', advert:'Commercial Break', ident:'Station Jingle', news:'News', talk:'On-Air Talk'};
for (const station of stations) station.schedule = createRadioSchedule(station.media, epoch, station);
let stationIndex = Math.max(0, stations.findIndex(station => station.id === (preference.station ?? 'vcrr')));
let schedule = stations[stationIndex]?.schedule;
const stationButtons = stations.map((station, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'station-tile';
  button.setAttribute('aria-label', station.name);
  const logo = document.createElement('img');
  if (stationArtwork[station.id]) {
    logo.src = assetUrl(stationArtwork[station.id]);
    logo.alt = '';
    logo.width = logo.height = 256;
    logo.draggable = false;
    button.append(logo);
  } else {
    const fallback = document.createElement('span');
    fallback.className = 'station-logo-fallback';
    fallback.textContent = station.name;
    button.append(fallback);
  }
  button.addEventListener('click', () => tune(index));
  tiles.append(button);
  return {button, logo, wrap: null};
});
let useFallbackMedia = singleDeck;
const audioUrl = item => assetUrl((useFallbackMedia && item.fallbackUrl) || item.url || ('vcrr-live-media/' + item.id + '.mp3'));
let current;
let currentVoice;
let enabled = false;
let playAttempt;
let prepared;
let warming = false;
let boundaryTimer;
const fadeSeconds = .12;

function resetTransition() {
  clearTimeout(boundaryTimer);
  standby.pause();
  prepared = undefined;
  warming = false;
}

function prepareNext(segment) {
  const next = schedule.at(segment.end);
  if (prepared === next) return;
  standby.pause();
  standby.preload = 'auto';
  standby.muted = muted;
  standby.volume = 0;
  standby.src = audioUrl(next.item);
  prepared = next;
  warming = false;
}

function loadSegment(segment, at) {
  if (!singleDeck && prepared === segment) {
    player.pause();
    [player, standby] = [standby, player];
    if (Math.abs(player.currentTime - at) > .45) player.currentTime = at;
  } else {
    player.src = audioUrl(segment.item);
    if (!singleDeck) player.currentTime = at;
  }
  resetTransition();
  playAttempt = undefined;
  current = segment;
  showSegment(segment);
}

function transitionGain(segment, now, volume) {
  clearTimeout(boundaryTimer);
  const remaining = segment.end - now;
  const mediaRemaining = Number.isFinite(player.duration) ? player.duration - player.currentTime : remaining;
  const approaching = Math.min(remaining, Math.max(remaining - .2, mediaRemaining));
  if (!warming && (approaching <= fadeSeconds || (player.ended && remaining <= .5))) {
    warming = true;
    standby.play().catch(() => {});
  }
  const ready = warming && !standby.paused && standby.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
  const mix = ready ? Math.min(1, Math.max(0, 1 - approaching / fadeSeconds)) : 0;
  standby.volume = volume * mix;
  if (remaining <= .55) {
    const delay = approaching > fadeSeconds
      ? Math.max(8, Math.min(35, (approaching - fadeSeconds) * 1000))
      : Math.max(6, Math.min(14, remaining * 1000));
    boundaryTimer = setTimeout(tick, delay);
  }
  return 1 - mix;
}

function renderStation() {
  const station = stations[stationIndex];
  if (!station) return;
  stationName.textContent = station.name;
  for (const [index, card] of stationButtons.entries()) {
    const {button, logo} = card;
    const relative = (index - stationIndex + stations.length) % stations.length;
    const position = relative === 0 ? 'center' : relative === 1 ? 'right' : relative === stations.length - 1 ? 'left' : 'off';
    const last = button.dataset.position;
    card.wrap?.cancel();
    card.wrap = null;
    delete button.dataset.wrapping;
    if (!reducedMotion.matches && logo?.isConnected && ((last === 'left' && position === 'right') || (last === 'right' && position === 'left'))) {
      button.dataset.wrapping = '';
      const opacity = getComputedStyle(logo).opacity;
      const wrap = logo.animate([
        {opacity},
        {opacity: 0, offset: .24},
        {opacity: 0, offset: .64},
        {opacity}
      ], {duration: 560, easing: 'ease-out'});
      card.wrap = wrap;
      wrap.onfinish = () => {
        if (card.wrap !== wrap) return;
        delete button.dataset.wrapping;
        card.wrap = null;
      };
    }
    button.hidden = position === 'off';
    button.dataset.position = position;
    button.setAttribute('aria-pressed', String(relative === 0));
    if (!reducedMotion.matches && last === 'off' && position !== 'off') {
      button.animate([{opacity:0}, {opacity:1}], {duration:420, easing:'ease-out'});
    }
  }
}
function tune(index) {
  if (stations.length < 2) return;
  const next = (index + stations.length) % stations.length;
  if (next === stationIndex) return;
  stationIndex = next;
  schedule = stations[next].schedule;
  current = undefined;
  currentVoice = undefined;
  playAttempt = undefined;
  resetTransition();
  voice.pause();
  player.pause();
  renderStation();
  savePreference();
  alertPlayback('');
  tick();
}
document.querySelector('#previous-station').onclick = () => tune(stationIndex - 1);
document.querySelector('#next-station').onclick = () => tune(stationIndex + 1);
carousel.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  tune(stationIndex + (event.key === 'ArrowLeft' ? -1 : 1));
});
let touchStart;
let suppressTileClick = false;
tiles.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch') touchStart = {x:event.clientX, y:event.clientY, id:event.pointerId};
});
tiles.addEventListener('pointercancel', () => { touchStart = undefined; });
tiles.addEventListener('pointerup', event => {
  const start = touchStart;
  touchStart = undefined;
  if (!start || start.id !== event.pointerId) return;
  const dx = event.clientX - start.x, dy = event.clientY - start.y;
  if (Math.abs(dx) < 35 || Math.abs(dx) < 1.4 * Math.abs(dy)) return;
  suppressTileClick = true;
  tune(stationIndex + (dx < 0 ? 1 : -1));
  setTimeout(() => { suppressTileClick = false; }, 400);
});
tiles.addEventListener('click', event => {
  if (suppressTileClick && event.detail > 0) event.stopPropagation();
}, true);
function showSegment(segment) {
  const station = stations[stationIndex];
  const isMusic = segment.kind === 'music' && !station.format;
  kind.textContent = isMusic ? 'Now Playing' : 'On Air';
  trackTitle.textContent = isMusic ? (segment.item.title ?? 'Unlisted track') :
    segment.kind === 'music' ? (station.format === 'mix' ? 'Continuous Mix' : 'On-Air Talk') : labels[segment.kind];
  trackTitle.title = trackTitle.textContent;
  artist.textContent = isMusic ? segment.item.artist ?? '' : '';
  artist.title = artist.textContent;
  artist.hidden = !artist.textContent;
}
function tick() {
  if (!schedule) return;
  const now = (Date.now() - epoch) / 1000;
  const segment = schedule.at(now);
  const at = Math.max(0, now - segment.start);
  if (current !== segment) loadSegment(segment, at);
  if (!enabled) return;
  if (!singleDeck) prepareNext(segment);
  const seekReady = singleDeck ? HTMLMediaElement.HAVE_FUTURE_DATA : HTMLMediaElement.HAVE_METADATA;
  if (player.readyState >= seekReady && !player.seeking &&
      !player.ended && Math.abs(player.currentTime - at) > 1.6) player.currentTime = at;
  if (player.paused && !player.ended && playAttempt?.segment !== segment) {
    const attempt = {segment};
    playAttempt = attempt;
    player.play().catch(error => {
      if (playAttempt !== attempt || current !== segment || !enabled) return;
      if (error.name === 'AbortError') return;
      if (error.name !== 'NotAllowedError' && segment.item.fallbackUrl && !useFallbackMedia) {
        useFallbackMedia = true;
        resetTransition();
        current = undefined;
        tick();
        return;
      }
      setListening(false);
      alertPlayback(error.name === 'NotAllowedError'
        ? 'The station is live. Select Listen Live to turn on audio.'
        : 'Audio could not start. Try reconnecting.');
    }).finally(() => {
      if (playAttempt === attempt) playAttempt = undefined;
    });
  }
  const activeVoice = segment.voices.find(v => at >= v.at && at < v.at + v.item.seconds);
  if (activeVoice !== currentVoice) {
    currentVoice = activeVoice;
    voice.pause();
    if (activeVoice) {
      voice.src = audioUrl(activeVoice.item);
      voice.currentTime = at - activeVoice.at;
      voice.play().catch(() => {});
    }
  }
  if (activeVoice && !voice.paused && Math.abs(voice.currentTime - (at - activeVoice.at)) > 1.6) {
    voice.currentTime = at - activeVoice.at;
  }
  const duck = activeVoice && !voice.paused
    ? .52 + .48 * Math.max(0, 1 - Math.min(at - activeVoice.at, activeVoice.at + activeVoice.item.seconds - at) / .5)
    : 1;
  const volume = muted ? 0 : listeningVolume;
  player.volume = volume * duck * (singleDeck ? 1 : transitionGain(segment, now, volume));
  voice.volume = volume;
}
function setListening(value) {
  enabled = value;
  play.setAttribute('aria-pressed', String(value));
  playLabel.textContent = value ? 'Pause' : 'Listen Live';
  playSymbol.textContent = value ? 'Ⅱ' : '▶';
  onAir.dataset.live = String(value);
  onAir.textContent = value ? 'Live' : 'Paused';
  if (!value) {
    playAttempt = undefined;
    resetTransition();
    player.pause();
    voice.pause();
    currentVoice = undefined;
  }
}
function reflectMute() {
  player.muted = muted;
  standby.muted = muted;
  voice.muted = muted;
  mute.setAttribute('aria-pressed', String(muted));
  mute.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  document.querySelector('#mute-symbol').textContent = muted ? '×' : '♫';
  tick();
}
mute.onclick = () => {
  muted = !muted;
  if (!muted && listeningVolume === 0) {
    volumeSlider.value = 80;
    listeningVolume = .8;
  }
  savePreference();
  reflectMute();
};
volumeSlider.oninput = () => {
  listeningVolume = Number(volumeSlider.value) / 100;
  muted = listeningVolume === 0;
  savePreference();
  reflectMute();
};
play.onclick = () => {
  setListening(!enabled);
  savePreference(enabled);
  alertPlayback('');
  if (enabled) tick();
};
if (schedule) {
  renderStation();
  reflectMute();
  if (preference.listening !== false) {
    setListening(true);
    tick();
  }
  setInterval(tick, 250);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  window.addEventListener('focus', tick);
  for (const deck of [player, standby]) {
    deck.addEventListener('ended', () => { if (deck === player) tick(); });
  }
} else {
  trackTitle.textContent = 'Radio catalog unavailable';
  play.disabled = true;
}
