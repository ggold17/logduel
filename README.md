# LogDuel

Compares two Warcraft Logs reports for World of Warcraft: Forever, fight by fight, with the focus on rotation: missed casts, weaker spells cast first and late cooldowns.

`index.html` is the whole app. It runs as a website, or on a Windows PC with `Start LogDuel.bat` (see `README.txt`).

To sign in, create a client at https://forever.warcraftlogs.com/api/clients/ with **Public Client** ticked and the address LogDuel runs at as a redirect URL. LogDuel shows the exact address to use. Logs and the sign-in stay in your browser.

To change it, edit `src/` and run `node build.mjs`. Tests: `node --test test/*.test.js`, and `node test/browser.check.cjs` with Playwright installed.
