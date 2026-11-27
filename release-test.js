'use strict';

const releaseUrl = 'https://github.com/nine9797/vice-city-radio/releases/download/audio-delivery-test/';

window.ADDITIONAL_RADIO_STATIONS = [{
  id: 'release-test',
  name: 'Release Test',
  media: {
    music: [
      {id: 'range-test', title: 'Test Tone A', seconds: 18, url: `${releaseUrl}range-test.mp3`, fallbackUrl: 'range-test.mp3'},
      {id: 'range-test-b', title: 'Test Tone B', seconds: 18, url: `${releaseUrl}range-test-b.mp3`, fallbackUrl: 'range-test-b.mp3'},
    ],
  },
}];
