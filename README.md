# Panty & Stocking YouTube ✦

A candy-pink, checkerboard, halo-and-sparkle theme for YouTube,
in the spirit of *Panty & Stocking with Garterbelt* × early-2000s
web aesthetics. Best viewed at 800×600 (but it works at any res, obviously).

## What it does

- **Candy palette** — recolors YouTube's design tokens: hot pink,
  cream, and a touch of Garterbelt-orange.
- **Key-art background** — the official Panty & Stocking key visual as a
  fixed page wallpaper (`keyart.jpg`, dimmed with a plum wash in dark
  mode so the neon text stays readable).
- **Floating halos** (angelic weapons, obviously) and a field of
  twinkling sparkles.
- **Fullscreen-friendly** — the halos and sparkles step out of the
  frame while a video is fullscreen, and come back when it ends.
- **Ambient dim** — on the watch page, a soft dark vignette settles
  over the key art (a cozy "ambient mode" that works in every
  browser). Adjustable in the popup: Off / Soft / Medium / Strong.
- **Checkerboard scrollbar** with a pink candy-cane thumb.
- **Video-card hover** — a little tilt + pink glow, very 2003.
- **Neon dark mode** — when your OS is in dark mode, it switches to a
  neon-pink-on-plum variant.

## Install (Firefox / Floorp)

### Easiest — from the store (signed & permanent)
Install **Panty & Stocking YouTube Theme** from the
[Firefox Add-ons site](https://addons.mozilla.org/). Mozilla signs it,
so it installs cleanly and survives restarts.

### From a release zip
1. Download a zip from the [Releases page](../../releases).
2. Open `about:addons` → gear icon ⚙️ → **Install Add-on From File…**
   → pick the zip.
3. ✅ **Floorp:** works as-is — permanent install, no signing needed.
   ⚠️ **Regular Firefox:** only accepts **Mozilla-signed** zips — use
   the copy from the Add-ons site, or the developer install below.

### Developer install (no signing needed)
1. Unzip a release (or use this folder as-is).
2. Open `about:debugging#/runtime/this-firefox` →
   **Load Temporary Add-on…** → pick the folder's `manifest.json`.
3. Works instantly! "Temporary" means it resets on browser restart.
   On Firefox **Developer Edition / Nightly / ESR** you can make it
   permanent: set `xpinstall.signatures.required` to `false` in
   `about:config` first.

## Usage

- Click the toolbar icon (heart + halo) and toggle the theme on or off.
  The change applies **live** to any open YouTube tabs — no reload needed.
- The preference is saved in `chrome.storage.local` (`psw_enabled`).
- **Ambient dim** (watch page only): pick Off / Soft / Medium / Strong
  from the popup. The key art stays visible, just a little darker —
  the vibe of a cozy ambient mode, without any browser-specific magic.
  Saved in `chrome.storage.local` (`psw_ambient_dim`, default Off).

## Files

| File         | Purpose                                            |
| ------------ | -------------------------------------------------- |
| `manifest.json` | Extension manifest (MV2 for Floorp, MV3 for Brave) |
| `theme.css`    | All the candy styles (web-accessible resource)     |
| `content.js`   | Injects `theme.css` + decorations, live toggling   |
| `popup.html` / `popup.js` | Toolbar popup with the enable toggle |
| `icon128.png`  | The heart-and-halo icon                            |
| `keyart.jpg`   | The official key art used as the page background   |
| `LICENSE`      | MIT license - the code is fully open source        |

## Notes

- YouTube ships new markup often; if a particular corner stops getting
  candy, that's a YouTube update, not your fault.
- No permissions beyond `storage` are requested. No data leaves the
  browser. No demons were allowed.

## License

**MIT** - see [`LICENSE`](LICENSE). All the code (manifest, content
script, styles, popup) is free to use, copy, modify, and share.

One heads-up before you publish: `keyart.jpg` is an official
*Panty & Stocking with Garterbelt* promotional image. It is a
third-party asset and is **not** covered by the MIT license - if you
upload the extension to a public store, consider swapping it for your
own art (any JPG of a similar size works, and the theme still looks
great with it).

---
*made with ✦ love and garterbelt*
