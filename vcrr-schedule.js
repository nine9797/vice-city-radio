
'use strict';
function createRadioSchedule(media, epoch, {
  seed: stationSeed = 0xA7E557A1, repeatWindow = 30, nightRepeatWindow = repeatWindow,
  adInterval = 480, adRamp = 320
} = {}) {
  const segments = [];
  const history = [];
  const lastEnd = {advert: -800, ident: -300, news: -1800, talk: -1800};
  const previous = {};
  let cursor = 0;
  let seed = stationSeed;
  function random() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  function choose(pool, previousId) {
    if (!pool?.length) return null;
    const available = pool.filter(item => item.id !== previousId);
    const candidates = available.length ? available : pool;
    return candidates[Math.floor(random() * candidates.length)];
  }
  function append(kind, item, voices = []) {
    const segment = {kind, item, start: cursor, end: cursor + item.seconds, voices};
    segments.push(segment);
    cursor = segment.end;
  }
  function pickBreak() {
    const adAge = cursor - lastEnd.advert;
    const options = [
      ['music', 1],
      ['advert', Math.max(0, Math.min(1, (adAge - adInterval) / adRamp))],
      ['ident', cursor - lastEnd.ident >= 300 ? .35 : 0],
      ['news', cursor - lastEnd.news >= 1800 ? .55 : 0],
      ['talk', cursor - lastEnd.talk >= 1800 ? .25 : 0]
    ].filter(([kind, weight]) => weight && (kind === 'music' || media[kind]?.length));
    let ticket = random() * options.reduce((total, [, weight]) => total + weight, 0);
    return options.find(([, weight]) => (ticket -= weight) < 0)?.[0] ?? 'music';
  }
  function speech(track, kind, nextKind) {
    if (random() >= .85) return null;
    if (kind === 'outro') {
      const links = nextKind === 'news' ? media.newsLink : nextKind === 'advert' ? media.adLink : null;
      if (links?.length) return choose(links);
    }
    const specific = media.specific?.[track.id]?.[kind];
    if (specific && random() < .7) return Array.isArray(specific) ? choose(specific) : specific;
    if (kind === 'intro') {
      const hour = (new Date(epoch + cursor * 1000).getUTCHours() + 3) % 24;
      const pool = hour >= 5 && hour < 9 ? media.morning : hour >= 12 && hour < 14 ? media.afternoon : hour >= 19 && hour < 21 ? media.evening : null;
      if (pool?.length && random() < .8) return choose(pool);
    }
    return choose(media[kind], previous[kind]);
  }
  function extend() {
    const hour = (new Date(epoch + cursor * 1000).getUTCHours() + 3) % 24;
    const night = media.musicNight?.length && (hour >= 21 || hour < 3);
    const pool = night ? media.musicNight : media.music;
    const windowSize = Math.min(night ? nightRepeatWindow : repeatWindow, pool.length - 1);
    const excluded = new Set(windowSize ? history.slice(-windowSize) : []);
    const track = choose(pool.filter(item => !excluded.has(item.id)));
    history.push(track.id);
    if (history.length > Math.max(repeatWindow, nightRepeatWindow)) history.shift();

    const songStart = cursor;
    cursor += track.seconds;
    const nextKind = pickBreak();
    cursor = songStart;
    const intro = speech(track, 'intro', nextKind);
    const outro = speech(track, 'outro', nextKind);
    const voices = [];
    if (intro && intro.seconds + 2 < track.seconds) {
      voices.push({item: intro, at: 1});
      previous.intro = intro.id;
    }
    const outroAt = outro ? track.seconds - outro.seconds - .4 : 0;
    if (outro && outroAt >= (intro?.seconds ?? 0) + 2) {
      voices.push({item: outro, at: outroAt});
      previous.outro = outro.id;
    }
    append('music', track, voices);
    if (nextKind !== 'music') {
      const insert = choose(media[nextKind], previous[nextKind]);
      append(nextKind, insert);
      previous[nextKind] = insert.id;
      lastEnd[nextKind] = cursor;
    }
  }
  return {
    at(seconds) {
      const target = Math.max(0, seconds);
      while (cursor <= target) extend();
      let lo = 0, hi = segments.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (segments[mid].end <= target) lo = mid + 1;
        else hi = mid;
      }
      return segments[lo];
    }
  };
}
