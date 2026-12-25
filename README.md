# Sugar Glow Salon 👑🍭

A Candyland-themed makeover web game built for kids (desktop mouse + iPad/tablet touch friendly), ready for GitHub Pages deployment with Firebase multiplayer racing.

## Features
- **4-Step Makeover Spa**:
  1. **Clean Face**: Scrub away frosting crumbs and cocoa smudges with bubbly cleansers.
  2. **Clear Zits (if found)**: Gently tap away blemishes (some clients arrive with super clear skin for a bonus!).
  3. **Face Mask**: Paint creamy pastel masks with automatic eye/mouth/hair protection, soak in sparkling spa magic, and rinse for a healthy glow!
  4. **Makeup Studio**: Eyeshadow, eyeliner, blush, highlighter, glossy lips, twinkling glitter, heart/diamond/star gems, fantasy stamps (butterflies, rainbows, crowns, moons, flowers, whiskers), live **Strength** opacity slider, plus wearable tiaras, flower crowns, candy bows, pearl earrings, and clear pink crystal glasses!
- **8 Diverse Cartoon Clients (Young to Old)**: Lily (7), Eleanor (8), Maya (10), Chloe (14), Sofia (19), Amara (28), Lydia (37), and Claire (38).
- **HD Studio Vanity Mirror**: Crisp zero-distortion portrait mirror framed in gilded Candyland pearls with smooth zoom and twinkling studio lighting over glitter, lip gloss, and jeweled accessories.
- **Candy Coin Economy & Supply Shop**: Start with 200 Candy Coins and most tools unlocked so kids can play right away, with 5 VIP prestige items reserved to reward extra rounds! Includes a cheerful *Catch Falling Candies* mini-job so players never get stuck.
- **Playful Audio & Kid Reactions**: Chill happy royalty-free studio music (*"Carefree"* & *"Whimsy Groove"* by Kevin MacLeod, incompetech.com, CC BY 4.0) with soft bubble **POP!** click SFX and cheerful kid-pitched voice reactions paired with bouncy speech bubbles.

## Music Credits
- *"Carefree"* — Kevin MacLeod (`incompetech.com`), Licensed under Creative Commons: By Attribution 4.0 License (`http://creativecommons.org/licenses/by/4.0/`).
- *"Whimsy Groove"* — Kevin MacLeod (`incompetech.com`), Licensed under Creative Commons: By Attribution 4.0 License (`http://creativecommons.org/licenses/by/4.0/`).
- **Multiplayer Salon Race**: Live candy room codes (e.g., `CAKE42`) powered by Firebase Firestore (`/sugar_glow_rooms`), plus automatic local multi-tab fallback and **Race Candy Bots** mode.

## Local Development
```bash
npm install
npm run dev
```

## Build & Deploy to GitHub Pages
This repo includes `.github/workflows/deploy.yml` and sets `base: './'` in `vite.config.ts`.
1. Push to a GitHub repository on branch `main`.
2. In GitHub **Settings → Pages**, set Source to **GitHub Actions**.
3. Every push to `main` builds and publishes `dist/` automatically!

## Firebase Firestore Rules (`play-place-78df8`)
`sugar-glow-salon` is registered as a web app under your existing Firebase project `play-place-78df8` and stores multiplayer rooms strictly under `/sugar_glow_rooms/{roomCode}` so `play-place` and `pilot-trainer` remain untouched.

> **Important**: `firestore.rules` was **not** deployed automatically so your other apps' rules are never overwritten. To enable cross-device online multiplayer, open Firebase Console → Firestore → Rules and merge the `match /sugar_glow_rooms/{roomCode}` block from `firestore.rules` into your existing ruleset. (Until then, the game automatically falls back to **Local Multi-Tab** and **Race Candy Bots** modes!)
