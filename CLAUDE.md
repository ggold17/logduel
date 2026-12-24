# LogDuel

Compares WoW: Forever logs from Warcraft Logs. See README.txt for use. `node build.mjs` builds index.html from src/.

## What matters most to the user
The rotation: which spells are cast, in what order, how often, when, and how many. The goal is the highest possible damage, by never missing a cast and never casting something that does less damage than another available choice. Put this ahead of DPS, crit and gear when choosing what to build, what to show first and what to test.

## Tried against the real Warcraft Logs (23 December 2026, from a cloud session)
- Works: the PKCE sign-in on forever.warcraftlogs.com with a Public Client and redirect http://localhost:8787/. A client without Public Client ticked fails with a client_secret hint.
- Doesn't work: /api/v2/user and /api/v2/client both answer 404 with an empty message, the same for a valid pass, a made-up one and none. Cause unknown. Not caused by cloud addresses: the user's phone on 5G gets the same 404. Another project reported the same on 20 December (BGannon2/homies-wcl-discord-router issue 1). hyped-ogre PR 201 uses www.warcraftlogs.com for Forever data, so api.js tries that too; that worked on the user's phone on 23 December (which site answered wasn't noted). First real log read the same day: ability names carry ranks, such as "Arcane Shot (Rank 8)", so strip them with Core.base before matching a name.
- Report pages on the site sit behind a bot check. Don't try to get around it.
- Browser access: the preflight for /api/v2/user allows http://localhost:8787 with authorization and content-type, so api.js tries the launcher first and then the browser directly.
- Every field in the queries exists in the Forever schema (test/fixtures/forever-schema.json in meyverick/wclf-mcp).
- server.ps1 passes PSScriptAnalyzer's compatibility rules for Windows PowerShell 5.1 and runs in 7.4 on Linux. Never run on Windows itself.

## Context for every gap
The user asked for movement, enemy casts and damage taken to be checked by default. api.js loads enemy casts and the raid's damage taken (kept only for the player), core.js turns them into pos, foes and taken, and Rotation.scene and Rotation.conditions explain gaps with them. Positions are in hundredths of a yard, one per cast, so distances are straight-line minimums. Enemy casts and damage taken haven't been seen from the real site yet.

## Same setup
The user wants comparisons only with players on almost the same talents (within 2 to 3 points) and the same weapon style, because a two-hander changes how Survival plays. Core.sameSetup decides; the finder, the top 100 and the comparison header all use it. Real logs list talents as talentTree [{id, rank, nodeID}] with no names. An empty off hand counts as a two-hander.

The user also asked for a top 100 made only of players with their setup. That's a separate baseline (key ends |like, base.like holds the setup) which works down up to 20 ranking pages, checking each player with the cheaper Peek query first.
Building the zip: node build.mjs <client ID> <folder>, then zip the folder. Never commit that folder.


## How a weaving Survival Hunter plays
The user asked for this to be remembered. Movement is part of the rotation, not wasted time: the Hunter shoots from about 13 yards, walks in just after an Auto Shot fires, swings, and walks back out. Sources: the "How to weave" page in toxickevinferm/hunter-guide and the rotations in wowsims/forever (ui/specs/hunter/dps/apls), read 24 December 2026.
- Walk in right after Auto Shot fires. A melee swing restarts the Auto Shot timer, so a late swing pushes the next shot back. Auto Shot needs the player standing still while it winds up.
- The user's rule, "normal weave": walk in only while Arcane Shot and Aimed/Multi-Shot are cooling. "Max weave" goes in after every Auto Shot. The guide sims them within about 1% (1000 and 1008).
- Aimed Shot and Multi-Shot share a 6 second cooldown. Multi-Shot casts in about 0.45 s, Aimed Shot in about 1.75 s. The sim's default: Multi-Shot with two or more targets, or when Raptor Strike is ready, so the walk in isn't delayed; otherwise Aimed Shot. A rotation that never uses Aimed Shot is within about 3% on one target, slightly ahead in the published test results. Never call Multi-Shot on one target a mistake just because Aimed Shot hits harder.
- In melee: Raptor Strike, Mongoose Bite, a trap, then Wing Clip when nothing better is ready. Strider Kick gives no speed boost (the user, 24 December 2026; build 1.60.1.71619's data still lists 30%) and has an 8 second cooldown shared with Aimed Shot and Multi-Shot, so it replaces a shot. The guide's build doesn't take it.
- Volley at five or more targets. Serpent Sting on up to three targets while mana is above half.
- Worth measuring: Aimed Shots started with Raptor Strike ready, melee trips started with a shot ready, and the time from Auto Shot to the melee swing.

## Spells, talents and weaving in the app
The user wants LogDuel to know tooltip damage, base damage and every talent. src/hunter-data.js holds all 50 talents, the numbers logs use for them, and weapon damage; src/hunter.js holds the spell formulas, the weave checks and the advice. The Weaving and Spells and talents tabs, the whole-report page and the top 100 use them.
- Talent numbers: a log's talentTree id is a TraitNodeEntry ID. Take the name through TraitNodeEntry, then TraitDefinition, then SpellID, from wago.tools/db2/<table>/csv?build=<build>. Never guess names from ranks: a guess from ranks alone got 15 of 18 wrong. Text and weapons come from wowsims/forever (MIT).
- Formulas were checked against 32 real pulls, before armor: the usual hit was within about 5% for every spell except Volley, whose attack power share is unknown. Ammo and melee attack power aren't logged, so Auto Shot and Raptor Strike set them.
- Logged attackPower on casts is ranged attack power plus 14 x main hand DPS plus a constant 88 (measured, not explained). unmitigatedAmount is before armor and before the crit.
- Resourcefulness 2/2 cuts trap and melee mana by 60%. Logged costs are before that cut.
- Multi-Shot on one target isn't a mistake, and one trip's walk (Rotation's WALK) isn't idle time.
- Serpent Sting Rank 9 and Aspect of the Hawk Rank 7 come from books. Whether they drop yet wasn't checked.
- Some targets give nobody the 5% tracking bonus, so a missing bonus is only worth raising when the hits show it.
