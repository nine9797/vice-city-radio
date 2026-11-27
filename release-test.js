'use strict';

const releaseUrl = 'https://github.com/nine9797/vice-city-radio/releases/download/audio-delivery-test/';
const directRelease = new URLSearchParams(location.search).get('source') === 'releases';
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
      fallbackUrl: directRelease ? undefined : `${track.id}.mp3`,
    })),
  },
}];
