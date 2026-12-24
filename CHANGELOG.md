# Changelog

User-facing changes to the Tesla Infotainment Simulator. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

- Powered tonneau cover control ("Open/Close Tonneau"), "Open Tailgate" label, and manual click-to-close tailgate interaction for the Cybertruck.
- Model S, Model X (with articulated falcon-wing rear doors) and Cybertruck (with a drop-down tailgate) alongside the Model 3 and Model Y in Toybox > Paint Shop.
- A 2026 Model Y alongside the Model 3, picked in Toybox > Paint Shop. Its doors, frunk, trunk, wheels, lamps and paint work like the Model 3's.
- Paint Shop colours have a metallic or gloss finish on the 3D car, so Midnight Silver, Deep Blue and Red Multi-Coat look closer to the real paints.
- Media, tire-pressure and trip cards under the car, a swipe-to-shift drive strip, and a full-width Park View with a park scene.
- A full-screen media player with source tabs, queue, favourites and search, opened from the media card.
- A stylised driving scene with lanes, traffic and a route line, animated car lamps and wheels, and a Paint Shop for paint, wheels and a plate.
- Live weather and air quality from Open-Meteo, with a clearly-labelled sample fallback.
- Voice control through the browser's speech recognition, plus a typed fallback, mapped onto real car actions.
- An SOS screen that says it is a simulation, a rear-display window for climate and media, and optional on-screen keyboard for desktop kiosks.
- Sleep and wake screens with a welcome animation and a hold-to-restart gesture.
- Local car sounds for locks, doors, indicators and the seat-belt reminder, with a mute control and a mute/unmute button in the volume popup.
- The Camera app uses the device's camera, stands up a sideways feed on touch devices, and switches between cameras when the device has more than one.
- Turn-by-turn directions with ETA, arrival, voice guidance and a directions list, saved Home/Work/Favorites/Recents, car tracking on the map, follow-camera and map options, and arrival battery with a charge-stop hint.
- Door state lives in the car store, and the first visit shows a one-time shortcut tip. Reduced-motion preferences are respected across the app.
- The app can be installed to a home screen and starts offline, with an update prompt and a full-screen prompt on small touch devices, including an in-app fallback when the browser has no full-screen API.
- A Full Screen control in Settings > Display, which explains Add to Home Screen where the browser can't hide its bars.
- A notice in the README and Software panel says this is an unofficial fan project, not affiliated with or endorsed by Tesla, Inc. The page title is now "Tesla Infotainment Simulator".
- The README lists each `public/` folder with its known source and licence, or says it is unknown.
- Dependabot keeps dependencies and GitHub Actions current, with React and the 3D packages grouped so they move together.
- Prettier formatting, and CI fails on unformatted files.

### Changed

- Replaced the Model 3 3D model with a new model whose source and licence are unknown.
- The 3D model starts downloading straight after the HTML, and Open Sans loads through a stylesheet link with preconnect instead of an inline `@import`.
- Hosting moved to Vercel, with the live app at https://tesla-infotainment-display.vercel.app/. The GitHub workflow runs checks only.
- Touch layouts fill the screen on foldables and installed apps, keep the map controls clear of the island, and let the dock reach the bottom edge. Desktop layouts are unchanged.
- SOS moved to Settings > Safety; it only appears in the map corner while Sentry is alarming.
- CI permissions are per job, so PR builds are read-only.
- The loading screen has a new original animation, replacing the third-party CodePen circles, and it holds still for people who prefer reduced motion.
- Migrated the app to TypeScript in strict mode; the UI state lives in a reducer instead of `App.jsx`, and component styles are scoped with CSS Modules.
- Upgraded to React 19 with react-three-fiber 9, drei 10 and react-spring 10.
- The map now uses `@vis.gl/react-google-maps` instead of deprecated Google Maps APIs.
- The 3D car model is compressed from 22.7 MB to 4.6 MB (meshopt geometry, WebP textures), so it loads much faster.
- The bundle is split: the 3D car and the slide-up apps load only when they are needed.

### Fixed

- Touch layout polish for the iPhone Duo: the app fills the screen, the dock is shorter with its icons lower, the media dots and PRND letters sit closer together, the calendar card clears the dock, the map controls reach the right edge below the island, the airbag label is two lines, and the pedals sit above the media card.
- Self-Driving has a clear Start/Stop button in Drive, instead of a label that was easy to miss.
- Calendar styles are scoped so they can't recentre headings elsewhere, and the outside temperature no longer shifts sideways once it loads.
- The README and Software panel now match the app: Shift + Space plays and pauses, keys 1 to 4 select gears, and the 3D car is a Model 3. Typos in the Dynamics panel are corrected.

### Removed

- Assets nothing used: the commercial Universal Sans font, `public/touchscreen/` (third-party logos of unknown origin), `logo512.svg` and an old car-settings icon. This cuts about 5 MB from the deployed site.
- Create React App leftovers: the gh-pages deploy scripts (Vercel builds on push instead), the CRA sample manifest, the unused NavIcon and ShelfModal components, and the duplicate viewport meta tag.
