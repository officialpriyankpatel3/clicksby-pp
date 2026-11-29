# clicksby.pp · Freelance Photography App (Android & iOS)

Mobile-first freelance photography app for **clicksby.pp** featuring photography-themed animations (iris aperture splash, interactive 3D shutter camera, floating golden bokeh, film-strip layout), shoot dates calendar, payment tracking (received vs balance due), complete expense manager, freelance role tracking, and travel route planner.

## Features
- **Photography Animations**: 8-blade aperture splash screen, rotating focus ring, interactive 3D camera shutter click + flash, ambient bokeh particles, and shutter sound toggle.
- **Shoot Dates & Calendar**: Multi-day shoot schedules, countdown badges (`TODAY`, `TOMORROW`, `IN X DAYS`), conflict alerts, and interactive monthly calendar.
- **Money & Payment Ledger**: Track total deal value, advance/installments received, balance due, net profit, WhatsApp summary copy, and print/PDF invoice.
- **Travel Route Planner**: Record where to travel from, destination venue, travel mode, departure/call time, stay details, and 1-tap Google Maps link.
- **Cloud Storage & Multi-Device Sync**: Sign in via `Settings → Cloud Storage` using Supabase Cloud Sync so Android, iOS, and desktop stay automatically synchronized in real time (with full offline support).
- **Complete Expense Details**: Track fuel, train/bus, flight, cab, toll/parking, hotel, food, camera/lens rent, assistant/2nd shooter, drone, editing/album, and client-reimbursable expenses.
- **Android & iOS Ready**: Installable PWA (`manifest.json` + `sw.js` offline support + PNG icons) and Capacitor-ready (`capacitor.config.json`).

## Run & Install on Android / iOS
1. Serve the folder over HTTP/HTTPS (for example, using Ruby on Mac):
   ```bash
   ruby -run -ehttpd . -p 8080
   ```
2. **Android (Chrome)**: Open the hosted URL → Menu (`⋮`) → **Install app** / **Add to Home screen**.
3. **iOS (Safari)**: Open the hosted URL → Share (`↑`) → **Add to Home Screen**.
4. **Optional Native Build (Capacitor)** once Node.js, Android Studio / Xcode are installed:
   ```bash
   npm install
   npx cap add android
   npx cap add ios
   npx cap sync
   ```
