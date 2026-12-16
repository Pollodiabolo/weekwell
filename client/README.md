# Weekwell

A week-first time tracker built with Angular. The app runs entirely in the browser; it has no backend.

## Run locally

From this directory, run:

```sh
npm install
npm run dev
```

Open the address printed by the development server (usually http://localhost:4200).
Node.js 20.19+, 22.12+, or 24+ is required.

Entries are stored in this browser's local storage. They persist across refreshes but are not shared across browsers or devices. Clearing site data removes them and restores the sample data on the next visit.

## Design choices

- Each day has a blank inline row with no preselected project, activity or hours. On initial desktop load, focus goes to the first editable draft's first missing or invalid field. With no editable drafts, it goes to Project in today's new row (including weekends), or the relevant unlock control if today is locked. It does not steal focus once the user starts interacting or automatically open the mobile keyboard.
- The calendar button beside week navigation opens **Jump to date** in a small popup. Selecting a date jumps immediately to its week, highlights the selected day and focuses its heading. Empty weekends are shown when selected. Existing drafts and locks are preserved; **Back to this week** returns to the current week.
- All actual changes are saved immediately in browser storage and survive refreshes. Complete, valid entries immediately update totals. The Status column shows a green check for saved entries, an orange information icon for incomplete drafts or inactive-project warnings, and a red information icon for invalid entries or storage failures. Untouched blank rows have no icon.
- Existing entries are editable in place. A saved row stays in place so adding a comment or correcting hours updates the same entry, without duplicates or focus jumps. Starting any field immediately reveals a fresh blank row, so several unfinished rows can coexist while hours or other fields are still unknown. Each draft survives reloads without counting towards totals. A completely cleared new draft is reused instead of adding a second empty row.
- Day and week headings show the same orange information icon for incomplete drafts or inactive projects, and red for invalid values or unsaved edits. Red takes precedence over orange; tooltips summarize affected rows. Indicators update immediately and disappear once the scope is valid. Untouched blank rows, the 8.40-hour daily reference and the 42.00-hour weekly reference do not create warnings. The week indicator only covers the displayed week, including weekends with entries.
- **Review week** opens a routed, read-only condensed table at `/review/YYYY-MM-DD`, with daily and weekly totals, row/day/week issue indicators, and no empty entry slots. Draft values are shown with an asterisk; totals retain the same last valid hours as the editor. Weekends appear when they contain entries or drafts. **Back to timetable** returns to the same week, preserving drafts and locks; browser Back and direct review links work too. The editor keeps its week in `?week=YYYY-MM-DD`. If an edit cannot be stored, review navigation is blocked with an explicit error rather than losing that input.
- Two summary tables above the detailed review show **Time per project** and **Time per task** (grouped by the existing Activity field), ordered by hours descending. They use the same last valid saved entries as the weekly total, including existing inactive-project hours and weekends, never counting new drafts or invalid draft edits. They sit side by side on desktop and stack on mobile.
- Jump, row Move/Copy and whole-day Copy use compact floating date popups without confirmation or Cancel buttons. Choosing a date executes immediately; Enter also works and retries a failed operation with the retained date. Escape, clicking outside or moving focus away dismisses the popup without changes. Errors keep it open with the selected date and explicit feedback. The native calendar opens automatically where supported.
- Desktop day sections use compact editable rows with one column header per day; field labels remain accessible and reappear on mobile. Required Project, Activity and Hours are marked with an asterisk; Comment is optional and has no suffix. Tab moves through Project, Activity, Hours and Comment straight into the next row. Status details, validation feedback and lock explanations appear in tooltips instead of extra row text. Hover or tap an icon, or press Alt+I from a row field to focus its status; Escape returns to the field. Status changes are announced to assistive technology without adding Tab stops.
- **Alt+Shift+Down / Up** jumps to the next / previous calendar day without requiring Tab through every row. It focuses the first editable draft's missing field, otherwise the new Project field, or the relevant unlock control for a locked day/week. Empty weekends are revealed and week boundaries are crossed automatically; drafts remain saved. On mobile it focuses the collapsed entry summary instead of opening the keyboard.
- On mobile (up to 700px), entries start as collapsed summaries showing the project, activity, decimal hours and comment preview, with status and row actions still accessible. Tap a summary to edit or **Add entry** to open a blank form. Expanded fields use full-width labels and touch-sized controls; **Done** collapses the card, not a separate save step. Incomplete drafts stay available and the next Add entry remains collapsed. Storage failures keep the editor open with an explicit error. Locked entries expand into readable details instead of disabled fields and can still be copied. Expanding alone never creates a draft or opens the keyboard automatically. Desktop tables and keyboard flow are unchanged.
- The three-dot row menu contains only Move, Copy, row Lock/Unlock and Delete, outside the normal editing Tab sequence. Open it with a click or Shift+F10 (or the context-menu key) from any row field; use Up/Down, Home/End and Enter to choose an action, or Escape to return to the field. Tab closes the menu and continues entry. Day/week locks belong to their headings, not row menus; Alt+Shift+L toggles the containing day lock without introducing an editing Tab stop. On read-only rows/days, menus, copy-day buttons and available unlock controls remain tabbable so copying and unlocking are still keyboard-accessible. Move and Copy reveal a destination picker only when needed and work for drafts too. Invalid destination values are retained as flagged drafts rather than lost or counted towards totals.
- The copy icon in each day heading (or Alt+Shift+C within that day) copies all saved rows and drafts to another day, appending to any existing destination rows. Whole-day copying is not a row-menu action. Current draft edits are copied instead of their previous valid values, with fresh IDs and without copying locks. The entire operation is stored atomically; storage failure leaves both days unchanged and keeps the selected destination for retry. Copies that are incomplete, use inactive projects or would exceed 24 hours are retained as drafts and excluded from destination totals. Missing dates and the source day itself are rejected.
- Lock icons on each row, day and week toggle persistent read-only mode. Locking is disabled while the scope contains drafts, invalid entries or inactive projects; the tooltip explains why. Untouched blank rows are ignored for day/week locks, but cannot themselves be locked. Empty days/weeks may be locked; reaching the reference hours is not required. Unlocking remains available (unlock a containing day/week first). Day and week locks prevent adding, editing, moving or deleting, but still allow copying out to an unlocked day. Unlocking a parent preserves individual row/day locks. Every row move/copy and whole-day copy to a locked destination day or week is rejected with an explicit error and no data changes. Transfer errors also appear beside the active date picker. Locks are a local editing safeguard, not an authorisation mechanism.
- Incomplete or invalid new drafts do not count towards totals. When editing an existing entry, totals retain its last valid values until the correction is valid. Row status distinguishes draft storage from inclusion in totals.
- The week total compares all logged hours with a 42-hour reference, while each weekday separately shows its shortfall or excess. Neither reference is a limit.
- Hours are decimal values, displayed with two decimal places: `2.50` means two and a half hours and `0.50` means 30 minutes. Row inputs format on leaving the field and on reload, without changing the value mid-typing. Totals and references use the same format.
- Inactive projects remain visible and editable on existing entries, but cannot be newly assigned. The seeded Omega entry is intentionally wrong.
- A day cannot exceed 24 valid hours. Invalid hours are retained in a flagged draft, not silently discarded or counted. Storage errors keep input on screen and clearly say it is not saved; leaving a field again retries.

The original brief is in [TASK.md](../TASK.md). Its MUI requirement is not applicable to this Angular implementation; the interface uses native controls and custom CSS.

Production hosting must fall back to `index.html` for Angular routes, including direct `/review/...` links.

## Verify

```sh
npm run build
npx ng test --watch=false
```
