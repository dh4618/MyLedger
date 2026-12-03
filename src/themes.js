// Colour palettes.
//
// The authoritative palettes live in theme.css as `[data-theme="<id>"]` blocks — they
// have to be plain CSS so index.html can apply the saved theme before React boots and
// avoid a flash of the wrong colours. What lives here is only what JavaScript needs:
// per palette the iOS status-bar colours, which are meta tags rather than CSS.
//
// This file used to also hold six SVG mascots, each welded to a palette. The hatchery
// replaced choosing a character with earning one, so the characters moved to
// src/pixels.js as pixel art and the coupling is gone for good.
//
// Display copy is *not* here — nameKey points at src/i18n/strings.js so names
// translate with the rest of the interface.

// Two, as on the phones: Light, from Swiss's whites, and Dark, from Dracula's greys, sharing
// the rose accent, the goal colours' order and serif headings.
export const COLOR_THEMES = [
  { id: 'light', nameKey: 'theme.light', themeColor: '#FFFFFF', statusBar: 'default' },
  { id: 'dark',  nameKey: 'theme.dark',  themeColor: '#282A36', statusBar: 'black'   },
];

export const THEME_IDS = COLOR_THEMES.map((th) => th.id);

export const DEFAULT_THEME_ID = 'light';

// A saved theme, including one from before there were two: Dracula was the dark one;
// Rosé Pine Dawn, Wa-iro, Swiss — and the mascot themes before them — were all light.
export const normalizeThemeId = (id) => {
  if (typeof id !== 'string' || !id) return id;
  if (THEME_IDS.includes(id)) return id;
  return id === 'dracula' ? 'dark' : 'light';
};

// With the time of day: light from 7:00 until 19:00 by the device's clock, dark otherwise.
// Keep in step with the boot script in index.html.
export const LIGHT_FROM = 7;
export const DARK_FROM = 19;
export const themeForHour = (hour) => (hour >= LIGHT_FROM && hour < DARK_FROM ? 'light' : 'dark');

export const getColorTheme = (id) => COLOR_THEMES.find((th) => th.id === id) || COLOR_THEMES[0];
