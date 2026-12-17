# Aayatra design system

Live reference: `/design` (light and dark side by side). Approved screens: `docs/reference-screens/`.

## Tokens

All colours live in `src/styles/tokens.css` and are exposed to Tailwind in `src/app/globals.css` (`bg-accent`, `text-muted`, `border-outline`…). Change a brand colour there and nowhere else.

| Token | Light | Use |
|---|---|---|
| `--ink` | #1B1F4B | Text, outlines, sidebar, hard shadows |
| `--accent` | #D9480F | Primary buttons, key numbers, the heading full stop (white text on it) |
| `--marigold` | #FFC233 | Highlights, active nav, live badges (ink text on it) |
| `--ground` | #F6F2EA | Page background, 20px dot grid |
| `--surface` | #FFFFFF | Cards |
| `--tint` | #FFF0E3 | Soft accent backgrounds, selected rows |
| `--critical` | #A1122F | Critical fills (white text on it) |
| `--critical-text` | #A1122F / dark #FF8FA0 | Critical as text on ground or surface (passes AA in both modes) |
| `--success` on `--success-bg` | #0E6B5C on #DCEFE9 | On track, done |
| `--warning` on `--warning-bg` | ink on #FFE08A | At risk, medium |
| `--muted` | #4D4A60 | Secondary text |
| `--line` | #E6E2D9 | Dividers inside cards |

Dark mode (`.dark` on `<html>`): ground #12142F, surface #1B1F4B, outlines white at 85%; accent, marigold and critical stay. `.light` forces light inside a dark page.

## Rules

- **Cards and buttons:** 2px outline, hard offset shadow (`shadow-hard` 5px, `shadow-hard-sm` 3px), radius 20px (cards) / 12px (controls). Buttons press into their shadow on click.
- **Headlines:** Space Grotesk 700, `headline` utility (−0.04em), 40–56px on page titles, ending in `<Dot />`.
- **Body:** Inter. **Metadata:** JetBrains Mono, uppercase, `label-mono` utility.
- **Devanagari:** Noto Sans Devanagari is in every font stack, so कर्म थलो and Nepali/Hindi text render in all three styles.
- **Chips:** `<Chip tone>`; status maps `PROJECT_STATE`, `SEVERITY`, `LEAD_STATUS` in `chip.tsx` always carry a text label.
- **Avatars:** `<Avatar>` round photo with 2px ring and presence dot; initials only without a photo.
- **Motion:** all animation is disabled under `prefers-reduced-motion`.
- **Accessibility:** WCAG AA contrast, visible 3px focus ring (`--focus`), real buttons and links, colour never the only signal.
