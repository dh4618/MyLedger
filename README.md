# Hatchery

A daily task app with goals, repeating tasks, presets, and keep-until-complete carry-over —
and a hatchery where the day's work turns into stars, stars into eggs, and eggs into pets.
Ported off Claude Artifacts to a normal web app: React + Vite frontend, Supabase (Postgres) backend.

The migration off the artifact was a single change: `window.storage` was swapped for
`src/storage.js`, which exposes the same `get / set / delete / list` interface but talks to
Postgres. Since then it has grown colour themes, mascots, a daily progress bar, and a sign-in flow
built for the iPhone Home Screen — see the sections below.

---

## Setup

### 1. Install

Needs Node 20.19 or later (or 22.12 or later), which is what Vite 8 requires.

```bash
npm install
```

### 2. Create the Supabase project
1. Sign up at supabase.com and create a new project (free tier is plenty).
   Save the database password it asks you to set — you won't need it for this app, but
   it's a pain to recover later.
2. Open **SQL Editor → New query**, paste the contents of `supabase/schema.sql`, and run it.
   This creates the `kv` table and — importantly — the row-level security policy that stops
   anyone reading anyone else's rows.
3. Go to **Settings → API Keys → "API Keys" tab** and copy the **publishable key**
   (starts with `sb_publishable_`).
   Then **Settings → Data API** for the **Project URL**.

   > Projects created before Nov 2025 may show a legacy **anon** key (a long `eyJ...` string)
   > under the *Legacy API Keys* tab instead. Either works — the app accepts both.

### 3. Configure
```bash
cp .env.example .env
```
Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.

The publishable key is designed to be visible in a browser bundle — but *only* because row-level
security is switched on, which is what step 2.2 does. Skipping that step would leave the
database open to anyone. Never put a **secret** key (`sb_secret_…` or `service_role`) in
frontend code; those bypass RLS entirely.

### 4. Run
```bash
npm run dev
```

### Tests

```bash
npm test                       # the rules: the hatchery, the room, the sprites, schedules
npm run test:browser           # the app itself, in a real browser, on the dev server
npm run test:browser:build     # the same, against a production build
npm run test:browser -- room   # only the browser suites whose name contains "room"
```

`npm test` is plain Node with no dependencies, and runs in a couple of seconds. It covers
`src/game.js`, `src/items.js`, `src/pixels.js`, `src/schedule.js`, `src/seeds.js`,
`src/goals.js` and `src/dayView.js` — the parts with no React in them, which is where
most of the rules live.

`npm run test:browser` drives the real app in Chromium: the day page and the task form,
goals and a goal's page, the hatchery, the room, the store, the star flight, every theme,
both languages, and whether what you have survives a backup, a sign-out, the app being
closed mid-write, a write the server refuses and a load that fails. It needs a browser for
Playwright, once per machine:

```bash
npx playwright install chromium
```

It needs nothing else. Each suite starts its own dev server and answers the app's
Supabase traffic from an in-memory table, with mock credentials passed through the
environment — which Vite ranks above any `.env` on disk, so a test run can never reach a
real project even on a machine that has one configured.

`npm run test:browser:build` runs the same suites against a production build instead,
made with those mock credentials into a temporary directory. The dev server neither
bundles nor minifies, so it says nothing about what a deploy actually serves — and a
change to the bundler or the minifier touches *only* that. **Run this one after any
change to Vite, its plugins or `vite.config.js`.**

### 5. Set a password (first run only)

Sign-in is **email + password**. Nothing else is required — no SMTP provider, no email
template changes, no rate limits to work around.

A brand-new account has no password yet, so the very first sign-in bootstraps one:

1. On the login screen, tap **No password yet, or forgotten it?** and send yourself a link.
2. Tap the link (in any browser — this first step is fine in Safari).
3. Once you're in: **Manage → Account → Set a password**.

After that, every device signs in with the password and stays signed in. The session
refreshes itself in the background, so you shouldn't be asked again unless you use
**Manage → Sign out**.

**Why a password rather than a magic link.** On iOS a Home Screen web app gets its *own*
storage container, separate from Safari's. Tapping a link in Mail opens Safari, so Safari
gets signed in and the Home Screen app stays signed out — which is why a link-only flow
feels broken on a phone. A password is typed into the app itself, so the session lands
where you need it. The email/password fields carry the right `autocomplete` attributes, so
the iOS keychain offers to save them and a return visit is one tap.

The emailed link stays available as the recovery path if you forget the password.

<details>
<summary>Optional: 6-digit codes in the email as well</summary>

The link-fallback screen also accepts a 6-digit code, but Supabase's stock email template
only renders the link, so there's nothing to type unless you customise it — and editing
templates now requires custom SMTP. If you have SMTP configured anyway, add `{{ .Token }}`
to **Authentication → Email Templates → Magic Link**:

```html
<h2>Sign in to Ledger</h2>
<p>Your code:</p>
<p style="font-size:28px;letter-spacing:6px;font-family:monospace"><strong>{{ .Token }}</strong></p>
<p>Or <a href="{{ .ConfirmationURL }}">tap this link</a> on a computer.</p>
```

This is entirely optional — password sign-in doesn't need it.

</details>

---

## Deploy

```bash
npm run build
```

Then either:
- **Vercel** — push to GitHub, import the repo at vercel.com, add the two `VITE_…` env vars
  in the project settings. Every `git push` redeploys automatically.
- **Netlify** — same flow; build command `npm run build`, publish directory `dist`.

The build needs Node 20.19+ or 22.12+ on the host too. Vercel's current default meets that;
an older project pinned to Node 18 in its settings would not, and would fail to build.

**Which browsers it runs in:** Safari and iOS 16.2 or later, Chrome and Edge 111 or later,
Firefox 113 or later — every iPhone from the 8 onward. That floor is set by the app, not by
the build tool: the stylesheet mixes its soft colours with `color-mix()` over CSS
variables, which nothing can translate for an older browser, and `vite.config.js` targets
exactly those versions so the rest of the build never asks for more. Change it there, on
purpose, if that ever needs to move.

Add your deployed URL to **Supabase → Authentication → URL Configuration → Redirect URLs**,
otherwise the emailed link will bounce back to localhost. (Password sign-in doesn't depend on
this, but the link recovery path does.)

---

## Add to iPhone Home Screen

Open the deployed URL in **Safari** → Share → **Add to Home Screen**.
It picks up the diary icon from `public/apple-touch-icon.png` and opens full-screen
(no address bar) thanks to the manifest and meta tags in `index.html`.

Sign in **inside the Home Screen app** with your email and password — don't use the email
link here, which would open Safari and sign in the wrong browser. Set the password first on
a computer (**Manage → Account**) if you haven't yet. Once that's done the app keeps you
signed in, and `public/sw.js` lets it open with no connection at all.

### If it opens zoomed in

**Delete the Home Screen shortcut and add it again.** iOS stores the pinch-zoom scale per
installed web app and keeps it across launches, so a stale zoom survives any amount of
redeploying. Re-adding the shortcut is what clears it.

What caused the zoom in the first place: iOS silently zooms the page whenever a field with
a font-size under 16px takes focus, and never zooms back out. One tap on a text box was
enough to leave the app permanently scaled. Every focusable field is now 16px or larger,
with an iOS-only `@supports` block at the end of `src/theme.css` setting that as the
default for anything unstyled. **If you add a field, keep it at 16px minimum** — this is
the single easiest way to reintroduce the bug.

Related iOS handling, all in `src/theme.css`:

- `100dvh` / `85dvh` rather than `vh`, which iOS reports incorrectly.
- `env(safe-area-inset-*)` on the header, the `+` button, and every bottom sheet, so
  nothing hides behind the Dynamic Island or the home indicator. These resolve to `0`
  everywhere else, so they're invisible on desktop.
- `text-size-adjust: 100%` stops iOS inflating text on its own.
- `touch-action: manipulation` on buttons and rows removes double-tap-to-zoom.

The status bar is coloured per theme via `theme-color`, with
`apple-mobile-web-app-status-bar-style` set to `default` on the light themes (dark text)
and `black` on Dracula (light text). Note that iOS reads that second one when it *creates*
the web view, so a theme change reaches the status bar on the next launch, not immediately.

---

## Language

**Manage → Language** opens a page listing every language, each written in its own
script, with the current one ticked; choosing one switches to it and goes back. A row of
buttons held two languages; a list holds however many there come to be, so adding one to
`LANGUAGES` puts it on the page with no screen to change. The choice is saved to your
account, so a new device picks it up after signing in. On a device that has never chosen,
the initial language comes from the browser's own preference — any `zh*` locale starts in
Chinese.

There's no i18n library. For two languages and ~160 strings, a plain dictionary in
`src/i18n/strings.js` is smaller than the machinery, and every avoided dependency is
bytes the service worker doesn't have to cache offline. `t()` lives in
`src/i18n/LanguageProvider.jsx` and does `{name}` substitution; a missing key falls back
to English and then to the key itself, so a gap shows readable English rather than a blank.

**To add a language:**

1. Add a dictionary and a `LANGUAGES` entry in `src/i18n/strings.js`. `locale` is passed
   straight to `Intl.DateTimeFormat`, which handles all date formatting — there are no
   month or weekday name lists to translate. Only `days.letters` and `days.abbr` are
   hand-written, because the week strip needs single characters.
2. Add the id to the `LANGS` map in the inline script in `index.html`, so the saved
   language applies to `<html lang>` before React boots.
3. If the script isn't Latin or CJK, add a suitable family to `--font-ui` and
   `--font-display` in `src/theme.css`.

Two things worth knowing if you touch this:

- **Keep keys in parity.** Every key must exist in both dictionaries. Nothing enforces
  this at build time; the check is in the verification script.
- **`t` is the translate function, so don't shadow it.** Two `.map()` callbacks in
  `DayPage.jsx` and `SettingsSheet.jsx` deliberately use `task` and `th` as their
  parameter names for this reason.

Chinese glyphs come from the system (Yuanti SC and PingFang SC on iOS, Microsoft YaHei on
Windows) rather than a downloaded webfont, so the Chinese UI costs no extra bytes and still
works with no connection. Two ordering rules in `--font-display` and `--font-ui` are
load-bearing:

- **Latin families come first.** Fallback is per-glyph and CJK fonts carry their own rather
  poor Latin glyphs, so a CJK family placed ahead of Inter or Georgia would capture Latin
  text whenever the webfont failed to load.
- **The display stack is rounded sans for Chinese, not serif.** Songti SC and its Windows
  counterpart SimSun are high-contrast 宋体 faces that look spiky at heading sizes. 圆体
  Yuanti SC is rounded and suits the mascots. The trailing `serif` generic is for Latin
  only — with four named CJK families ahead of it, Chinese never reaches it.

Two Chinese-only corrections live under `html[lang='zh-CN']`: the tagline drops its italic
(no true italic CJK face exists, so browsers synthesise a smeared slant) and the wordmark
drops its negative tracking (full-width characters are already tightly fitted).

---

## Getting around

A **bottom tab bar**: Day, Pet, Store, Progress. **Settings stays as a gear in the header**
— it's the one you open least, and four wide tabs beat five narrow ones on a phone.

**They are real tabs.** Each one is a page: the header's brand, star count and gear stay
put, the bar stays put, and the middle of the screen is replaced. The goal filters, the
date, the week strip and the FAB belong to the day and only to it.

They used to be sheets pulled up over the day page, which meant the day was always
underneath, "Day" meant *close whatever is open*, and which tab read as current had to be
derived from which sheet was up. One `tab` state says it now.

**Tapping the star count opens the daily quest**, which is where stars come from (see
[The daily quest](#the-daily-quest)); the ring round its star is today's progress. The
count lives in the header rather than on a page so it is there on every tab — and so a
flying star always has somewhere to land.

**The heading sticks.** The app's name, the star count and the gear stay at the top of
every tab however far you scroll. That is why `.dt-topbar` is a sibling of `.dt-header`
rather than a child of it: an element sticks only within its own parent's box, and the
header is as tall as the week strip and no taller — inside it the brand would come
unstuck after about two centimetres. Its parent is the whole page instead. It is opaque,
or the page would show through it, and sits at `z-index: 40` — under the sheets and the
tab bar, over everything that scrolls. The day's own heading is *not* sticky: the goal
filters, the date and the week strip scroll away with the day they belong to.

Three things have to agree about the bar's height: the page's bottom padding, the FAB's
offset, and the bar itself. That's `--tabbar-h` in `src/theme.css`, so they can't drift
apart.

The bar sits at `z-index: 55` — above anything that still is a sheet, and **below the
modals and the calendar (60)**, which are meant to block everything until you answer them.

---

## Themes

**Manage → Preferences** picks **Light** or **Dark**, the phone apps' two themes exactly:
Light from Swiss's whites and greys, Dark from Dracula's, sharing the app's rose accent
(brighter in the dark), the goal colours' order and serif headings. Saved to your account so
a new device picks it up after signing in. A theme saved when there were four carries over
(`normalizeThemeId`, and the boot script in `index.html`): Dracula as Dark, the rest as Light,
written back to the account the first time it is read.

**Switch with the time of day** (also Preferences) lets the clock choose: Light from 7:00 to
19:00 and Dark otherwise, checked each minute (`useHour` in `ThemeProvider.jsx`) and by the
boot script before the first paint. The theme picked by hand is kept for when it is switched
off.

**Pets can sleep** (Preferences, off to begin with) lets the pets in the room sleep through
their sleeping hours: a daytime pet from 21:00 to 7:00, a nocturnal one — the art says which,
`"nocturnal": true`; Moonmoth — from 9:00 to 17:00 (`isAsleep` in `game.js`). Asleep, a pet
shows its blink frame, stops walking but breathes (one pixel every 2.5s), wears the zzz above
its head — four 16x16 frames at half a second each, from the same anchor as the heart — and a
tap does nothing. Eggs never sleep. All three switches follow the account like the theme.

Appearance used to hold a second setting for the mascot. The hatchery replaced *choosing* a
character with *earning* one, so that picker is gone and the six SVG characters along with
it — see **Hatchery** below.

### Tokens

Every colour in the app resolves through one of these, set per palette on
`[data-theme="<id>"]`. No component carries a literal colour.

| Token | Use |
|---|---|
| `--bg` | Page background |
| `--surface` | Cards, sheets, inputs, chips |
| `--ink` | Main text; also the selected-day pill background |
| `--muted` | Secondary text, labels, empty checkbox borders |
| `--line` | Dividers, borders, progress track |
| `--accent` | Primary buttons, FAB, selected chip, progress fill, ticks |
| `--on-accent` | Text and icons on top of `--accent` |
| `--danger` | Overdue label and text |
| `--goal-1` … `--goal-5` | Goal colours, by position |

`--accent-soft`, `--danger-soft`, `--on-goal` and friends are derived once with
`color-mix()` from whichever palette is in force, so a palette never states them.

**Goal colours are no longer stored on the goal.** They come from the palette by the goal's
*position* in the list, so they change with the theme instead of being frozen hex from
whenever the goal was created; a sixth goal wraps back to the first slot. Tapping a goal's
badge still cycles it, which writes a `colorSlot` override. The old `color` field on existing
goals is simply ignored.

Adding a palette takes three edits:
1. A `[data-theme="<id>"]` block of tokens in `src/theme.css`.
2. An entry in `COLOR_THEMES` in `src/themes.js` (name key, `themeColor`, `statusBar`).
3. The id and its background in the small map in the inline `<script>` in `index.html` —
   that script applies the saved theme before React boots, which is what stops the app
   flashing the wrong colours on launch.

The picker's preview cards carry `data-theme` on themselves, so each paints straight from
`theme.css` rather than repeating the hex in JavaScript.

---

## Hatchery

The **Pet** tab. Completing a task earns a **star**; stars buy a **mystery egg** and the
food that grows it; opening the egg settles which creature is inside — Dumpling, Cloudlet,
Pebble, Sprig, Puddi or Inky. Ember and Moonmoth come from hidden achievements instead, and
Fox, Frog and Tabby Cat are archived (below).

### Feeding

**Nothing grows by itself.** Completing a task earns a star and does nothing else; growth
costs a star, spent on the **Feed** button, and one meal is one step of progress. On an
egg that button says **Hatch** — same star, same step, a different word for the one stage
where feeding is the wrong verb.

Growth used to accrue from the task count while something sat in the slot, which made the
whole hatchery something that happened to you rather than something you did, and gave a
completed task two separate rewards for no extra choice. Now the day's work becomes stars
and the stars go on either a new egg or a bigger creature.

That also took a whole class of state out of the model. `liveProgress(entry, game, total)`
is gone, and with it `activeFrom` and the running `settle()` pass that re-derived
transitions from the task count on every render: progress is on the entry, feeding writes
it, and hatching and outgrowing the slot are settled on the spot. Seven functions that took
a `total` they no longer read — `collection`, `album`, `hasPicture`, `pinIcon`, `iconFor`,
`residents`, `knownSpecies` — lost the parameter, because a `total` they quietly ignored
says the opposite of what is true.

A save written under the old rules is **folded forward once** by `migrate()`: whatever auto
growth had accrued is banked onto the pet, so nobody loses a creature's worth of progress to
the change, and stars are untouched since none were ever spent on growing. `activeFrom` is
the marker — it is in every old save and no new one, which is why `normalizeGame` carefully
does *not* default it. Like `settle`, it returns its argument unchanged when there is nothing
to do: minting a fresh object every call is what turned the caller's "persist if it changed"
into an infinite render loop once before.

### Ta-da

A stage change — hatching, kid to young adult, young adult to adult — raises a **Ta-da!**
over the whole panel for a couple of seconds: the new sprite popping in held frames, eight
squares flung out along their own angles, then the name and the new stage. A tap dismisses
it early. For a hatch it is also where the name is revealed, which is the first time either
the animal or its name has been shown.

It watches **every** owned entry's stage, not just the one in the slot. Reaching adult
releases the slot in the same update that changes the stage, so anything hanging off the
active entry would miss the last and best of the four transitions.

### Not telling you what it is

A pet's name is its name in every language: the Chinese strings leave `species.*` out, so
the English name shows whatever the language.

**Opening an egg does not tell you what it is.** The species is rolled and written down, but
the name shows as `???` until one of that species is **fully grown**: the name is the payoff
for raising it, not for buying or hatching. One grown fox names foxes for good, so a second fox
egg has nothing left to hide. That rule is `knownSpecies()` in `src/game.js`, derived like
everything else here — "has one of these ever grown up" is just "is any of them an adult" — and
the panel routes every name through one function, so the room, the collection, the album and
the slot can't disagree about what you know.

### Rarity

Every pet is **Common**, **Rare** or **Legendary** (普通 / 稀有 / 传说), shown as one, two or
three sparkles beside it in the collection, the album, the feeding card and on the hatch
card, which also says the word. The tier is set beside the drawings, in the Hatchery-iOS
repository's `art/creatures/animations.json` — `{ "id": "dumpling", "tier": "common" }` — and
comes through `make-sprites.py --web` as `SPECIES_TIERS` in `src/creatureArt.js`. A pet with
no tier is Common. Cloudlet is Rare; every other pet is Common for now.

Rarer pets are **earned rather than lucky**:

- **No repeats.** An egg only ever holds a pet you don't have yet, counting opened eggs, so
  every egg is a new find.
- **Unlocks.** Common pets are always in the draw. Rare ones join once you have raised
  `RARE_AFTER_ADULTS` (**two**) pets to adult, and Legendary ones once a Rare (or rarer) pet
  is an adult. Adults stay adults, so nothing locks again, and pets you had before rarity
  arrived count.
- **Weighted per pet.** Within what is unlocked, each pet is weighted on its own by
  `TIER_WEIGHT` — Common 6, Rare 3, Legendary 1 — so commons usually come first, and adding
  pets to a tier never makes each one of them more likely. A per-tier percentage would: with
  "20% legendary" split between two legendaries, each would beat each of eight commons.
- **Slower to grow.** `TIER_STEPS` gives each tier its meals per stage.

So **the store only sells an egg while there is a new pet for it** (`eggsWaiting() > 0`),
and otherwise says why and what to do next (`eggBlock()`): the eggs you hold already have
every pet you can find, *raise N more pets to adult* for Rare, *raise a Rare pet to adult*
for Legendary, or *you've found every pet*. That comes before the shelf and the price,
since neither room nor stars would help.

Eggs bought before rarity — when there may be more unopened eggs than new pets — still
open: into a pet you don't have, or with nothing new left at all, any pet. Repeats you
already own stay.

The rules are `tierOf`, `unlocks`, `eggPool`, `eggsWaiting`, `eggBlock` and `openEgg` in
`src/game.js`; the phone apps match them through the parity fixtures.

### Hidden achievements

Some pets never come out of a store egg. Each comes from a **hidden achievement** instead, and
arrives as an egg of its own the first time that achievement is met. Nothing lists them.

| id | earned when (`game.js`) |
|---|---|
| `streak-5`, `streak-10` | the best streak ever reaches `STREAK_EGGS` (5, then 10 days) |
| `project` | a project goal is achieved with more than `PROJECT_TASKS` (5) of its tasks ticked |
| `daily-30` | a repeating task due every day is done `DAILY_RUN` (30) days running |

- **Which pet** an achievement brings is the art's to say: `"from": "streak-5"` beside the
  pet's tier in the Hatchery-iOS repository's `art/creatures/animations.json`, carried into
  `SPECIES_FROM`. One pet per achievement; with none drawn for it, an achievement brings
  nothing. Such a pet is left out of the store's eggs (`storePets`).
- **History counts** (`achievementFacts`): a best streak from months ago, a project finished
  before this existed, a long run of an every-day task all earn their egg.
- **Once each**: the achievements paid are written down (`gifts`), and the numbers can change
  without renaming them.
- **Arriving**: a popup — *A visitor!* — that stays until **Take it in**, after any quest
  reward. With the shelf full it waits on the doorstep, and the Pet page says so, until a hatch
  makes room (`acceptGift` refuses until then).
- **The collection** ends with every pet not yet met, as a grey silhouette (`undiscovered`).
  Tapping one shows ??? and a hint: the achievement's (`hint.<id>` in the strings, e.g. *This
  pet likes flames!*), or *Might be in a mystery egg*.

Today Ember comes from `streak-5` (*This pet likes flames!*) and Moonmoth from `daily-30`.

### Archived pets

A pet can be **archived**: `"archived": true` beside its tier in `animations.json`, carried
into `SPECIES_ARCHIVED`. An archived pet is never found again — no store egg holds it
(`storePets`) and it is not among the greyed-out pets (`undiscovered`) — but one you already
have stays yours: drawn, named, growing and in the album as ever, which is why its drawings
stay in `art/`. An archived pet cannot also come from an achievement. Fox, Frog and Tabby Cat
are archived.

The list of pets, and its order in the collection and the album, is the order of
`animations.json`. A pet drawn floating — Cloudlet — carries `"floats": true`, which lets its
drawings leave the canvas's bottom row empty.

### The room

At the top of the tab is a **room**: a papered wall, a brick dado, a nest on the left and
a carpet on the right. The art is supplied as pixel art on a **128×72 base canvas**, drawn
at a whole-number scale with `image-rendering: pixelated` — nothing is ever drawn at a
fraction of a pixel.

**The scale is a media query.** `--s` is 3 wherever the whole 128px scene fits (384px of
screen and up, which is every iPhone from the 14 onward) and 2 below it. The room is
full-bleed, breaking out of the page's gutters to the container's edges: at ×3 the scene
is 384px wide and the gutters would leave only 362. Edge to edge it is also the right
shape — 134 base pixels at 402, against the 128 it was drawn at — and the wallpaper tile
repeats to cover the difference. At 480, the container's maximum, it is 160.

**What is in the room is a catalogue, not a layout.** `src/items.js` lists every item in
the game — an id, a slot, a price, where it stands, what it is drawn from, and at what
depth. `src/room.js` holds the pictures and turns a save into a scene. The panel maps over
that scene. So a second nest, a bought wallpaper or a lamp in the corner is **an entry in
`items.js`, a picture in the shared art (below), and a name in `strings.js`** — no change to the React
and none to the CSS. If a change to the room needs either of those, something that belongs
in the catalogue has leaked out of it.

A **slot** holds exactly one thing — `wallpaper`, `nest`, `carpet` — and every slot has a
free default, so an untouched save furnishes a whole room and there is nothing to backfill
for anyone already playing. An **accessory** is not a slot: you own any number, and each
has one fixed spot. Buying one puts it in the room; there is nothing to arrange.

Ownership lives in two fields on the save: `owned`, the ids you have bought, and `room`,
which item fills each slot. Both are *resolved* rather than read back — a slot naming
something you do not own, something from another slot, or art that has left the app falls
back to the default, so the room is always drawable whatever a save says.

**Depth is one table**, `LAYER` in `items.js`: floor, furniture back, what is nested in it,
furniture front, pets. The nest's near rim is a piece of its own for one reason — it goes
*over* the egg, which is what makes the egg sit inside the nest rather than on top of it.
Those numbers used to be loose in the panel's JSX and in `theme.css`, which is exactly how
an accessory ends up painted over a pet.

Furniture is placed by **proportion** rather than by its drawn x, so the scene spreads with
the screen instead of sitting in a 128px island. The art is drawn to suit: a nest and the
egg in it share a centre, and so do a carpet, its shadow and the pet standing on it. Where
a pet stands comes off the furniture's own `seat`, so taller nest art moves the egg up with
it rather than leaving a number behind in another file.

**The room has two places in it**, and which one you are in is what you are, not which one
you happen to be selected.

**Every egg is in the nest.** That is what a nest is for, and the shelf holds three, so the
nest's own art says where a clutch of one, two or three sits — `clutch` in `items.js`,
offsets in base pixels from its centre and its seat line, listed back to front, which is
also the order they are drawn in. They overlap, and they have to: the opening in the near
rim is 22 base pixels across and an egg is 12, so two just fit and three cannot. Spots go
by **id**, not by progress: the collection sorts by how grown things are, and a clutch that
reshuffled itself every time you fed one of them would be a strange thing to watch.

**Everything hatched is in the play area**, which is the floor from just past the nest to
the far wall. The one on show stands on the carpet and stays put, since a pet that
wandered off would leave its shadow behind. The rest stand **as far apart as the floor
allows**: with the one on show fixed in place, every way of splitting the others between
its two sides is tried, and the one whose closest pair is furthest apart wins
(`spreadOut` in `items.js`). So one other pet goes to the far end of the floor from the one
on show, not beside it. Evenly, not by hash: a seeded x once put a cat eight pixels behind
a fox, which at this size is a cat you cannot see at all.

They stand at **two depths**, `ROOM.lanes.back` and `.front`, alternating outward from the
one on show and starting at the back (`lanesFor`). Neighbours are then never at the same
depth, so where a crowded room does make them overlap, one is clearly behind the other
rather than the two merging into one shape. Whoever stands lower is drawn in front.

The floor maths takes the room's **real width**, measured: it is as wide as the screen —
134 base pixels on a 402pt phone, 187 on a 375pt one at x2 — and worked out against the
narrowest it can be (128), the nest took up more floor than it does and everyone was
squeezed into the far corner. The edges allow for the walk as well as the sprite, so a pet
at the wall is never walked into it and cut off; the walk itself is a gentle sway
(`WALK_SWAY`), short enough not to carry a pet into its neighbour.

**A tap lands on the creature, not on its canvas.** Every sprite is drawn on a 24×24 box
with a margin, and in the nest those boxes overlap almost completely — three eggs sit
within 14 base pixels of each other, so the one in front would swallow every tap meant for
the two behind it. So the button itself lets taps through, and an invisible patch over the
pixels the creature draws takes them, inside the element that walks so that it walks too.
This was a `clip-path` on the button, which worked until a pet walked: the clip stayed
where the pet had been and sliced a side off it as it moved. Nothing in the room is
clipped now, and a test holds every sprite inside the room through every part of its walk.

> One thing worth knowing: there is no spot on this floor a decoration is always visible
> in. The gap between the nest and the rug looks like one and is in fact where the pets
> stand, because it is where the play area begins. The cushion sits at the back of the play
> area, where a pet is least often standing and in front of which they are welcome to
> walk. The wall is the spot nothing can cover, and the catalogue would take one today: a
> piece with a y above `floorTopY`.

Who is in front follows who is standing lower, as before — except in the nest, where the
clutch is ordered back to front so the egg nestled in front overlaps the two behind it.

**The art is images, not `<Pixel>` sprites**, which is the one place in the app that is
true. Three reasons: the wallpaper is a dotted-and-bricked texture that run-collapsing
barely dents, so a room would be a couple of thousand SVG rects per theme; the art is
pre-themed, so there is nothing for CSS tokens to do; and every file is under a kilobyte,
so Vite inlines each as a data URI and the app still makes **no image requests** and still
works offline from the first paint.

A colour theme swaps the wallpaper tile and nothing else. That is a property of the
*default* wall, which carries one tile per theme because a plain wall should take the
palette you picked — a bought wallpaper is a look of its own and brings a single image.
Which is the decision to make when that art is drawn: four palettes, or ignore them.

### Idling, and petting

Each stage has **three drawn frames**: open, blink, and a happy face with `^^` eyes and a
blush. An egg has no eyes, so its three are a still and a one-pixel wobble each way.

Idle is a blink every four seconds or so and a one-pixel bob every 1.6s, both seeded per
pet in tenths of a second so a roomful is not in time. Everything is `step-end`: a sprite
that glides between positions is the one thing that would give away that this is a web
page.

**Tapping a pet pets it.** Each one is a real `<button>` labelled *Pet the fox*. For 1.3s
it wears the happy face, hops twice, and a heart rises four pixels above its head and
vanishes. An egg has no face to change, so it shakes instead and still gets a heart.
Tapping again restarts the reaction; the heart is keyed on the tap count, which is what
remounts it so the rise starts over.

**All of that is `src/Pet.jsx`, and that is the point.** It was split in two: the component
drew the frames, and whatever showed it had to know to draw a heart as well, where that
heart went for each species and stage, and what to key it on. Which meant petting worked in
exactly one place, and a new creature needed four more hand-measured numbers in a table
before its heart sat on its head.

**Where the head is comes off the drawing.** `headAnchor()` in `pixels.js` is two lines —
the topmost row the creature draws on, and the middle of what it draws — and it reproduces
all sixteen entries of the table it replaced, exactly. So a fifth species gets its heart
placed for nothing. It rounds, and the rounding is load-bearing: a creature an even number
of pixels wide has its centre *between* two of them, and a heart on that half pixel is
drawn across a pixel boundary, which at ×3 is a 1.5px edge the browser smears.

**A pet's motion is in shares of its own box**, not in base pixels. A sprite is 24 pixels
square, so one of them is 4.1667% of it however big it is drawn — which is what lets one
component be the pet in the room, scaled by a whole number a media query picks, and the pet
in the feeding card at 104px, without either telling it which. In the room the shares still
land on whole screen pixels, because the box is 24 times a whole number and these are
twenty-fourths of it. They were `calc(1px * var(--s))`, which meant a pet only moved inside
something that had set `--s`: the one in the feeding card never bobbed.

Three elements carry one transform each — the outer centres the sprite on its spot, the
next wanders, the third bobs or hops — because an element has only the one and the later
animation would simply replace the earlier. The heart hangs off a fourth, outside the
hopping one, so it rises straight rather than hopping along. The hop and the shake beat the
bob on specificity, which is how one element plays one of three animations without any of
them knowing about the others.

**Reduced motion**: nothing bobs, blinks, wanders, hops or rises. Petting still shows the
happy face, which is an opacity rather than an animation, and the heart still appears — it
has to lose its animation outright, since a filled-forwards rise with no duration would
land on its last frame and be invisible.

### Pacing and price

Pacing is `STAGE_STEPS` in `src/game.js`: **5 meals** to hatch, **10 more** to young adult,
**15 more** to adult — thirty for a full-grown creature, each stage asking more than the
last. `STAGE_AT` is derived from it, so the thresholds have one source of truth.

`EGG_PRICE` is what an egg costs: **10 stars**, enough that the first one is something you
work towards, which is what makes buying it worth anything. `FEED_COST` is what a meal
costs: **1 star**, so a creature raised from egg to adult is forty tasks all told.

`MAX_EGGS` is how many eggs you can hold at once: **three**. Opened and unopened both
count — it is three spaces on a shelf, not a rule about what you have looked at — and
hatching is what frees one, since an egg that grows into a creature leaves the eggs and
joins the creatures. So the cap paces how many you have on the go, not how many you may
ever buy. The store says how many spaces are left on the row rather than only refusing at
the button, because a limit you meet as a button that has stopped working reads as a fault.

It is also what the nest has to hold: every egg is in the nest, so the nest's `clutch`
lists an arrangement for one, two and three. Those two numbers live in different files and
have no other way to agree, so the node suite holds them to each other.

> **The pacing and the price are currently turned down for testing**: `STAGE_STEPS` is
> `[1, 1, 1]` and `EGG_PRICE` is `1`, so the whole loop runs in a handful of taps. Put
> them back to `[5, 10, 15]` and `10` before this is used for real. `TIER_STEPS` is
> `[1, 1, 1]` for every tier in the same way; for real it is Common `[5, 10, 15]`, Rare
> `[8, 15, 22]` and Legendary `[10, 20, 30]`. The cushion's price in
> `items.js` is a testing value in the same way — what furniture should cost is a decision
> for when there is a catalogue of it rather than one worked example.

### The store

Two kinds of row. The **mystery egg**, which you buy as many of as the shelf holds — while
there is a new pet for it (see [Rarity](#rarity)) — and
one row for **every priced item in the catalogue** — rendered from `FOR_SALE` in
`items.js`, so a new wallpaper or a second nest appears here, named and priced, without
`StorePanel.jsx` being touched.

Furniture is bought once and owned for good: an owned row is a label, not a dead button,
because there is nothing to sell back and no second copy to own. Buying a **slot** item
also puts it in its slot — you bought a wallpaper to look at, and one that needed applying
afterwards would need a picker, which is worth building when there is a second wallpaper to
choose between and not before. `equip()` is in `game.js` ready for it. An **accessory**
needs no equipping: it has one fixed spot and appears in the room straight away.

Each row says what it sells in the markup (`data-buy`), since "the second button on the
page" is a brittle way for anything — a test, a screen reader's rotor, a person in a
debugger — to say *the egg*.

### The collection

A grid of **squares**: every picture is drawn on the whole 24×24 canvas (`fit="canvas"`,
the same as the room), so the boxes are identical, every creature stands on the bottom
edge of its own, and the stages sit at their true relative sizes — an egg is small and an
adult is not. Under each one is its stage, and nothing else.

The section above it is headed **Feeding** — in Chinese 喂养 — rather than "Raising",
and the line under **Collection** says *Tap one to feed it*. The heading, the hint and the
button now all use the same verb for the same thing, which is what you are doing with the
pet on show.

**No names.** The picture says which animal it is, and a word under every one of a dozen
cards was the noisiest thing on the page. The name is still on the sprite's `aria-label`,
so a screen reader gets it — and the `???` rule still applies there, so an unhatched egg
is unnamed to a screen reader too.

### The album, and the icon

Every stage a creature reaches is kept as a **picture** you own, listed in the album at the
bottom of the hatchery. It needs no stored state: progress only ever goes up, so the stages
a creature has passed through are implied by where it is now. A young adult fox has been an
egg and a kid; an opened egg that hasn't hatched is just an egg; an unopened one contributes
nothing, because you don't know what it is. Two creatures of the same species share one row.

Only pictures you have actually collected appear — no locked silhouettes. A row whose species
hasn't hatched yet is headed `???` and holds the one egg picture, which is the album's half of
the same rule the rest of the panel follows.

Tapping a picture **pins** it as the app's face, in the header, the loading screen and the
empty state. Tapping the pinned one again clears it.

**The loading screen shows it too.** The pin lives in the `game` blob, which is exactly
what the loading screen is waiting for — so the screen that waits for your pet could never
show it. A copy goes to `localStorage` under `ledger-boot-icon`, read before the first paint
and rewritten whenever the pin changes, which is the same trick the theme and the language
already use to avoid a flash of the wrong one. It is a cache, not state: `iconFor` still
validates the real pin against the album, and an unknown species falls back to the mystery
egg by itself.

**The face is the pinned picture, or the generic egg.** Nothing else sets it. It used to
fall back to whatever you were raising, which meant the icon changed under you every time a
creature grew; now it stays where you put it. A new account sees an egg, as does the
signed-out auth screen, which has no account to read a creature from.

The pin is **checked against the album** rather than trusted. A pin naming a picture you
don't own gives the generic egg instead of a creature you never raised. Nothing in the app
can produce that, but a hand-edited blob can.

### Earning a star

The **star total sits in the header**, so it's there on every tab and a flying star always
has somewhere to land. Collecting a quest reward **throws** its stars from the Collect
button, one after another, each carrying a **+1**, and the counter squeezes as each arrives.

**It is a throw, not a slide.** Three nested elements, one motion each: the outer carries the
star along the straight line between the two points, the middle adds the rise and fall that
bends that line into an arc, and the sprite does the pop and the blink. The lift is computed
from the distance in `useStarFlights` (`StarFlights.jsx`), so a tick near the counter is a
flick and one from the bottom of a long day is a proper lob. A single keyframe set would have to spell the parabola
out position by position in px, with the height baked in.

**The star and the +1 are drawn, not icons**, and the motion is **stepped** — the travel hops
once per ~14px, the arc holds sixteen heights off `4t(1−t)`, the sprite scales only by whole
multiples (3x, and 0.667 of that is 2x). Sixteen and not eight because the parabola is
steepest at its two ends: with eight, the last drop was nearly half the lift in one jump,
which read as the animation breaking right as the star arrived. The star no longer shrinks
as it lands either — at 0.58s that was two frames of wobble on top of the arrival, and the
counter's own squeeze says *absorbed* without the star having to mime it. Moving pixel art smoothly, in a lucide outline, is
what made the old straight line read as a browser effect laid over the game rather than part
of it. The counter it lands in is the same drawing.

Every one of those keyframe sets finishes at **92%** and holds. `steps(n, end)` shows the
value a segment *starts* at, so a two-keyframe animation would leave the star one step short
of the counter and then be removed at `animationend`, having never drawn the arrival.

**The flight delivers the increment**: the displayed number holds back however many stars
are still in the air (`balance − flights.length`), so it goes up as each one lands rather
than jumping before it gets there. It self-corrects — a flight leaves the list when its
animation ends — and it's clamped at zero so unticking mid-flight can't show a negative.

Stars in flight are `position: fixed` with `pointer-events: none`. Without that, one passing
over a row would eat the tap, and ticking three things quickly would miss.

**Unticking is quiet**: the count stays where it is — collected rewards are kept — and
nothing flies. Under `prefers-reduced-motion` no star is launched at all: the count still
updates, it just arrives without the journey.

**Stars are derived, never banked.** `balance = earned − baseline − spent + forgiven`, where
`earned` is the quest's collected rewards (below) plus what ticks from before the quest
earned, the baseline is that count captured once, the first time the hatchery runs, and
`spent` is eggs bought plus meals fed. That is how stars start at zero without a migration.

### The daily quest

**Stars come from the daily quest, not from each tick.** Ticking tasks reaches its milestones
— `QUEST` in `game.js`: **1 task pays 1 star, 3 tasks 2 more, 5 tasks 2 more**, so a day pays at
most five however many tasks are ticked. That is what stops a thousand made-up tasks buying
everything in a day, without a limit that reads as a limit.

- **A milestone pops up a reward**, a burst round its stars with **Collect**, and the popup
  stays until you collect it: no backdrop to tap away, no Escape. Rewards waiting on an
  earlier day — reached on another device, or the app closed mid-popup — pop up when the app
  opens, oldest first, so none is lost (`pendingRewards`).
- **A task counts on the day it was ticked**, not the day it is on: every tick saves today's
  key beside it, in `days[date].tickedOn[taskId]`, so catching up on last week counts toward
  today's quest. A day still to come pays nothing yet.
- **Collected rewards are kept.** What was collected is written down per day (`claims`), and
  the stars are worked out from that list. Unticking afterwards takes nothing back, and
  ticking again doesn't pay twice; two devices collecting the same reward pay it once.
- **The ring round the header's star** has a segment per task up to five, filled as today's
  tasks are ticked. Tapping the counter opens the quest: today's count, each milestone
  collected, ready or still to reach, and the bonus.

**The all-done bonus.** A chest sits at the end of today's progress bar. When every task on
today's page is ticked — the whole day, not the goal filter's view of it — it shakes with a
dot on it; tap it for **1 more star** (`BONUS_STARS`). It is today's or nothing: not collected
by midnight, it's gone. Once collected it stays, like the milestones, and the chest is open.
The game is told whether the day is all done (`allDone`) rather than working it out, since
which tasks a day has is the schedule's business.

**Saves from before the quest keep their stars.** Before it, every tick earned a star of its
own, at most `DAILY_STARS` (five) a day, with unticks after spending owed back from coming
days (`debts`). The first time a save runs with the quest, `questFrom` is set to that day
(`startQuest`): ticks from before it still count under those rules, and from that day on
ticks count toward the quest instead — today's ticks pop up as rewards and are paid again
by collecting them, so nothing is lost. Unticking an old task after its star was spent is let
off (`settleDebt` adds to `forgiven`), so the balance never goes below zero.

Growth, by contrast, **is** banked, and deliberately so. Untick a task after feeding and you
go a star down; the meal is not regurgitated. Growth is what you bought with the star, and
buying is the one thing in the app that is not a view of the log.

Counting uses `completed[id] === true`, not key presence. Unticking writes `false` rather
than deleting, so counting keys would pay you for work you undid — the same trap the streak
hit.

**Choosing one.** Tap a pet in the collection and it goes on show in the slot, which is
also where food goes. That is the whole interaction: there is no Raise button and no Put
down, because choosing another pet is what moves it.

Both of those buttons were protecting a queue that no longer exists. `selectPet()` used to
refuse while anything else was in the slot, and to refuse a grown creature outright; with
progress on the entry and nothing accruing to the slot, swapping costs nothing and a swap
away and back leaves a pet exactly where it was. A grown creature can be chosen like any
other — it simply has nothing left to eat, so no Feed button is drawn. Growing up no longer
frees the slot either: taking a pet off screen the moment it finished growing is the
opposite of showing you the one you picked.

Still refused: an egg you have not opened. There is nothing to show yet, and that card
offers Open instead — which is why an unopened egg is the one card that is a `div` rather
than a `button`, since a button inside a button is not a thing.

**Nothing here can tick a task.** The hatchery reads the log and never writes to it, so the
report and the streak stay true no matter what happens in the game. There is a test that
runs a month of game actions and asserts the `days` blob comes out byte-identical.

### The art

**The drawings are kept once, for all three apps**, in the Hatchery-iOS repository's
[`art/`](https://github.com/dh4618/Hatchery-iOS/tree/main/art): for each creature a folder
per stage with a PNG per animation (`fox/adult/fox_adult_blink.png`), and the room's pictures
and the heart. Its `scripts/make-sprites.py --web ../MyLedger` writes this app's copy, so
these are generated, never edited by hand:

- `src/creatureArt.js` — the creatures as data: a palette plus one string per row, in named
  animations (an egg's `idle` and `wobble`; everyone else's `idle`, `blink` and `pet`)
- `src/artPictures.js` and `src/assets/art/` — the pictures, by the snake_case names the
  catalogue uses (`nest_back`, `room_tile_wa_iro`)

`src/pixels.js` builds the sixteen sprites the app draws from `creatureArt.js` — three frames
each: `rows` (idle), `alt` (blink, or an egg's first wobble) and `happy` (pet, or the second
wobble). A few KB gzipped, no image requests, crisp at any size through `<Pixel>`. They keep
their own palettes rather than being recoloured per theme: they are drawn artwork, and each
carries its own outline, so they read on every palette.

**Three properties of the drawings are load-bearing**, and the script checks all three:

- **One canvas size for everything.** A stage's three frames then stack exactly, which is
  what lets the blink be one drawing over another instead of a swap; and the stages sit at
  their true relative sizes, a kid smaller than an adult because it is drawn smaller rather
  than because `<Pixel>` was handed a number.
- **Bottom-aligned.** Every creature stands on the canvas's last row, so one placement rule
  puts any shape's feet on the floor.
- **A real alpha channel.** The first set of these was recovered from a flat sheet, where
  transparency had to be guessed by flood-filling from outside each sprite — deciding it by
  colour got the frog's eyes, the cat's muzzle and Inky's page wrong, since those are white
  *paint* rather than holes, which is invisible on a light background and obvious on Dracula.
  With alpha there is nothing to guess.

`<Pixel>` resolves `frame` against the sprite and falls back to the first. It read
`frame === 'alt' && sprite.alt` while there were only two, which quietly drew the *open*
frame when asked for the happy one — a sprite that animated perfectly and showed nothing.
The art-as-data pass now asserts all three frames are different drawings, which is what
caught it.

Because the canvas is uniform, `<Pixel>` has to be told which of two things `size` means.
`fit="content"`, the default, crops to the drawn pixels so a picture **fills the slot it is
given** — what a header icon, a shop row or an album thumbnail want, and what every sprite
did implicitly back when they were stored pre-trimmed at sixteen different sizes. The room
passes `fit="canvas"` to keep the whole frame, for the two reasons above: relative sizes, and
frames that line up. Cropping an egg's wobble frame to its content would faithfully undo the
wobble.

The same file also answers **where a creature's head is** (`headAnchor`), which is what the
heart you get for petting one hangs off. It shares `contentBox` with the cropping above —
one measurement, one home.

Below the creatures, the same file holds the app's own **furniture**: the star and the `+1`.
Those are the other way round — UI, not artwork, so they have to sit inside
four palettes without looking pasted on, and their palettes are **CSS rather than hex**:
`currentColor`, `var(--accent)`, `color-mix(...)`. `<Pixel>` renders a palette entry
containing `(` as an inline style rather than a `fill` attribute; var() in a presentation
attribute is thinly supported and silently paints black where it isn't.

Two things learned drawing them, both visible in the comments:

- **At nine pixels, silhouette is everything and shading is noise.** The star had a pale
  highlight through its upper arm; mixed light enough to read as light, it was
  indistinguishable from the background and the star looked notched. It is solid now.
- **The reverse holds at twenty.** The nest was first a two-row basket weave, which at 4x was
  a grey plank. Drawn as a bowl — dark rim, pale opening, body falling away, a sparse weave
  inside a defined outline — it reads.

Sprites are scaled by **whole multiples**. A 9-wide sprite at 14px renders some pixels 1px
and some 2px, which on a shape that small is a lopsided star; that is why there is a separate
7-wide `PIXEL_STAR_SMALL` for the 14px slots rather than a bad scale of the 9-wide one.

---

## Moving your existing data across

1. In the artifact version: **Manage → Export**, then **Download file** (or copy the text).
2. In the new app: **Manage → Restore**, paste the JSON, confirm.

The storage keys and data shapes are identical, so it transfers as-is.

---

## Notes

- **Where things are.** Rules with no React in them live in plain modules, each with a
  node suite: `game.js` (the hatchery), `items.js` (the room's catalogue), `pixels.js`
  (the sprites), `schedule.js` (when a repeating task happens), `seeds.js` (the stable
  random numbers behind each pet's habits), `goals.js` (a goal's colour and kind),
  `dayView.js` (how the day page sorts and counts), `tasks.js` (what falls on a day and
  where a carried task lives), `report.js` and `streak.js`.
- **This web app is the prototype.** The real thing is the native iOS and Android apps,
  each in its own repository, whose rules were ported from the modules above and checked
  against them case by case: their test fixtures were generated by running these modules.
  Changing a rule here changes nothing there — the apps are the source of truth now.
- **What the app knows lives in hooks, one per subject.** `useGoals`, `useTasks` (the day
  log, repeats and presets, `getTasksForDate`, and everything you can do to a task) and
  `useHatchery` (the game blob, its rules and the app's face). They write through
  `useStore`, which owns the server: the retrying write, the "not saving" banner, the
  latch that refuses every write after a failed load, and the first load itself.
  `useTasks` takes the goals, because tasks belong to them — unticking a step of an
  achieved goal reopens it, and a project can be achieved only once nothing under it is
  outstanding — so the hooks are created goals, then tasks, then the hatchery, which
  earns its stars from the task count.
- **Each page and sheet asks the hooks itself.** `DayPage`, `HatcheryPanel`, `StorePanel`
  and `ReportPanel` are the tabs; `TaskForm`, `SettingsSheet` (with `GoalDetail` inside
  it), the backup sheets in `BackupModals`, `ConfirmDialog` and `CalendarPicker` are the
  sheets; `TaskRow` is a day's row and `StarFlights` the stars in the air. `Ledger.jsx` is
  what is left: the header, the tab bar, and which tab, day, filter and sheet are open.
  `GoalDetail` used to take some forty props, every one of them state that lived in
  Ledger; it now takes the two hooks and asks them.
- Data model is deliberately simple: one `kv` row per key per user. `all-days` holds the
  entire day history as a single JSON blob, which keeps request counts low. If it ever grows
  unwieldy (many years in), splitting it per-year would be the natural next step.
  The theme is another key, `theme`, holding a bare id string, and the hatchery another,
  `game` — neither needed a schema change.
- **Each key is declared once, by the hook it belongs to.** `useStoredValue` (written whole
  on every change) or `useDurableValue` (batched and mirrored, below) says where the key
  lives, its name in a backup, what an empty account starts with and what a backup must
  hold for it to be restored. The first load, Export, Restore and sign-out's last flush
  all walk those declarations (`useLoad`, `backupOf`, `restoreInto` and `flushPending`
  in `useStore.js`), so a new key is loaded, backed up and restored with nothing else to
  remember. It used to be four hand-written lists, and the hatchery was missed in two of
  them: a backup carried no pets, and sign-out dropped an unsent feed. The theme and
  language are the exception — they are preferences on their own path, and not in a
  backup.
- `src/storage.js` is the only file that reads or writes data, and so the only one that
  knows about the `kv` table. Swapping to a different store later means rewriting that one
  file. Signing in and out is a separate concern and talks to Supabase's auth directly,
  from where it happens: `Auth.jsx`, `PasswordSetting.jsx`, sign-out in `Ledger.jsx`, and
  `usePersistedPreference.js`, which waits for a session before syncing a preference.
- **Tap-at-a-time writes are debounced, so they need a write-ahead copy.** Day and hatchery
  writes batch for 600ms before going to the network, which leaves a window where a change
  exists only in memory. An installed iOS web app is very good at closing inside that
  window — and `beforeunload`, which the flush used to rely on, essentially never fires
  there. `src/useDurableBlob.js` closes the gap, and both `all-days` and `game` go
  through it:
  - The blob is mirrored to `localStorage` *synchronously* on every write
    (`src/pendingWrites.js`, one entry per storage key), and the mirror is cleared only
    once the server confirms. A mirror still present at the next launch means the last
    write never landed, so it is replayed. This also covers ticking something off — or
    feeding your pet — with no connection.
  - The flush is triggered by `visibilitychange` → hidden and `pagehide`, not just
    `beforeunload`. `visibilitychange` fires while the page is still alive, so the
    write has time to finish instead of being abandoned mid-flight.

  The mirror is keyed by user id and discarded if it belongs to a different account.
  Replay is last-writer-wins, like every other write to this single-blob model, so a
  second device that was edited in between can be overwritten — the alternative was
  silently dropping the tick we are trying to save.
- **A lost tick doesn't just look unticked — it moves the task.** A keep-until-complete
  task's home day is derived from where its completion is recorded, so losing the write
  re-homes it to today, where it reappears looking like it was never done. That is the
  symptom the write-ahead copy exists to prevent, and it's why the bug reads as a
  carry-over problem rather than a saving one.
- `src/storage.js` resolves your user id from the locally persisted session rather than
  calling `getUser()` (a network request) on every read and write. Beyond being much faster,
  that's what stops a flaky connection from looking like being signed out.
- Progress is derived, never stored: the bar and the `x/y` counts come from the same
  `completed` map the checkboxes already write to.
- **Goals come in two kinds.** `kind: 'ongoing'` is a category that never finishes —
  Fitness, Reading. `kind: 'project'` is something you can achieve — "see the northern
  lights", broken into tasks like "book flights". **An absent `kind` means ongoing**, so
  goals created before this existed need no migration.
  - Achieving is *gated*, not free-form: the action only appears when nothing is
    outstanding — no repeating task still active, and every one-off ticked. A project with
    **no tasks at all** counts as complete, which is what lets you record something you
    simply went and did. Note this inverts the old `goalIsDone`, which treated "no tasks"
    as not-done; that only drove a transient badge, whereas this gates a durable action.
  - `achievedDate` is durable and survives adding tasks later — unlike the old computed
    badge, which flipped back.
  - **An achieved goal takes no new tasks.** Two entry points are closed: the goal picker
    in the task form, and "Add task" in the goal's detail view. The preset quick-add only
    appears once a goal is selected, so closing the picker closes it too. When *editing* a
    task that already belongs to an achieved goal, that goal stays selectable so the task
    can't silently lose it.
  - Unticking a task under an achieved goal reopens the goal, behind a confirm naming the
    goal and its date — the record is never lost silently.
- **A preset is a template, and a goal's history is a log — the goal screen keeps them
  apart.** Laundry has no schedule: you add it on whichever day you feel like doing it,
  and each time it lands on a day it is an ordinary one-off. That makes two sections:
  - **Ready to add** lists *every* preset for the goal, each with a one-tap `+ Today`
    that writes a one-off onto today carrying the preset's time, goal and carry-over
    flag. It reads *On today* and stops taking taps once an instance is already there,
    matched on name alone — re-adding under a different time still counts as already
    there, which is the safer way to be wrong.
    - This section used to filter out any preset a day row matched, so a preset
      **disappeared exactly as you started using it** — the template you reach for most
      often was the one thing the screen hid. A preset is a template; using it is not a
      reason to hide it.
  - **History** groups past instances by name, trimmed and case-folded (not name+time:
    laundry at 09:00 and laundry with no time are the same activity, and the hour still
    shows on each instance). A group with one instance renders flat, with no chevron.
    - **Nothing is struck through here.** A crossed-out "Laundry" says finished, about a
      thing due again next week. Done reads as a muted tick against the date; an instance
      never completed gets a *not done* chip, which is real information the old
      strike-through made indistinguishable from done.
  - Promoting an ad-hoc task to a preset moved from a per-row checkbox into the
    instance's `⋮` menu — same capability, one less control on every row.
- **A streak counts days you did *something*.** A day is active if you ticked anything at
  all — not if you finished everything. Doing one thing counts, which is what separates a
  streak that gets you to open the app from one that punishes you for a busy Tuesday.
  - **Active is tested on the values, not the keys.** Unticking writes
    `completed[id] = false` rather than deleting the entry, so a day you ticked and then
    changed your mind about still has a populated map. `Object.keys(...).length` would
    call that an active day; it isn't.
  - **An unfinished today does not break the streak.** The day isn't over, so the count
    runs to yesterday and `includesToday` says whether today is in it yet. Without that
    the number would reset to zero every morning and re-earn itself by lunchtime.
  - What *does* break it is any day with nothing ticked, **including a day with nothing
    scheduled**. That is deliberate: the rule stays sayable in one sentence, and there is
    nothing to argue about after the fact.
  - Longest run compares **calendar-adjacent** days. The blob only holds days you touched,
    so two keys next to each other in sort order can be a month apart.
- **The progress report scores repeats and counts everything else.** A repeat has a
  schedule, so it has a denominator: *6/8 · 75%*, with one dot per due day so you can see
  where the misses fell. An on-demand task has no schedule, so it gets a plain count —
  *Laundry 3×*. Dividing that by an invented target would turn "I did laundry three times"
  into "you failed at laundry", which is not information.
  - **The report never re-derives the schedule.** It calls `getTasksForDate` once per day
    in the range and counts what comes back, so it agrees with what the day page actually
    showed, by construction. A second implementation of the recurrence rule would drift
    from the first — silently, and exactly at the month-end clamp and the skip list.
  - That also decides a judgement call for free: **an occurrence you skipped is not a
    miss.** `removedRecurring` means "not due that day", so it never reaches `report.js`
    and the denominator shrinks instead of counting against you.
  - **Counting stops at today.** Days later this week or month haven't happened, so they
    are not misses — without that the current month would look wrecked every 1st. A period
    still running is labelled *so far*.
  - `src/report.js` is pure — no React, no storage, no Intl — which is why most of its
    behaviour can be asserted in plain node. `src/dates.js` holds the date arithmetic it
    shares with the rest of the app; it exists so the report doesn't have to import a
    component to ask what day it is.
- The goal pills row shows only goals with tasks on the day you're viewing, plus whichever
  is currently filtered. Without that, every long-term project would sit in the row forever.
  A past day still shows the pills for goals that had tasks that day, which is what you
  want when looking back.
- **Repeating tasks come in two frequencies.** `freq: 'weekly'` matches on `days`
  (0–6, Sunday-based); `freq: 'monthly'` matches on `monthDays` (1–31). **An absent
  `freq` means weekly**, so templates stored before monthly existed need no migration.
  A month too short for the chosen date fires on its *last* day instead — so the 31st
  still happens in February, and picking 31 is how you say "month end". That clamp is
  why the summary line names 31 rather than printing it.
- **A keep-until-complete task is stored on one day but lives on another.** It stays in
  `days[created].oneOff` forever, while the day it appears on — and the `completed` map
  its tick is written to — is its *home* day: the day it was ticked off, or, while it's
  still outstanding, the later of today and the day it was planned for (`carryHomeDay`).
  That "later of" is what makes planning ahead work: without it a task you put on next
  Tuesday is dragged onto today immediately, since "carry forward" has nothing to carry
  until its day arrives. Anything reading task state by walking `days`
  has to follow that indirection or the task reads as untouched. Manage's task list and
  the goal-steps-complete rule both do. Edit and delete are the other way round — they
  mutate the stored object, so they use the storage day, which is why manage rows carry
  both `dateStr` (home) and `sourceDateStr`.
- **Manage's "Others" is a real goal view, not a leftovers list.** It shows the same
  tasks the day page files under Others, matched the same way — `!goalById(...)`, so a
  task whose goal was deleted stays reachable rather than being editable nowhere.
- The day page groups tasks: everything with a time first in time order, then a section
  per goal in the same order as the filter pills, then anything without one under
  **Others**. Completed tasks sink to the bottom of their *own* section rather than
  leaving it, so sections keep a stable size. A task whose goal has since been deleted
  keeps a `goalId` that no longer resolves — grouping tests `goalById()` rather than the
  bare id so those land in Others instead of disappearing.
