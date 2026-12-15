# Design system: Gentle Shell desktop (gentle-shell-gpui), theme Aurora

Read on 2026-12-14 from the app's own theme files. The app builds its whole UI from three colors per theme (`bg`, `text`, `accent`) and derives every other color itself; the three values below are the ones stored for the active theme.

## Colors

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `bg` | `#070a14` | Window base, behind the glass panes | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/examples/aurora.json` |
| `text` | `#eef1f8` | Text; the guide asks 7:1 or more on `bg` | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/examples/aurora.json` |
| `accent` | `#5cf2b8` | Selection, primary action, focus; the guide asks 3:1 or more | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/examples/aurora.json` |

The active theme is "Aurora" (`theme`) and the interface language is Spanish (`interfaceLanguage`), both in `/Users/federico/Library/Application Support/gentle-shell-gpui/settings.json`.

## Sky

A vertical gradient under the scene, top to bottom.

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `sky-top` | `#0b1a2e` | Top of the sky gradient | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/examples/aurora.json` |
| `sky-mid` | `#070a14` | Middle of the sky gradient | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/examples/aurora.json` |
| `sky-bottom` | `#05060d` | Bottom of the sky gradient | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/examples/aurora.json` |

## Typography

Not declared in the theme file or in `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/GUIDE.md`. The demos use the system font stack. The guide only fixes the contrast: the app brightens or darkens any text below 4.5:1 on its glass (3:1 for `dim` and status colors).

## Spacing and radius

Not declared in the sources. Observed in a screenshot of the app's select dialog (shared by the user), not read from a file: an outer radius near 20 px, option rows about 60 px high with a numbered key on the right, and a footer with key hints and a Cancel button.

## Shadows

Not declared in the sources. The panes are translucent glass over the scene, so depth comes from the scene, not from shadows.

## Motion

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `scene` | `aurora` | Built-in animated scene behind the panes | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/examples/aurora.json` |
| `speed` | `1` | Seconds of scene time per second | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/examples/aurora.json` |
| `veil` | `0.5` | Default calming of the middle of the window, where the conversation is (the theme does not set it) | `/Users/federico/Library/Application Support/gentle-shell-gpui/themes/GUIDE.md` |

Static demos do not animate the scene and need no reduced-motion handling for it. Anything that moves in a demo must stop under `prefers-reduced-motion`.

## Derived by the demos (not stored by the app)

The app derives these from `bg`, `text` and `accent`; the demos approximate them with `color-mix` so everything traces back to the three tokens above.

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `glass` | `color-mix(in srgb, bg 58%, transparent)` | Pane fill over the scene | derived from `bg` |
| `panel` | `color-mix(in srgb, bg 78%, transparent)` | Dialogs, popovers, cards | derived from `bg` |
| `line` | `color-mix(in srgb, text 11%, transparent)` | Hairlines between groups | derived from `text` |
| `line2` | `color-mix(in srgb, text 22%, transparent)` | Control borders | derived from `text` |
| `edge` | `color-mix(in srgb, accent 52%, bg)` | Border of an active dialog or the selected item | derived from `accent` |
| `dim` | `color-mix(in srgb, text 68%, bg)` | Secondary text (8.2:1 on `bg`) | derived from `text` |
| `faint` | `color-mix(in srgb, text 55%, bg)` | Tertiary text (5.6:1 on `bg`) | derived from `text` |
| `accsoft` | `color-mix(in srgb, accent 15%, bg)` | Selected row and active tab fill | derived from `accent` |
| `sel` | `color-mix(in srgb, text 9%, transparent)` | Highlighted row | derived from `text` |

## Contrast (computed from the tokens)

| Pair | Ratio |
| --- | --- |
| `text` on `bg` | 17.5:1 |
| `accent` on `bg` | 14.0:1 |
| `bg` on `accent` (primary button label) | 11.7:1 |

## Not in the sources

The app picks its own status colors (warning, error, info) and its own avatar tints, and none is stored in the theme file. The demos use an amber, a red and a blue of their own for warnings, errors and information, and mark them as demo colors. Do not read them as app tokens.

## Component rules

Observed in the app's documentation (`docs/features.md` of gentle-shell-gpui) and in the dialog screenshot, not read from a stylesheet.

- Chrome is translucent glass with tabs in the title bar, a centered composer and tool calls as cards (the layout follows Tern).
- A dialog from an extension shows an icon tile beside its title, large rows with a numbered key (1 to N), a selection bar on the left of the active row, key hints at the bottom and a Cancel button.
- A pending dialog marks the tab as needing you; Esc cancels.
- Interface text is Spanish in neutral register with "tú" forms, never voseo (`AGENTS.md` of gentle-shell-gpui).
