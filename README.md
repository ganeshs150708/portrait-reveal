# Laptop → Portrait reveal

Run: `npm install && npm run dev`

## Use your photo
Replace `public/portrait.jpg` (any aspect ratio), or pass `src`:
`<LaptopReveal src="/me.jpg" fit="contain" />`
- `fit="contain"` (default) shows the whole photo, never cropped or stretched
- `fit="cover"` fills the screen (crops); tune with `focusY` (0 = top, 1 = bottom)

## Add to your existing site
Copy `src/components/LaptopReveal/` into your project, `npm i framer-motion`,
and place `<LaptopReveal />` between two of your sections. It starts when scrolled into view,
and smooth-scrolls to the next sibling section at the end (`autoAdvance={false}` to disable).
Colours/fonts are CSS variables on `.lr` (`--lr-accent`, `--lr-bg`, `--lr-navy`, fonts).

## Files
- `revealEngine.js` canvas pixel processing: Bayer dithering, glowing pixels, block merge, RGB glitch
- `CodeScreen.jsx` VS Code style screen
- `LaptopReveal.jsx` timeline + framer-motion zoom/tilt; `LaptopReveal.css` 3D laptop
Timings are in the `T` constant at the top of `LaptopReveal.jsx`.
