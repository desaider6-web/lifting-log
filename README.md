# Lifting Log

A gym log that installs on your phone: https://desaider6-web.github.io/lifting-log/

- `index.html`: the whole app (plain HTML, CSS and JavaScript, no build step)
- `sw.js`: makes it work offline and pick up new versions
- `manifest*.webmanifest`, `icon-*.png`, `icons/`, `fonts/`: name, home screen icons (one set per color) and fonts

GitHub Pages serves the `main` branch, so a push to `main` updates the app.

Workouts are saved only on the device, never in this repository. Don't commit backup files.
Saved entries use names starting with `lifting-log:`. Keep those names, or convert old entries, so nobody loses their log.
