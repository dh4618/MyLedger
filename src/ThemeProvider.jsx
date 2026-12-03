import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { COLOR_THEMES, THEME_IDS, DEFAULT_THEME_ID, getColorTheme, normalizeThemeId, themeForHour } from './themes';
import { usePersistedPreference } from './usePersistedPreference';

// The palette, and the preferences beside it. Mascots were a second setting here until the
// hatchery replaced picking a character with earning one — the app's face is now the
// picture you pin from the album, which lives in the `game` blob, not in a preference.
//
// Must match the key used by the pre-React script in index.html.
const THEME_LOCAL_KEY = 'ledger-theme';
const THEME_KV_KEY = 'theme';

const ThemeContext = createContext(null);

const isValidTheme = (id) => typeof id === 'string' && THEME_IDS.includes(id);

// Sets a <meta> by name, creating it if the document doesn't have one yet.
function setMeta(name, content) {
  let meta = document.querySelector(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', name);
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', content);
}

function applyTheme(id) {
  const theme = getColorTheme(id);
  document.documentElement.dataset.theme = theme.id;

  // index.html writes the boot palette's background straight onto <html> to cover
  // the moment before the stylesheet arrives. Inline style beats the stylesheet,
  // so left alone that literal would outlive the theme it came from — switch to
  // Dracula and the iOS overscroll region behind the app would still be cream.
  // Handing it the variable keeps the guard and lets it follow the theme.
  document.documentElement.style.background = 'var(--bg)';

  // Colours the iOS status bar and Android browser chrome to match the palette,
  // so there's no mismatched band above the app. Takes effect immediately.
  setMeta('theme-color', theme.themeColor);

  // 'default' gives dark status-bar text, 'black' gives light — chosen per theme
  // so the clock stays legible on Dracula as well as the light palettes.
  //
  // Unlike theme-color, iOS reads this when it creates the web view, so a theme
  // change applies to the bar on the *next* launch rather than right away. It's
  // set here anyway because it costs nothing and is correct on reload.
  setMeta('apple-mobile-web-app-status-bar-style', theme.statusBar || 'default');
}

// The two on/off preferences beside the theme, kept the same way: this device first, the
// account for the next one.
const isOnOff = (v) => v === 'on' || v === 'off';

// The hour by the device's clock, looked at each minute: the time-of-day theme turns over
// on the hour, and pets fall asleep and wake on theirs, without waiting for a reload.
export function useHour() {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const id = setInterval(() => setHour(new Date().getHours()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  return hour;
}

// The theme, and the preferences that sit with it on the Preferences page: whether the
// time of day chooses the theme, and whether pets sleep.
export function ThemeProvider({ children }) {
  // The theme picked by hand, kept while the time of day decides, for when it stops.
  const [chosenId, setChosenId] = usePersistedPreference({
    localKey: THEME_LOCAL_KEY,
    kvKey: THEME_KV_KEY,
    isValid: isValidTheme,
    normalize: normalizeThemeId,
    fallback: DEFAULT_THEME_ID,
  });
  const [byTime, setByTimeValue] = usePersistedPreference({
    localKey: 'ledger-theme-by-time', kvKey: 'themeByTime', isValid: isOnOff, fallback: 'off',
  });
  const [petsSleep, setPetsSleepValue] = usePersistedPreference({
    localKey: 'ledger-pets-sleep', kvKey: 'petsSleep', isValid: isOnOff, fallback: 'off',
  });
  const hour = useHour();

  // The one on screen: the one chosen, or with the time of day if that is on.
  const themeId = byTime === 'on' ? themeForHour(hour) : chosenId;
  useEffect(() => { applyTheme(themeId); }, [themeId]);

  const theme = getColorTheme(themeId);
  const setByTime = (on) => setByTimeValue(on ? 'on' : 'off');
  const setPetsSleep = (on) => setPetsSleepValue(on ? 'on' : 'off');

  // Memoized, as LanguageProvider's is. Built fresh on every render it was a new object
  // each time this re-rendered, and every component using the theme re-rendered with it
  // whether or not the theme had changed.
  const value = useMemo(
    () => ({
      theme, themeId, chosenId, setThemeId: setChosenId, themes: COLOR_THEMES,
      byTime: byTime === 'on', setByTime, petsSleep: petsSleep === 'on', setPetsSleep, hour,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme, themeId, chosenId, setChosenId, byTime, petsSleep, hour],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside a ThemeProvider');
  return ctx;
}
