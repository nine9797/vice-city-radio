# Vice City Radio

A static player for 23 scheduled stations. Open `vcrr-live.html` in the project folder for local playback.

## Deploy on GitHub Pages

1. Upload the audio and artwork you have permission to publish to an HTTPS media host such as Cloudflare R2. Use the paths from `npm run --silent media:list` as object keys and enable byte-range requests for playback from the live position.
2. In the repository settings, add the public HTTPS media address as the `RADIO_MEDIA_BASE_URL` Actions variable. In **Pages**, set the source to **GitHub Actions**.
3. Push to `main` or run **Deploy to GitHub Pages** from the Actions tab. The workflow publishes `dist`.

Set the same media base URL locally and run `npm run build` to check the build before deploying.
