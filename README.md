# Taffy Pull

A live candy tug-of-war for two. One slab of candy, both of you swiping at once, no turns. Match candies between you and a
marshmallow and its column slides your way. Bring five home into your cocoa before the other player does.

**Play:** https://jeremyeic.github.io/taffy-pull/

An original game: its rules, characters, candies, words, music and sounds are its own.

## A round
- **Match** three or more: they pop, and the column slides toward whoever made the match. New candies come in from the far end,
  so only candies popped *between you and a mallow* bring it closer.
- **Swap a mallow** with a candy next to it, sideways too, as long as the candy makes a match.
- **Bigger matches** leave a special that only you can set off (the ring shows whose it is): four in a line a rolling pin, an L or T a fizz, five a swirl.
- **Your two rows:** only you can swipe in the two rows at your end, and only they can in theirs. A special that lands in the other player's rows becomes theirs.
- **Yank:** every candy you pop fills your arm. When it's full, swipe a mallow toward you and drag it two rows.
- **Sticky fingers:** a swap that matches nothing sticks your hands for a moment.
- Two minutes, best of three. A golden mallow worth two turns up near the end. Rounds after the first can bring a twist.

## Ways to play
Two devices online with a code, two devices nearby without internet (in the Pocket Table app), one device lying flat with a
player at each end, and practice against four computer players. There's a six-step lesson, and a head start for uneven pairs.

## Work on it
`src/` is the source. `python3 build.py` writes `index.html`, `sw.js` and the manifest at the root, which GitHub Pages serves
(icons need Pillow). Don't edit those by hand. `DESIGN.md` has the rules in full and how live play stays in step.

| File | What it is |
|---|---|
| `src/engine.js` | The rules: a fixed-step simulation, the same on both devices |
| `src/session.js` | Two devices, one round: late swipes, pauses, dropped lines, reloads |
| `src/net.js` | The roads: online relay, nearby |
| `src/bot.js` | The computer players |
| `src/draw.js`, `src/ui.js`, `src/style.css` | The table and the screens |
| `src/sfx.js` | Music and effects, all made in code |
| `src/report.js` | Report a problem (in Settings and on the Paused pop): the games' shared sheet, copied from `games-ios/report/report.js` by its `tools/report_copy.py`. Don't edit it here |
| `tools/art.py`, `tools/icon.py` | Render the candies and the icon |

## Tests
- `python3 tests/run.py` runs the rules and sync tests in macOS `jsc`. `sync 12000` plays that many random matches over bad lines
  (`sync 12000 rest`: on devices that sleep between rounds, as the page does);
  `play 1 1 600 crowd` measures balance with that twist.
- `python tests/e2e.py [names]` plays whole matches between two pages in Chrome (needs Playwright), against `tests/mock_relay.py`.
- `python tests/rest.py` checks that the page stops drawing when nobody plays, and that everything still happens on time from there (`rest.py real` sits the waits out).
- `tests/sfx_check.py` measures every sound. `tests/look.py` takes pictures of every screen.
