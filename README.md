# OFFROAD RUSH 4x4

A realistic 3D multiplayer off-road racing game for PC and Android browsers: 10 vehicles, each with a driver at the wheel, and 5 maps (Pine Ridge, Mudwater Valley, Palm Coast, Summit Trail and Emerald Jungle). Next.js, React Three Fiber, Rapier, Socket.IO and SQLite.

## Run it

You need Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env    # then set ADMIN_PASSWORD (at least 8 characters)
npm run dev
```

The terminal shows the address for this computer and for a phone on the same Wi-Fi. The admin dashboard is at `/admin`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with live reload |
| `npm run build`, then `npm start` | Production server |
| `npm test` | All tests. Run `npm run build` first, because one test uses the production server |
| `npm run typecheck` | TypeScript check |

## Put it online

Vercel shows the site, but it cannot run the game server (rooms, accounts, results). That part runs on Render, set up by `render.yaml`.

1. On Render: New, Blueprint, choose this project. Fill in `ADMIN_USERNAME` and `ADMIN_PASSWORD`. Wait until the service is live, then copy its address and the value of `PROXY_KEY` (under Environment).
2. On Vercel: Settings, Environment Variables. Add `NEXT_PUBLIC_GAME_SERVER_URL` (the Render address) and `PROXY_KEY` (the same value). Then redeploy.

If the Vercel address changes, change `WEB_ORIGIN` on Render. Render's free plan sleeps when nobody plays (the first visit then takes about a minute) and forgets accounts and results at each restart. `render.yaml` shows how to keep them on a paid plan.

## Controls

| | PC | Android |
| --- | --- | --- |
| Accelerate, reverse | W S or ↑ ↓ | Gas, Rev |
| Steer | A D or ← → | Arrow buttons |
| Brake | Space | Brake |
| Drift | Shift | Drift |
| Reset, camera, menu | R, C, Esc | Buttons at the top |
| Restart (when alone) | T | In the menu |

## How it is organized

```
src/shared   Rules and world data used by both the browser and the server
src/server   Database, accounts, rooms, race control, Socket.IO, start-up
src/game     Physics, rendering, sound and controls
src/client   Connection, shared state and settings in the browser
src/components, src/app   Pages, API routes and the admin dashboard
public/models, public/textures, public/images   Vehicles, drivers, plants, ground and skies
legacy-vite  The original single-player version
```

To change a track, edit `src/shared/tracks.ts`. To change how a vehicle drives, edit `src/shared/vehicles.ts`. The same file sets the sea, bridges, jumps, climbs, cliffs and shortcuts of each track. `npm test` then checks that every vehicle can still finish every track, and that all shortcuts, bridges and jumps work.

## Who decides the result

Each browser simulates its own vehicle, so that steering responds at once, and sends its position 20 times a second. The server decides everything that counts:

- It checks every movement: distance for the time that has passed, height above the ground, and the map edge. A movement that is not possible is refused, and the player is put back.
- It works out checkpoints, laps, times, positions and results itself. There is no message with which a browser can report a result.
- It chooses where a reset puts the vehicle.
- It ends a multiplayer race for everyone when the third player finishes (`QUALIFY` in `src/shared/protocol.ts`). Everyone else is marked as unfinished. With fewer than three drivers left, the race ends when all of them have finished. A race never lasts longer than 20 minutes.

A modified browser could still drive perfectly, or ignore obstacles, within the vehicle's top speed. Stopping that needs the full physics on the server.

## Put it online

The game needs one Node.js process that keeps running, because rooms live in its memory. Use a VPS, Fly.io, Railway or Render, with a permanent disk for the `data` folder. Serverless hosting such as Vercel does not work.

- Use HTTPS, and let the proxy pass WebSockets.
- Behind a proxy, set `TRUST_PROXY=1`, so that sign-in limits use the real address.
- Back up `data/offroad.db`.

## Credits

The vehicle models are used under CC BY 4.0, which requires naming their artists. Keep the Credits page (`/credits`, list in `src/shared/credits.ts`) if you publish the game. Several models look like real cars, and some show their badges, so check trademark rules before you sell the game.

- Drivers: Microsoft Rocketbox avatar library, MIT licence, copyright Microsoft Corporation.
- Trees, plants, rocks, ground and skies: Poly Haven, CC0.
