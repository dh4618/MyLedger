import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // The oldest browsers the app supports, said out loud rather than left to Vite's
    // default — which is not a fact about this app and moves with every major. Going from
    // Vite 5 to 8 raised it silently from Safari 14 to Safari 16.4.
    //
    // The app sets its own floor: theme.css builds its soft accents, hairlines and the
    // add button's shadow with color-mix() over CSS variables, which no build step can
    // rewrite for older browsers, and color-mix() needs Safari 16.2, Chrome and Edge 111,
    // Firefox 113. So that is the target. It is also below Vite 8's own default, which is
    // what keeps media queries written as min-width/max-width: Safari before 16.4 cannot
    // read the shorter range syntax a newer target would let the minifier use.
    //
    // Raising this is a decision about which phones can run the app. Make it on purpose.
    target: ['safari16.2', 'ios16.2', 'chrome111', 'edge111', 'firefox113'],
  },
});
