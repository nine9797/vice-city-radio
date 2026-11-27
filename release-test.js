'use strict';

const releaseUrl = 'https://github.com/nine9797/vice-city-radio/releases/download/audio-delivery-test/';
const source = new URLSearchParams(location.search).get('source');
const testTracks = [
  {id: 'range-test', title: 'Test Tone A'},
  {id: 'range-test-b', title: 'Test Tone B'},
];

window.ADDITIONAL_RADIO_STATIONS = [{
  id: 'release-test',
  name: 'Release Test',
  media: {
    music: testTracks.map(track => ({
      ...track,
      seconds: 18,
      url: `${releaseUrl}${track.id}.mp3`,
      fallbackUrl: source === 'releases' ? undefined : `${track.id}.mp3`,
    })),
  },
}];

if (source === 'vcrr') {
  const name = 'Vice City Rap Radio';
  const clip = (id, seconds, metadata = {}) => ({
    id, seconds, url: `${releaseUrl}${id}.mp3`, fallbackUrl: `${id}.mp3`, ...metadata,
  });
  document.title = name;
  document.querySelector('h1').textContent = name;
  window.RADIO_ARTWORK = {'vcrr-preview': 'vcrr-cover.png'};
  window.ADDITIONAL_RADIO_STATIONS = [{
    id: 'vcrr-preview',
    name,
    media: {
      music: [
        clip('21-savage-cookin', 111.329354, {title: 'Cookin', artist: '21 Savage'}),
        clip('310babii-soak-city', 239.255625, {title: 'Soak City', artist: '310babii feat. Mustard, Tyga, Blueface, OhGeesy & BlueBucksClan'}),
      ],
      intro: [clip('vcrr-dj-intro', 9.54)],
      news: [clip('vcrr-news', 71.081604)],
    },
  }];
}
