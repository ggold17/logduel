LogDuel: compare two Warcraft Logs reports for WoW Forever

START (Windows)
1. Unzip the whole folder somewhere permanent.
2. Double-click "Start LogDuel.bat". Windows may warn you about a downloaded file; choose More info, then Run anyway.
3. LogDuel opens at http://localhost:8787/ in your browser. Keep the black window open while you use it.

FIRST TIME ON EACH PC
1. Go to https://forever.warcraftlogs.com/api/clients/ and choose Create Client.
2. Name: LogDuel. Redirect URL: http://localhost:8787/   Tick Public Client.
3. Paste the client ID into LogDuel and choose Sign in. You can use the same client ID on both PCs.

IF IT DOESN'T WORK
Choose Check connection at the bottom of the first screen. It tests each step and says which one failed.
If Warcraft Logs refuses the launcher, LogDuel asks from your browser instead, by itself.
If it says it couldn't make sense of a log, choose Save comparison: the file holds what's needed to fix it.

COMPARE
Paste your report link and theirs, pick the boss, the pulls and the players, then choose Compare.
A link copied while looking at a fight or player picks that fight or player for you.

DURING A RAID
If your log is still being uploaded live, choose Check for new pulls under your character. It picks the newest finished pull of the boss you're on.

ROTATION
The first tab after comparing. It lists missed casts, weaker spells cast while a stronger one was ready, late cooldowns, early refreshes and held-up auto shots, with a rough damage cost for each.
- Choose Show me to jump to that moment on the timeline.
- These are estimates. Each gap says how far you moved, what the enemies cast and what hit you, but LogDuel can't tell whether a mechanic forced you to stop. It reads cooldowns from the log itself.
- For rogues it shows time at full energy instead of gaps. Warriors and feral druids get gaps only for now.

WEAVING (Hunters)
Shows how often you walk into melee, how long after Auto Shot you swing, and every trip one by one, next to the other player.
You can't cast in the dead zone between melee and shooting range, so time there is never counted as a gap. LogDuel counts the shots that sat ready meanwhile: ready before you swung means you went in too soon, and back before you were in range means you came out too late.
The top 100 shows the same numbers for top players. Refresh a baseline you collected before 30 December 2026 to get all of them.

ENERGY AND FINISHERS (Rogues)
Shows energy wasted while your bar was full, how long Slice and Dice, Rupture and Garrote ran, Shanks and Death Marks used, combo points on each finisher, and attacks parried because you stood in front. Waiting for energy isn't counted as a mistake.
The advice depends on your talents. These checks haven't been tried on a real Rogue log yet.

SPELLS AND TALENTS (Hunters and Rogues)
Shows each spell's tooltip, what it should hit for with your weapon, attack power and talents, what it did hit for, and its damage per mana or energy. Below that are both players' talents by name.
A class's own tabs only appear when both players are that class.

FIND A PLAYER LIKE YOU
Load your own log and choose Find one like me, or choose Find a similar player from any comparison.
It searches the rankings for your class and spec on that boss, highest DPS first. It keeps to players within 3 talent points of you who use the same weapon style, such as a two-hander. You can loosen either one. Kill time, team comp and gear are each optional.
- Team comp is the share of the raid with matching classes and specs. Logs don't reliably show who was in your 5-player group, so check the Buffs tab after comparing.
- It stops after 8 matches or 40 opened logs. Keep looking carries on from there.

TOP 100 BASELINES
Paste just your own link, pick the boss, pull and character, then choose Compare mine with the top 100.
The first time, LogDuel collects the top 100 ranked logs for that spec and boss. Keep it open while it works.
- Top 100 with my setup keeps going down the rankings until it has 100 players within 3 talent points of you who use the same weapon style. It opens more logs, so it takes longer.
- It pauses by itself at Warcraft Logs' hourly allowance and carries on afterwards. Everything is saved as it goes.
- Baselines still waiting in line are remembered if you close LogDuel. Choose Carry on when you're back.
- Private logs are skipped and the next one down is used. Some specs may have fewer than 100 ranked logs.
- Top 100 baselines, then All baselines, lets you collect other specs and bosses, refresh old ones, or save them all to a file for your other PC.

SAVE TOP LOGS FOR CLAUDE
Top 100 baselines, then All baselines. Pick a boss and a class, and choose Save logs. It saves every cast, hit and buff from the top 6 players of each damage spec to one file. Attach it in your chat with Claude to have that class studied.

UPDATING FROM AN OLDER COPY
Close LogDuel, unzip this over the old folder and start it again. Your sign-in and baselines are kept in your browser.

WHAT IT CAN AND CAN'T TELL YOU
- The DPS figures split the gap exactly between number of attacks, hit size, crit and misses. They show where the gap is, not a promise of what one change will gain.
- "Time not casting" is an estimate based on a 1.5 second global cooldown.
- Gear, stats and mana need Advanced Combat Logging to have been on.
- Baselines describe what top players do, not what is mathematically best. Gear also reflects what has dropped.
- Only you and Warcraft Logs see your data. Your sign-in stays in your browser.

FILES
index.html is the whole app. server.ps1 serves it to this PC and passes requests to Warcraft Logs.
src, test and build.mjs are the source, for making changes (needs Node: node build.mjs).
