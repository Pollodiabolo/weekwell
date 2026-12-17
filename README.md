# Weekwell

A keyboard-friendly, week-first time tracker built with Angular. Enter a week quickly on desktop, make occasional edits on mobile, and review totals by day, project and activity.

The app runs entirely in the browser with seeded sample data and local-storage persistence. There is no backend, account system or cross-device synchronisation.

## Run locally

Use Node.js 24 LTS and npm:

```sh
cd client
npm ci
npm run dev
```

Open the address printed by the development server, usually http://localhost:4200.

## Features

- Inline desktop entry with immediate saving, including incomplete drafts.
- Keyboard navigation: Tab between fields, Alt+Shift+Up/Down between days, Shift+F10 for row actions and Alt+I for status.
- Compact, collapsible mobile entries with explicit Add entry controls.
- Decimal hours, daily validation and clear row/day/week issue indicators.
- Persistent row, day and week locks, with copying from locked sources to unlocked destinations.
- Row moving/copying, whole-day copying and direct date navigation.
- A routed weekly review with project and activity breakdowns and daily/weekly totals.

The 8.40-hour weekday and 42.00-hour weekly values are references, not limits. A day may contain up to 24 valid hours. New drafts are excluded from totals; invalid edits retain their last valid saved values.

## Verify

```sh
cd client
npm test -- --watch=false
npm run build
```

The production output is in `client/dist/client/browser`. Static hosting must fall back to `index.html` for Angular routes such as `/review/2026-12-14`.

## Publish on GitHub Pages

The GitHub Actions workflow deploys the site when changes are pushed to `main`, or when run manually from the Actions tab. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. The site is published at `https://pollodiabolo.github.io/weekwell/`; the workflow builds with the repository subpath and includes a `404.html` fallback for direct Angular review links.

## Data and documentation

Entries and locks are stored only in the current browser. Clearing site data removes them and restores sample data on the next visit. Do not rely on this prototype as the only copy of important time records.

See the [client documentation](client/README.md) for workflow and design details.

This project is an Angular interpretation of the [original UX task](https://github.com/R4ffi/lda-ux/blob/main/TASK.md), saved locally as [TASK.md](TASK.md). The original brief mentions React/MUI; this implementation intentionally uses Angular and native controls.
