# Portfolio spec — Amirreza Chami

Bruno-Simon-style 3D driving portfolio, all text in English. Built for a bootcamp (Next.js required).

## Must-haves (bootcamp)
- Next.js (App Router, static export). About, Skills, Projects (description, tech, links), Contact, responsive.
- Real content. Deliverables they grade: demo video (user records), LinkedIn post (Persian, I draft), source zip without keys/node_modules (`npm run pack`).
- A plain responsive "simple version" page covering every section without 3D (`/simple`).

## Look & feel
- Low-poly, smooth, toy-like; desert at sunset (orange/purple). Synthwave-ish ambient music, ducks under dialogue. Mute button.
- Camera: fixed isometric follow like Bruno, eases, pulls back with speed.

## Car (done)
- Challenger SRT Hellcat Redeye Widebody form, no Dodge badges; cherry red + twin black stripes; plates "AMIRREZA".
- Source `blender/car.py` → `public/models/car.glb`. Driver door `Door_L` hinges for the intro.
- Rapier raycast vehicle, RWD, 5-speed auto, 0–100 ≈ 3.7 s, 195 km/h limiter; synthesized V8 + shift/squeal audio.

## Avatar (done)
- Hunyuan3D 3.6 (multi-view from the Gemini turnaround `photos/tripo/raw/*.png`) → `blender/game_avatar.py` (40k tris, 2K texture) → Mixamo auto-rig → `blender/build_avatar.py` adds the 8 Mixamo clips from `animations/` → `public/models/avatar.glb`.
- Clips: idle, lean, walk, enter, wave, talk, point, victory.
- Intro built: `components/Avatar.tsx` + `lib/game.ts` (phases intro → boarding → drive), Start / Skip (Esc) in the HUD, driver door swings.

## Flow
1. Loading: avatar leans on the car. Start → walks to driver door, door opens, gets in, door closes, starter + engine, camera swings behind. Skip button.
2. Drive along one main desert road (free roaming allowed). Zones in order:
   About → Smart Home → Plate reader → Radar → Dungeon → Kiosk → Trophies/TA classroom → Skills/Experience → More (GitHub) → Ending.
3. Entering a zone: avatar appears beside it, plays a short game-style dialogue (speech bubble, few lines), panel with images, tech, links.
4. Ending: finish line, avatar leans on car watching the sunset, credits roll (about, education, skills, projects, contact), "Download CV" + "Drive again".

## Zones (ask the user for ideas per project when building each)
- Plate reader: small roadside camera reads the car's plate when it drives past (shows detection box + "AMIRREZA").
- Radar: radar/trading sci-fi space (indigo, sweep, particles) from Journal-Trade promo identity.
- Dungeon: a teacher builds exercises inside a dungeon, then the avatar explains.
- Kiosk: physical kiosk with the real app UI on its screen (variant TBD after a smoother prototype).
- Smart Home: ESP32-CAM board + web dashboard (public repo Smart-Home-ESP32; the 3D simulator stays private). More: GitHub link + Smart Scale, BitTorrent, PineChart (variant TBD).
- Trophies: cups on podiums — 2nd Agentic AI (IUT), 2nd Pouya Cup (Najafabad, summer 2025), 9th Spaghetti Code (national, Sharif, 2024), Medis & Starcoach hackathons.
- TA classroom chalkboard: Intro to Programming (Mahdavi), Intro to Programming (Mahoush), Algorithms (Ghaedi), IoT (Bohlouli).
- Experience: AI Product Builder @ Hinovest, since Tir 1405 (June 2026).

## Content
- About: 7th-semester Computer Engineering, University of Isfahan; AI Product Builder at Hinovest; C++ (advanced), Python (intermediate); YOLO, ESP32. Email amirchami1383@gmail.com, LinkedIn /in/amirrezachami, GitHub Amir-chi.
- Skills: see `lib/content.ts` (to write).

## Platform
- Mobile: touch joystick, auto quality. Host: GitHub Pages `Amir-chi.github.io` (ask before creating/pushing).
