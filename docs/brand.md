# Brand

Status: accepted, 2026-12-30. The visual board is `design/brand/board.html`.

## Idea

Mullu is the Kichwa name of the *Spondylus* shell, traded across the Andes long before coins. It is coral outside, with a plum rim and a white inside, and it was carved into beads. The colours and both marks come from it. The app should feel warm and quick, not like a bank.

## Marks

### The m: who we are

- **An m** for the name, so it can be read as a letter and not only as a symbol.
- **Two arches** for the two halves of the shell. The rounded shape matches the Gabarito typeface.
- **Ribs inside** for the ridges of the shell. They are also two bars of a chart, the second taller than the first.
- **One stroke width** throughout, so it stays readable at the smallest icon size.

### The bead: how things are

- **A bead**, because the shell was carved into them.
- **Two halves around a hole**: money in and money out, in balance.
- It is a companion and not the logo, because it doesn't suggest the name and could be read as an "o" when small.

### Which one, when

| Moment | File in `design/brand/` |
|---|---|
| Light screens, sign-in, documents, emails | `mark.svg` |
| Dark mode | `mark-on-plum.svg` |
| Opening screen | `mark-on-coral.svg` |
| Print, exported PDFs | `mark-mono.svg` |
| Empty lists, loading (light mode) | `bead.svg` |
| Empty lists, loading (dark mode) | `bead-on-plum.svg` |
| A balance matches the bank, a month is closed | `bead-on-coral.svg` |
| One-colour stamp or watermark | `bead-mono.svg` |
| App icon | `app-icon.svg` |
| App icon on a dark home screen | `app-icon-dark.svg` |
| App icon on a tinted home screen (greyscale, the phone adds the colour) | `app-icon-tinted.svg` |
| Alternate app icon the user can choose | `app-icon-bead.svg` |

Rules:

- Where someone meets Mullu for the first time, use the m. The bead appears only inside the app, or as the alternate icon.
- Don't put both marks side by side.
- While loading, the two halves of the bead may move together. With reduced motion on, they stay still.
- Keep clear space around a mark equal to one arch stroke. Don't recolour, tilt or outline it.
- App icons are square: iOS rounds the corners.

## Colours

Numbers are contrast ratios. Small text needs 4.5, large text 3.

### Shell colours, the same in both modes

| Name | Value | Why | Use |
|---|---|---|---|
| Coral | `#F2502F` | The outside of the shell. Stands out among the blues and greens common in banking | Logo, entry screen, progress |
| Plum | `#3B0F3A` | The rim of the shell. Softer than black and still very dark | Text, dark surfaces, small text on coral (4.5) |
| Rose | `#FFB9A8` | Coral, faded. Bright enough to lead on plum (9.7) | Logo on plum, small accents |

### Charts

| Bar | Light | Dark |
|---|---|---|
| Spent | `#F2502F` | `#E0543A` |
| Money in | `#00918A` | `#1F9C92` |
| Over the budget | Text colour | Text colour |

Both pairs were checked with a validator: they differ for people with colour blindness, and each stands out from its background (3:1 or more). Text beside a bar keeps the text colour. Going over a budget is said in words, and the bar turns plum or blush, not red: a fact, not an alarm.

### Interface colours

| Role | Light | Dark | Why |
|---|---|---|---|
| Background | `#FFFFFF` | `#220A23` | White is the inside of the shell. Dark is plum taken almost to black, not grey |
| Text | `#3B0F3A` | `#FFF1ED` | Plum, and blush instead of pure white, which is softer at night |
| Quiet text | `#7A5578` (6.2) | `#C9A9C6` (7.5 on fill) | Plum with less strength, for labels and dates |
| Fill | `#FFF1ED` | `#371638` | Blush, the lightest coral. Marks what can be tapped without adding borders |
| Line | `#F3DAD4` | `#4D274E` | Separates rows and nothing more |
| Action | `#C9341A` (white on it: 5.3) | `#FF8268` (7.6) | Coral is too light behind small white text (3.5), so buttons and links use a deeper one, and a lighter one in the dark |
| Income (tide) | `#0B7472` (5.6) | `#5FD0C5` (10) | The sea, and the opposite of coral, so it can't be confused with an action |

Rules:

- Expenses are not red and coral never means an error. Spending is normal, not a fault.
- Income is coloured and has a plus sign, so meaning never depends on colour alone.
- White on coral is only for large text, such as the amount being typed.
- Recurring records carry the two-arrow icon in the action colour, with the label "Recurring" for screen readers.
- A well-known service shows its initial, in our typeface, on a tile of its colour, always beside its name. Never its logo, nor a drawing of it.

## Type

Gabarito for amounts and titles: round like the arches, with clear numbers. Figtree for the rest: easy to read when small. Both support Spanish, come from Google Fonts and will be bundled with the app.

## Voice

Short, plain and calm. Say what happened and what can be done: "Skipped. You can restore it any time." No accounting terms, and no guilt about spending.

English and Spanish are written separately, not translated word by word. Spanish uses *tú* and words common in Ecuador, such as *arriendo* and *sueldo*. Errors come from the code as a short key, and each language has its own sentence for it.
