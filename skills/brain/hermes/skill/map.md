# The screen map: complete by rule, and the master owns it

Read by the master (SKILL.md) when the Brain is built, after every order lands on test, and at each release. The commands and the form of each file are in `pages.md`, 5.7.

`/brain/map` is where the person sees the whole product. These hold after every step.

- **Every screen the router has is a tile.** It shows a picture, or says in words why it has none and what would take one. A blank tile is a fault.
- **Every screen has its name in each language** the product speaks, in `brain/screens.json` (or the product's screens reader). You write them when the Brain is built, from the screen's own heading and menu words, and with every new screen. A screen without one reads as the words of its id, and the check counts it as not named.
- **You take the pictures. Nobody else will:**
  1. after the Brain is built;
  2. after every order lands on test, for the screens it touched;
  3. at each release, for every screen.

  Each role, 390 and 1280, each language. Every picture says when it was taken and at which commit.
- **Every sketch is on the map the moment its folder is there,** by itself: beside the screen it changes, or as a tile of its own for a brand-new screen. So its words must be right: in `sketch.json`, the order and each screen have a title per language, `{"en": "…", "ar": "…"}`, never an id. An accepted sketch is never edited for a missing title: name its screens in the order's own file, `order.json`, `"screens": {"<sketch screen id>": {"en": "…", "ar": "…"}}`.
- **You write the order's stage** into `brain/orders/<n>/order.json`, `{"stage": "…", "title": {"en": "…", "ar": "…"}}`, so the map is right with no token:

  | Stage | Written when | In which pull request |
  |---|---|---|
  | `ready` | the sketch is drawn and goes to the person | the sketch's |
  | `accepted` | the person accepts | a record's: only the order's own folder, merged at once (github.md, 3.5 D) |
  | `on-test` | the build is ready for its check | the build's (it becomes true by its merge) |
  | `released` | the live site serves it | a record's, for every order of the release (`release.md`, 6) |

- **«Done» is refused by a count:** `node brain-ui/brain.mjs done` prints «pictures: N of M» and «names: N of M», names each gap with its reason, and refuses under 80 % of the pictures that can be taken, or with a screen unnamed. Print its lines as they are, and never say the map is done when it refused.
- **What only the person can give is listed for them, once:** a test sign-in for a role that has none, a made-up record for a screen that needs one, a paid step. Write it as the screen's `waits` in `brain/screens.json`; its tile says it.
