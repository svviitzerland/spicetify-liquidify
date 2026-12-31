# Liquidify

Liquid glass for Spotify, as a [Spicetify](https://spicetify.app) theme. Panels refract what is behind them, colour comes from the artwork, and lyrics open in the style of Apple Music.

![Lyrics view](preview.png)

![Home page](screenshot.png)

## Install

**Marketplace:** open Marketplace, go to Themes, search for Liquidify and install it.

**By hand:**

```sh
git clone https://github.com/svviitzerland/spicetify-liquidify ~/.config/spicetify/Themes/Liquidify
spicetify config current_theme Liquidify color_scheme Liquidify inject_css 1 replace_colors 1 inject_theme_js 1
spicetify apply
```

## What it changes

- Glass sidebar, player, search and side panel, with light bending at the edges
- A backdrop made from the current cover, dimmed to keep text readable
- Full-window lyrics: artwork on the left, the sung line in focus on the right
- The name of the device in the player when you play somewhere else
- Marketplace moves from the top bar to the profile menu

## Adjust

- Tint, blur, accent and corner radii: the variables at the top of `user.css`
- Refraction, colour fringing and glass blur: the `GLASS` table in `theme.js`
- Lyrics: `--my-art` and `[data-my-line]` in `user.css`

## Compatibility

Built on macOS with Spotify 1.3.14 and Spicetify 2.46.7. Not tested on Windows or Linux. Some rules rely on Spotify's internal markup and may need an update when Spotify changes.

## Credits

The look started from [Mystify](https://github.com/Angelydapeely56/Mystify) (MIT). Not affiliated with Spotify or Apple.
