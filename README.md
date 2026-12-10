# EasyAlbum Studio

Offline Windows desktop & web software for **Wedding & Occasion Album Sheet Design**, built with Electron, React, TypeScript, `ag-psd`, `@napi-rs/canvas`, and `sharp`.

## Features
- **100% Offline Desktop App + Localhost Web Mode**: Works offline on Windows and can be hosted as a Docker web app.
- **16 Ready-Made Layered PSD Templates + Market PSD Importer**: Includes Wedding, Haldi, Mehendi, Sangeet, Reception, Engagement, Pre-Wedding, Birthday, and Anniversary spreads (`12×36`, `12×30`, `10×24`, `8×24`, `12×18`, `12×12`, plus custom inch sizes). Import single Market PSDs or scan an entire folder of Market PSDs.
- **Built-In Photoshop-Style Photo & Sheet Editor**:
  - **Camera Raw Grading**: Brightness, Contrast, Highlights, Shadows, Saturation, Vibrance, Warmth, Tint, Sharpness, Vignette, Skin Smooth (Off/Light/Medium/Heavy), AI Auto Color, and 9 Wedding LUT looks + Copy/Paste Edits.
  - **Crop & Frame Graphics**: Pan, zoom, straighten/rotate, flip H/V, per-frame border width/color, rounded corners, drop shadow, and opacity.
  - **Sheet & Titles**: Custom background color/tint, 1-click ceremony badges, and custom text overlays.
- **Live Adobe Photoshop Companion (`Align PS`)**: Docks EasyAlbum to the bottom half and Photoshop to the top half, opens templates + photos directly as clipped Smart Objects, places photos into active PS frames, and saves edited Photoshop sheets as JPEG + PSD.
- **Used / Unused Tracking & Multi-Use**: Clearly marks `USED ×N` photos, filters `Unused Only`, and allows reusing any photo across multiple sheets.

## Running Locally
- **Desktop App (Electron)**: Double-click `Launch EasyAlbum Studio.bat` or run `npm run start:desktop`.
- **Browser Localhost**: Run `npm run build` then `npm start` (or `npm run localhost`) and open `http://localhost:5173`.
- **Windows Installer (.exe)**: `npm run package:win` (outputs to `release/`).

## Free Hosting for Sharing with a Friend
1. **Option 1 — Instant Free Public URL from Your PC (Zero Signup)**:
   - With `npm run localhost` running on port `5173`, run in another terminal:
     - `npx localtunnel --port 5173` (or `ssh -p 443 -R0:localhost:5173 a.pinggy.io`)
   - Share the generated `https://...` URL with your friend. They can upload photos, design sheets, and download `.JPG` and `.PSD` files directly in their browser!
2. **Option 2 — Free Cloud Hosting on Render.com / Koyeb (No Credit Card Required)**:
   - Push this folder to a GitHub repo and connect it to **Render.com** (uses [render.yaml](render.yaml) `plan: free` Docker) or **Koyeb** / **Back4app Containers** (uses [Dockerfile](Dockerfile)).
   - *(Note: Hugging Face Spaces' Docker SDK now requires a PRO plan on new free accounts; Render/Koyeb free tiers provide 512 MB RAM without a credit card — use 150 DPI for cloud test exports, or full 300 DPI on local PC/tunnel.)*
