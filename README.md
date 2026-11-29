# Vice City Radio

A browser radio player with 23 stations running around the clock. Each station follows a clock-based schedule of tracks, DJ lines, jingles, news and commercials. Tuning in joins the station at its current point in the broadcast.

[Listen live at vc-radio.online](https://vc-radio.online/)

## Run locally

Install [Node.js 24](https://nodejs.org/) and Git, then run these commands in a terminal.

```sh
git clone https://github.com/nine9797/vice-city-radio.git
cd vice-city-radio
npm run media:download
npm run build:local
npm start
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The first run downloads approximately 4.84 GB of audio and artwork into `dist/` and fetches the local HTTP server. The download command reuses files already present, so you can rerun it after an interruption. Once installed, the local player serves the catalog from your own machine.

### iPhone and iPad

Install [FFmpeg](https://ffmpeg.org/download.html) and make sure `ffmpeg` is on your PATH. These commands prepare AAC copies of the Opus files and tell the player to use them on iPhone and iPad. The AAC copies require about 820 MB of additional storage.

```sh
npm run media:download -- --iphone
npm run build:local -- --iphone
```

For testing on a phone on the same network, run the server with a LAN binding and open `http://YOUR_COMPUTER_IP:8080` on the phone.

```sh
npm exec --yes --package=http-server@14.1.1 -- http-server dist -a 0.0.0.0 -p 8080 -c-1
```

## Download the audio files

The release attachments contain the individual tracks, DJ clips, jingles, news, commercials and artwork used by the player.

- [Media release 1 of 4](https://github.com/nine9797/vice-city-radio/releases/tag/radio-media-20261127-01)
- [Media release 2 of 4](https://github.com/nine9797/vice-city-radio/releases/tag/radio-media-20261127-02)
- [Media release 3 of 4](https://github.com/nine9797/vice-city-radio/releases/tag/radio-media-20261127-03)
- [Media release 4 of 4](https://github.com/nine9797/vice-city-radio/releases/tag/radio-media-20261127-04)

`npm run --silent media:list` prints the relative media paths. In release attachments, `--` stands for the path separator, so `vcrr-live-media--17612a79.mp3` belongs at `dist/vcrr-live-media/17612a79.mp3`. Music, voices and artwork remain the property of their respective rights holders.

## Deploy

The public site runs on Firebase Hosting. To deploy a local build, serve `dist/` as the hosting directory and enable byte-range requests so the player can seek to the current broadcast position. Include the AAC copies for iPhone and iPad support.

For a separate HTTPS media host, set `RADIO_MEDIA_BASE_URL` before running `npm run build`. Set `RADIO_MEDIA_IPHONE_BASE_URL` when the host also serves the `.opus.m4a` copies under the same relative paths.

For a media catalog on GitHub Releases, set `RADIO_MEDIA_RELEASE_BASE_URL` to the repository's `releases/download/` URL and `RADIO_MEDIA_RELEASE_TAG_PREFIX` to the catalog tag prefix before building. Run `npm run --silent media:release-plan` with that prefix to list the expected tags and attachment names. The GitHub Pages workflow reads these values from repository variables.

## Support link

Set `RADIO_SUPPORT_URL` to an HTTPS crypto donation page before building to add a **Support the project** link below the player.
