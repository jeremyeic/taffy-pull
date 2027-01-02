# Taffy Pull: design brief

A live candy tug-of-war for two devices. One board, both players at once, no turns. You sit at opposite ends. Make a match
and those columns are pulled toward **you**; the other player's matches pull toward them. Marshmallows ("mallows") sit in
the middle. Bring five home into your cocoa before they do.

**Everything here is ours**: name, characters, candy shapes, words, sounds. Don't copy or imitate any published match game's
candies, names, sounds, wording or look, and don't look them up.

## The rules (src/engine.js)
- 7 columns, 9 rows, 6 candies. Row 8 is player A's end (raspberry), row 0 is B's (mint). Everybody sees their own end at the bottom.
- The deal is the same from both ends (turned half way round), and so are the candies waiting beyond each end. Nobody is dealt better candies.
- **Match** three or more: they pop, and the column slides toward whoever made the match. New candies come in from the other player's end.
  So only candies popped *between you and a mallow* bring it closer.
- **Home**: a mallow that reaches your end drops into your cocoa. A new one appears in the middle row.
- **Closer is harder**: the nearer a mallow is to you, the fewer candies are left on your side of it, and the more on theirs.
- **Fair from both ends**: the deal is the same turned half way round, and whatever happens in the same step is taken in turns or from each player's own end
  (`fairly` in src/engine.js). tests/mirror_test.js plays every round turned round as well and wants the same board. Before that the near seat won 51.5% in Full house.
- **Zones** (the user asked for this on 2026-12-27): the two rows at each end belong to the player there, and only they can swap a piece in them. The five in
  the middle are shared. A swap across the line counts as in the zone. Matches, blasts and falling candies cross freely, and a yank can still take a mallow out of
  the other player's rows (otherwise nothing answers a mallow waiting at their pan). Three rows each was measured too: the board was shaken about twice as often
  and only a third of it was contested. `CFG.zone`. On one shared device each player swipes only their own half, so there the zone is the half, all but the
  middle row; with two rows, 30% of the specials ended up where their owner couldn't reach them.
- **Switching sides** (also asked for on 2026-12-27): a special that comes to rest in the other player's zone is theirs from then on, so pulling a column
  pulls specials too. One made in a zone belongs to that zone's player. Swapped in, it changes hands once the swap counts.
- **Specials** stay on the board and only their owner can set them off (the user asked for this on 2026-12-27): matched, swapped or caught in a blast by the
  other player, one pops like a plain candy, so you can still get rid of theirs. A ring in the owner's color shows whose it is. A swirl of theirs moves like
  a mallow: only with a candy that makes a match. Four in a line make a *rolling pin* (pops its row), an L or T makes a
  *fizz* (pops around it), five in a line make a *swirl* (swap it with a candy to pop all of that color).
- **Swap a mallow** (the user asked for this on 2026-12-27): a mallow changes places with a candy next to it, sideways, up or down, if that candy makes a
  match there. Otherwise both go back, and it sticks like any other swap. Swapped into a pan it is home, once the match counts. Not with a swirl or another mallow.
- **Two in a column** can happen that way: a mallow in the way of a pull is pushed along, and when the first goes home the column closing up often brings the second.
- **Yank**: every candy you pop fills your arm. When it's full (30 candies), swipe a mallow toward you: two rows, at once. It empties the arm. In any other
  direction it is a swap, full arm or not (`trade` in src/ui.js).
- **Touching counts**: a match beside a mallow drags it a row too. **Behind helps**: two mallows or more down, your
  arm fills half as fast again. The numbers are `behind`, `nudge` and `reach` in `CFG`.
- **Shake**: with fewer than two matches on the board, or on one device none in somebody's half, the candies are shuffled. Nobody is asked to wait.
- **Sticky fingers**: a swap that matches nothing sticks your hands for a moment. Being beaten to a match doesn't.
- First to five, or most after two minutes. A golden mallow worth two comes in for the last 20 seconds. Level: next one home wins. Best of three.

## Live play
The board is a fixed-step simulation, 30 steps a second, whole numbers only, a pure function of the seed and the swipes. Each swipe carries
the step it was made in. Both devices apply their own at once and wind back when an earlier one arrives from the other side, so the first
swipe counts, whoever has the slower line. Swaps take 5 steps to land, which hides up to about 165 ms of delay.
A round carries its own id, so two devices that disagree about which round this is ask for the whole state instead of drifting. A device has an id
too: a third one that opens the same code is told the table is taken.
On one device a swap belongs to the half it is in; along the middle row, to the side the finger started on (`E.sideOf`).
Roads (src/net.js): online through the game relay's live frames, nearby through the Pocket Table app, or one device with a player at each end.

**On purpose:** in the other games a touch only shows and a button does it, with an Undo. Not here: in a live race a swipe has to count at once.

## Sparing the battery (2027-01-01)
The page used to draw 60 pictures a second for ever, also when nobody played. Now it sleeps outside a round (`rest` in src/ui.js, tests/rest.py):
- **A round is never slowed down**, from the first count to the last candy, and neither is a lesson step: every frame is a step and a picture.
- **The slab behind a pop** (paused, the other player away or gone, the result): 10 pictures a second, none after 10 seconds.
- **The title screen**: 30 a second, 15 after 20 seconds without a touch (30 while the mallow swings), none after a minute; behind a sheet 10, and none after 10 seconds.
  It comes to rest with the mallow hanging still and its eyes open.
- **The other pages**: no pictures, and no frames asked for.
- **With a second device** the session goes on as before while the picture rests: it is stepped when `due()` (src/session.js) says a packet has to go or the other
  device has been silent too long, and as soon as a packet arrives. A timer never steps it, it only asks for a frame, so a hidden page sends nothing, as before.
- Any touch, key, turn, packet that changes something, or coming back to the page wakes it. What turns and breathes goes on from where it stood (`DRAW.slip`).

## Look
A seaside candy kitchen in daylight: pale marble slab, copper pans of cocoa at both ends, cream and peach air, cocoa-brown words.
Raspberry `#e2356f` is A, mint `#12a594` is B; their taffy ropes are striped with cream. Type: "Shrikhand" for titles and scores,
"Gabarito" for everything else. Candies are glossy, thick and different in shape as well as color. Mallows have faces.
Phones upright first: 393x852, 393x660 (Safari with its bars), 360x560; then tablets and sideways.
Words: short, plain, say what to do. "Device", not "phone". Hints may point at a match, never make it.

## Files and who owns them
| File | What |
|---|---|
| `src/engine.js`, `src/bot.js`, `src/net.js`, `src/session.js`, `src/draw.js`, `src/ui.js`, `src/style.css`, `src/taffy.src.html`, `build.py`, `tools/art*` | main session |
| `src/sfx.js`, `tests/sfx.html`, `tests/sfx_check.py` | sound effects and music |
| `../games-ios` (Nearby.swift live frames, mock_nearby.py, games.py, Catalog.swift, sync_games.py) | app helper |

All files are folded into one page by build.py: plain scripts sharing one scope, no imports, no network, and never the text `</script`.
Global names already taken: E, BOT, NET, SES, DRAW, UI, ART, SFX, ONGOING, $. Wrap each file as `const NAME = (() => {...})();`.

### SFX (src/sfx.js; WebAudio, made in code)
`init()` on the first touch, `play(name, {n, v, me})`, `music('home'|'play'|'rush'|'extra'|null)`, `on(bool)`, `musicOn(bool)`, `hold(bool)` (page hidden).
`me` is true for your own action, false for the other player's (quieter, a little lower or duller, so you can tell them apart).
| name | when |
|---|---|
| tap, join, react | buttons, the other player arrived, a reaction |
| lift, swap | a finger picks a candy up; two candies change places |
| nope, robbed | a swap that matched nothing (sticky); somebody got there first |
| pop `n` = 1,2,3.. | a match pops; n counts up in a cascade and the pitch climbs a scale |
| made | a special appears |
| roll, fizz, swirl | rolling pin, fizz, swirl go off |
| pull | a mallow is dragged a row or more by a match (taffy stretching); `me` = toward you |
| full, yank | the arm is full; a mallow is yanked |
| home, gold | a mallow plops into cocoa (`me` = yours); the golden one does |
| golden | the golden mallow arrives |
| count, go, tick, time | 3-2-1; start; each of the last 10 seconds; time's up |
| shuffle | no matches left, the slab is shaken |
| win, lose, level | end of a round or match |

## Pocket Table's screens (2026-12-28, games-ios/docs/LAYOUT.md)
- **The clock corner** of an iPhone Duo (`window.__sbox`, `--sbox-r/-l/-h`): `fit()` puts the slab and pans beside it or below it, whichever leaves bigger
  candies (`DRAW.place`/`DRAW.outer` work it out without drawing), and stops the top bars short of it; the home's top buttons, the pages' column, the lesson card,
  tips, sheets and what lies over the slab keep clear in style.css. Lays out again on `sbox`. tests/e2e.py `fits` checks both Duo sizes with the corner.
- **Big screens**: cells up to 124 px; pages in two columns from 800 px wide (`.pa`/`.pb`, which are `display:contents` on phones); the home's title and toy beside
  its buttons on wide landscape screens.
- **Games in progress** (`ONGOING` at the top of taffy.src.html): the one kept two-device game, while home offers "Back to your game" and its match isn't over.
  `?applist=1` tells the app and stops before anything else runs; `__openSaved(code)` and `?open=<code>` open it as that button does.
- **Deleting it** (2026-12-29, LAYOUT.md section 4): every list says `canDelete: true`. `__deleteSaved(code)` is Leave: connected, `leave()` itself (the
  other device hears it left, the road closes, home); not connected, `forget()` only (`ONGOING.forget`: `taffy.game` and `taffy.live`), and the screen stays.
  `?appdelete=<code>` forgets it before anything else runs, tells the list once and stops; the websites ignore it. A bye from a page that isn't connected
  would be ignored (`o.pg === peer.page`), so none is sent.
- **The app's sound settings** (section 5): `apply()` switches SFX on only when the game's switch and `window.__appAudio` both allow it, and runs again on
  `appaudio`. Settings says "Off in Pocket Table’s settings" under a switch the app has turned off. tests/e2e.py `app` and `audio`.
- **One name for every game** (section 6): `appName()` in ui.js makes a non-empty `window.__appPlayer.name` this device's `P.name`, kept as the name box
  keeps it (`tidyName`: trimmed, 14 letters), and puts it in the box unless it is being typed in; again on `appplayer`. Games already going keep their
  names. `keepName()` tells the app `{op:'name'}` when a tap keeps a new, non-empty name (not while the nearby list refreshes); a saved name is told once
  at start while the app's is "". Only with `__appPlayer`, so the websites and older apps hear nothing. tests/e2e.py `name`.

