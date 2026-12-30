# True PR: visual identity

A personal record is a *record*. A bumper plate and an LP are both black rubber discs with a hole in the middle, so True PR draws every exercise as one: each session cuts a groove, and changing gyms cuts the disc in two.

## Logo

One disc, two gyms. The whole inner disc is the record you can beat where you train now. The half ring around it is the part that belonged to another machine.

| File | Use |
|---|---|
| `assets/logo/lockup-black.svg`, `lockup-white.svg` | Mark and name, outlined (no font needed) |
| `assets/logo/mark-black.svg`, `mark-white.svg` | Mark alone |
| `assets/logo/icon-square.svg` | App icon without rounded corners: the white mark on black |
| `public/icon.svg`, `icon.png`, `apple-touch-icon.png` | Favicon and app icons |
| `public/og.png` | Social card, 1200 × 630 |

Keep the half ring on the left. Use the mark in black or white only; colour belongs to the gym fields. Never combine it with Hevy's logo.

## Reading a disc

- **Sector**: a gym. The oldest starts at the bottom and time runs clockwise, so with two gyms the old one is on the left.
- **Radius**: best weight there, relative to the best of all gyms.
- **Groove**: a session. The first is nearest the hole. Wider means a higher estimated 1RM. White holds the weight record.
- **Whole disc on light grey**: a free weight on the records page. It weighs the same everywhere, so every gym shares one record.
- **Dashed line**: when history is shown as if at another gym, the weight as logged.

The geometry is in `src/lib/disc.ts` and is unit-tested.

## Split logbook

The proof behind "Did you change gyms?": real workouts on the fields of their gyms, each field headed by the gym's name. Fields touch, and the seam between them is the day of the move. Picking a workout slides the seam to it. The unit is said once, above the table, and the year only when there is more than one. The picked workout is a plate; the others are rings.

## Colour

Each gym is a flat field with square corners, given in this order. Ink is chosen by contrast (`src/lib/color.ts`).

| Field | Hex | Ink |
|---|---|---|
| Blue | `#1F4BFF` | white |
| Red | `#DE2A17` | white |
| Yellow | `#FFC21A` | black |
| Green | `#007F55` | white |
| Pink | `#FF9EC7` | black |
| No gym | `#C6CBD1` | black |

Everything else is a white wall with black ink. Gym colours are never used for buttons or messages.

## Type

Archivo only. Its width axis carries load: the heaviest number of a group is set at 125% width and lighter ones get narrower, down to 62%.

## Shared picture

1080 × 1350, drawn in the browser by `src/lib/card.ts`: the disc on its gym fields, the best weight of each gym, the exercise, and the lockup. It uses the same geometry as the screen.
