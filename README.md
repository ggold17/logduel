# LogDuel

Compares two Warcraft Logs reports for World of Warcraft: Forever, fight by fight, with the focus on rotation: missed casts, weaker spells cast first and late cooldowns.

`index.html` is the whole app. It runs as a website, or on a Windows PC with `Start LogDuel.bat` (see `README.txt`).

To sign in, choose Sign in and approve LogDuel with your own Warcraft Logs account. The online version and the Windows copy share one public client ID, which only works at their two addresses. To host LogDuel somewhere else, create your own client at https://forever.warcraftlogs.com/api/clients/ with **Public Client** ticked and your address as a redirect URL. Logs and the sign-in stay in your browser.

To change it, edit `src/` and run `node build.mjs`. Tests: `node --test test/*.test.js`, and `node test/browser.check.cjs` with Playwright installed.
