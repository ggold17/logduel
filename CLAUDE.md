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
On 30 December 2026 the user asked for their client ID to be built into the website so visitors needn't make one, and not shown on the page. It's in src/page.html. It's a public PKCE client: there is no secret, and none may ever be added. Whether visitors share one hourly allowance isn't documented; Check connection shows the points used.


## How a weaving Survival Hunter plays
The user asked for this to be remembered. Movement is part of the rotation, not wasted time: the Hunter shoots from about 13 yards, walks in just after an Auto Shot fires, swings, and walks back out. Sources: the "How to weave" page in toxickevinferm/hunter-guide and the rotations in wowsims/forever (ui/specs/hunter/dps/apls), read 24 December 2026.
- Walk in right after Auto Shot fires. A melee swing restarts the Auto Shot timer, so a late swing pushes the next shot back. Auto Shot needs the player standing still while it winds up.
- The user's rule, "normal weave": walk in only while Arcane Shot and Aimed/Multi-Shot are cooling. "Max weave" goes in after every Auto Shot. The guide sims them within about 1% (1000 and 1008).
- Aimed Shot and Multi-Shot share a 6 second cooldown. Multi-Shot casts in about 0.45 s, Aimed Shot in about 1.75 s. The sim's default: Multi-Shot with two or more targets, or when Raptor Strike is ready, so the walk in isn't delayed; otherwise Aimed Shot. A rotation that never uses Aimed Shot is within about 3% on one target, slightly ahead in the published test results. Never call Multi-Shot on one target a mistake just because Aimed Shot hits harder.
- In melee: Raptor Strike, Mongoose Bite, a trap, then Wing Clip when nothing better is ready. Strider Kick gives no speed boost (the user, 24 December 2026; build 1.60.1.71619's data still lists 30%) and has an 8 second cooldown shared with Aimed Shot and Multi-Shot, so it replaces a shot. The guide's build doesn't take it.
- Volley at five or more targets. Serpent Sting on up to three targets while mana is above half.
- Worth measuring: Aimed Shots started with Raptor Strike ready, melee trips started with a shot ready, and the time from Auto Shot to the melee swing.

## The dead zone and gaps
The user, 30 December 2026: between melee and shooting range nothing can be cast, so no casts there is fine. What matters is having as few skills as possible off cooldown while in it: go in after all ranged spells are used, and be out as they come back.
- Hunter.zones lists each stretch out of shooting range. It uses swings and shots, plus positions from casts and hits taken. It ends when you could have been back (your last swing, a global cooldown, then the walk), because later than that the log can't say where you were.
- Rotation: time in a zone is never a gap. A zone costs something only while Arcane Shot or Aimed/Multi-Shot sits ready. how 'early': ready before the swing, so it should have gone first. how 'late': back after the swing but before the player was. Around a trip, time with no shot ready isn't a gap either.
- From the user's 16 pulls, centre to centre on ordinary bosses: melee up to about 7 yards, never a shot closer than about 12 to 13. Both edges grow with the boss, so they're read from each log. The simulator has 5 and 11.7 yards, and 6.7 yards takes 0.95 s to cross.
- Hunter.reach says where each ability works. Traps only work in melee, so they're never "ready" at range. Abilities on a shared cooldown are charged once.
- Arcane Shot, Aimed Shot and Multi-Shot are always judged (Hunter.always), however rarely both players press them.
- Over those pulls: a shot ready before the swing on 59 of 193 trips against 35 of 253, but back too soon on 67 of 193 against 140 of 253. So the better player does the second one more. Don't present it as the main problem.

## Spells, talents and weaving in the app
The user wants LogDuel to know tooltip damage, base damage and every talent. src/hunter-data.js holds all 50 talents and the numbers logs use for them, src/weapons.js weapon damage, and src/hunter.js the spell formulas, the weave checks and the advice.
- Talent numbers: a log's talentTree id is a TraitNodeEntry ID. Take the name through TraitNodeEntry, then TraitDefinition, then SpellID, from wago.tools/db2/<table>/csv?build=<build>. Never guess names from ranks: a guess from ranks alone got 15 of 18 wrong. Text and weapons come from wowsims/forever (MIT).
- Formulas were checked against 32 real pulls, before armor: the usual hit was within about 5% for every spell except Volley, whose attack power share is unknown. Ammo and melee attack power aren't logged, so Auto Shot and Raptor Strike set them.
- Logged attackPower on casts is attack power plus floor(14 x the main hand's average hit / its normalised speed: dagger 1.7, one-hand 2.4, two-hand 3.3). The rule, 1.7 and 2.4 come from wowsims/forever EV-0086. 3.3 is Classic's value and matches the user's log within 4 attack power. unmitigatedAmount is before armor and before the crit.
- Resourcefulness 2/2 cuts trap and melee mana by 60%. Logged costs are before that cut.
- Multi-Shot on one target isn't a mistake.
- Serpent Sting Rank 9 and Aspect of the Hawk Rank 7 come from books. Whether they drop yet wasn't checked.
- Some targets give nobody the 5% tracking bonus, so a missing bonus is only worth raising when the hits show it.

## One review per class
The user plays Hunter but wants every class reviewed properly, one at a time: "hunter specific things should only be considered when comparing hunters". Rogue came second (24 December 2026). src/classes.js lists the classes that have a review and what each module must provide; Classes.both returns one only when both players share the class. The class tab, Spells and talents, the whole-report page and the top 100 all read from it, so a new class needs a data file, a module and a line there. Don't default to Hunter anywhere.
Getting real logs of a class: the cloud can't reach the API (404 on both addresses, checked again 24 December 2026) and archon.gg and wowhead.com show a bot check. Ask the user to use Save top logs for Claude in LogDuel (app: logduel-study, items[].raw is an ordinary saved log). wow.gg can be read and publishes rankings made from logs.

## Hunters who don't weave
The user asked on 30 December 2026 to check the other Hunter specs. src/hunter-styles.js picks a style from what the player did: Weave (src/hunter.js, unchanged), Ranged or Melee. A weaving build (two-hander and three points in Predator's Edge) that hardly went in still counts as Weave, because that's the mistake. Two styles are never judged by each other's rules (Classes.both gives null), but Classes.kin keeps Spells and talents, and core.advise says why.
- Sources: wowsims/forever's turret, turret_hawk and melee rotations. Only Survival has a weaving build there: "Beast Mastery deals more damage shooting from range".
- At range: Aimed Shot on one target, Multi-Shot on two or more, Volley at four. Serpent Sting always up. Summon Hawk shares Arcane Shot's cooldown and a hawk stays 18 seconds, up to two, so Hawk, Hawk, Arcane. Sniper Shot is a filler. With mana behind the boss's health, Aimed Shot Rank 1.
- In melee: Raptor Strike, trap, Mongoose Bite, Strider Kick, Wing Clip. These styles have no zones, so nothing counts as the dead zone.
- Never put weaving words on their pages. test/class.check.cjs looks for them on every tab.
- No real log of either style has been read yet. Hawks count as pets in a log, so whether the pet itself kept attacking can't be told while hawks are out.

## Shared helpers
src/rows.js holds what class modules share: rows that keep each number as two parts so fights add up (kinds 'use' and 'up'), missed uses, and beat, which finds where something regular stopped (swings, Auto Shots, pet hits). Paladin and the two Hunter styles use all of it, Rogue only beat.

## How a Rogue plays
Sources: wowsims/forever (sim/rogue, its rotation in ui/specs/rogue/dps/apls and evidence notes measured on hundreds of real logs), game tables from wago.tools (build 1.60.1.71619), wow.gg's guides (21 December 2026).
- Energy arrives 10 a second, 20 with Adrenaline Rush. The bar holds 100, or 110 with Vigor. Waiting for energy is fine; a full bar is waste. A cast's logged energy is from just before it paid.
- Finishers are stamped with the combo points they spent (power type 4), as real logs confirm. A finisher that misses keeps the points and gives back 80% of its energy.
- Every build: Shank whenever the bar has room (10 s cooldown, 8 s with Flash of Steel 5/5; 5 energy for 25 to 40 back). With Boot Knife, only at 3 points or fewer.
- Combat: Sinister Strike or Backstab, Slice and Dice always up at any points, Eviscerate at 5 (4 with Backstab), Adrenaline Rush at 50 energy or less with Slice and Dice up, Blade Flurry on cooldown even on one target. Slow main hand for Sinister Strike.
- Mutilate: Slice and Dice always up, Eviscerate at 3 or more, Cold Blood at 4 or more. No Rupture with Flawless Execution.
- Subtlety (Death Mark): Garrote always up through Ghostly Strike, Rupture at 4 or more, Death Mark every 10 s at 4 or more, Hemorrhage to build. The simulator leaves out Slice and Dice and Eviscerate; wow.gg keeps Slice and Dice once the bleeds are up. Death Mark stores 12% of physical damage a point, bleeds twice, poisons never.
- Average in Barrow Deeps on wow.gg, 23 December 2026: Subtlety 1,060 DPS, Assassination 952, Combat 874.
- Rechecked 30 December 2026 against wowsims/forever's current code (its Rogue rotation hadn't changed since 24 December) and build 1.60.1.71619, still the newest: every energy cost and cooldown matches. Corrected: Rupture is worth keeping up with Blood Splatter or Hemorrhage, not Serrated Blades, and never with Flawless Execution. Added: time in reach, Adrenaline Rush at 50 energy or less, and Thistle Tea (logged as Restore Energy, 100 energy, 5 minutes).
- Two weapons: a log calls both hands' swings Melee and doesn't say which hand it was, so the beat is uneven by nature. The user reported on 30 December 2026 that Rogues were told "Melee came late by 0.5 seconds" over and over. A Rogue who never missed got 39 to 87 false flags in 3 minutes, up to 80 DPS. Core.swingLimit now gives the longest a swing can take in reach (the faster weapon, no haste, plus 0.3 s), and only longer stretches count. Never judge dual wield by an average gap. A single weapon also has to pass its own unhasted speed, so losing haste isn't a late swing.
- Checked on 30 December 2026 against two real Subtlety logs the user sent (a saved comparison, kept out of the repo). What they proved, and what the code now relies on:
  - Energy comes in smoothly, 10 a second, not 20 every 2 seconds. Rogue.ledger follows it to within about 1 on nearly every cast.
  - Shank and Thistle Tea are logged after the energy they give, every other cast before it pays. Logged costs are before talents.
  - Boot Knife's Shank makes the next finisher 10 cheaper. Five pieces of the raid set take 5 off Eviscerate and Death Mark. Poised takes 10 off the first cast. A miss, dodge or parry gives 80% back, builders too.
  - Combo points sit on a target. Changing target loses them, which isn't the same as wasting them past five. Ruthlessness adds points the log doesn't show, so a count is only a minimum.
  - Death Mark stores 12% x Coup de Grace x points of physical damage on the target over 6 seconds, bleeds twice, Windfury Totem never, matching payouts to within a point. It has a cap: (156 + 245 x points + 0.04 x attack power x points) x (1 + crit) x Coup de Grace x 1.5. A third of the real marks reached it. A mark on a target that leaves pays 1.
  - Hits: Hemorrhage, Garrote, Rupture, Ghostly Strike and poisons within about 5%. unmitigatedAmount leaves out Hemorrhage's 40% on bleeds. Poisons carry a Roman numeral in their name. Ability names in these logs have no rank, so tell ranks apart by spell ID.
  - Both logs ran on for 9 seconds after the last enemy was beaten. Core.over finds that, and the class reviews stop there. Compare two players' DPS over the time both were really fighting, never over a window that runs past one of them.
  - Not seen yet: Slice and Dice, Adrenaline Rush, Mutilate, Backstab, Combat and Assassination.

## Roles
The user, 30 December 2026: casts, when they're cast, how effective they are and missed opportunities matter for every class and role, and each spec then needs checks for its own abilities. So every player has p.role (dps, tank or heal, from the class module or Core.roleOf).
- Two healers are compared by healing (Core.byOf gives 'heal'), anyone else by damage. measure(p, a, b, by) then reads p.heals. x.over holds overhealing, and the fourth cause in explain ('land') becomes the share that wasn't wasted. ui.js keeps both sets of words in TALK.
- Never call more healing better play. Healers get no DPS or HPS price on a mistake. Only pauses while the raid was hurt count (raw.hurt: raid damage taken per second).
- api.js reads Healing for healers and every Paladin, the whole raid's damage taken for healers (kept as hurt and fallen), and everyone's CombatantInfo for healers (kept as given: who carried their buffs).
- A class with only cooldowns to press (Rotation's filler is false) isn't blamed for pauses with nothing ready, and a gap counts only the casts that were off cooldown.
- A module can say which cast gets the credit for a hit with another name (credit), because Judgement's damage is logged as Judgement of Command and so on.
- Mana potions are logged as Restore Mana and use no global cooldown.

## How a Paladin plays
src/paladin.js holds three reviews in SPECS, one per spec. specOf picks by talents, except a Holy build that did more damage than twice its healing, or a Protection build with a two-hander, which count as Retribution. Sources: wowsims/forever (sim/paladin, ui/specs/paladin and the evidence notes named in the file), game tables of build 1.60.1.71619, wow.gg guides of 21 December 2026. Classes.both gives a review only when both players are the same spec.
- Judgement doesn't use up the seal and isn't on the global cooldown. 10 seconds, 8 with Improved Judgement. Seals last 30 seconds.
- Judgement of the Crusader, Light and Wisdom last 40 seconds and only white swings refresh them (EV-0117). In the user's raid two Paladins held theirs about 98% of the time on ordinary bosses.
- Retribution has two builds. Unsealed Wrath: each swing stores a copy of the seal, up to 3, and the first swing under another seal spends them, so three swings under Seal of Command, then one under Righteousness. Holy Shock: Judgement, Consecration, seal, Holy Strike, Holy Shock with Divine Favor. Never tell one to play like the other.
- Hammer of Wrath with a cast time restarts the swing, and is instant with Champion of the Light 5/5 (EV-0334).
- Protection: Righteous Fury multiplies threat by 1.8, and Holy threat by 1.9 again. Holy Shield has 4 charges, so it ends early. Holy Strike is 6 seconds with Shieldsworn. Judgement under Seal of Fury taunts.
- Holy: Oath of Light adds up to 350 to Flash of Light and 600 to Holy Light and Holy Shock on one ally. A Holy Shock that uses a Light's Vigil starts no cooldown. Infusion of Light has no charges since 15 December.
- Logged spell costs are before talents. Heals as the log shows them (amount, overheal) haven't been seen from the real site yet, and neither has any Paladin's own log. Check those first when one arrives: seal and buff names, which cast each hit is credited to, should-hit against did-hit, and whether Healing events carry absorbs from Seal of Fury.

## The raid sheet
raid/index.html is a separate page the user asked to have online (/logduel/raid/): a weaving trainer, boss cards, a shopping list and a gear plan. It stands alone, isn't built from src/ and isn't linked from LogDuel. Edit it directly. Keep character names and report links out of it.

## Was the coach right?
src/coach.js reads the WeaveCoach addon's saved file (WeaveCoachDB.tracks: one line per instruction) and sets it against the log. The user wants to know how closely they follow the addon and where it's right or wrong, so the addon can be corrected from real damage.
- Each instruction is followed by an 8 second window. Damage is before armor and crits, a sting or trap counts whole when it's cast, and an early sting pays for the ticks it replaced. Windfury is left out. Each fight is compared with itself, by number of targets.
- A verdict needs six of each and twice the spread luck would give. Moments with no action for 4 seconds are left out, because a mechanic probably caused them.
- One record goes with one pull (Coach.pair). Both files are called WeaveCoach.lua; the one under the account name is the right one.
- On the user's 11 kills of 29 December, replayed through the addon, this found that it told them to walk in with Serpent Sting down. That was fixed in 2.1.0.
