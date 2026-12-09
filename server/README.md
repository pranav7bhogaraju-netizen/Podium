# Podium ranked server

This folder holds the small server behind **Ranked online** duels. It runs on
Cloudflare Workers, using a single Durable Object to store ratings. Without
it, Podium still works fully, offline included. The only thing missing is
ranked matchmaking with strangers.

## What it does

- **Matchmaking.** It pairs waiting players who use the same input (webcam or
  mouse), nearest rating first. The allowed rating gap starts at 100 and grows
  by 10 a second, up to 500. After a minute alone, the player is told nobody
  is around and offered a bot.
- **Relay.** It passes the duel between the two browsers: baton positions about
  ten times a second, then the final scores. No camera images are ever sent;
  they never leave the player's computer.
- **Referee.** Each app re-scores its opponent from the baton positions it
  received. If a player's claimed score differs from that re-score by more than
  6 points, the match is *disputed* and nobody's rating changes. Lying can't
  gain you rating or take it from anyone else. In testing, honest re-scores
  matched to within 1 point.
- **Ratings.** It keeps Elo ratings, separately for webcam and mouse (K = 40
  for the first 10 games, then 24), plus a top-50 leaderboard for each.
  Leaving a match after it starts counts as a loss.

## What it stores

For each ranked player it stores the following, and nothing else:

- a random ID, which is a hash of a secret token made by their browser
- the conductor name they typed
- their ratings, win/draw/loss counts, and when they last played

There are no emails, accounts, IP addresses or camera data. Unfinished
matches are kept only until they end.

## Cost

The Workers **Free** plan is enough for a small group of players. A ranked
match is roughly 3,600 small WebSocket messages. Cloudflare bills incoming
WebSocket messages at 20 per request, so a match costs about 180 of the free
plan's 100,000 Durable Object requests a day. If you outgrow the free plan,
Cloudflare stops serving requests until the next day rather than charging
you. Check Cloudflare's current pricing page, because these numbers change.

## Deploy it (about 10 minutes, once)

You need [Node.js](https://nodejs.org) 18 or newer, and a free Cloudflare
account (sign up at dash.cloudflare.com).

1. Open a terminal in this `server` folder.
2. Install the Cloudflare command-line tool (it goes into `node_modules`, not
   system-wide):

   ```
   npm install
   ```

3. Log in. A browser window opens; click **Allow**:

   ```
   npx wrangler login
   ```

4. Deploy:

   ```
   npx wrangler deploy
   ```

   The first time, Wrangler may ask you to choose a `workers.dev` subdomain.
   Any name is fine. At the end it prints your server's address, for example
   `https://podium-ranked.yourname.workers.dev`.

5. Check that it works by opening `https://<that address>/api/health` in a
   browser. It should show `{"ok":true}`.

6. Open `js/config.js` (in the main Podium folder) and paste the address in:

   ```js
   window.Podium.CONFIG = {
     server: 'https://podium-ranked.yourname.workers.dev',
   };
   ```

7. Commit and push. GitHub Pages picks it up in a minute or two, and the
   **Ranked online** card in Duels comes alive.

## Updating it later

Run `npx wrangler deploy` again from this folder. Ratings are kept.

## Trying it on your own computer

`npx wrangler dev` runs the server at `http://localhost:8787`, with its own
throwaway storage. Set `server: 'http://localhost:8787'` in `js/config.js`,
open Podium in two browser windows (two different browsers, or one normal
window and one private window, so they get different player IDs), and press
**Find a match** in both.

## Endpoints

| Path | What it returns |
|---|---|
| `GET /api/health` | `{ ok: true }` |
| `GET /api/me?token=…` | your name and ratings |
| `GET /api/top?input=camera\|mouse` | the top 20 |
| `GET /ws?token=…` (WebSocket) | matchmaking and the duel itself |

## Limits worth knowing

- The referee stops lying about scores, but not a program that fakes the baton
  movements themselves. A determined cheater could write a perfect "robot
  conductor". This is a hobby leaderboard, not a tournament.
- Player identity is a token stored in the browser. Clearing site data, or
  switching browsers, starts a fresh ranked identity at 1000.
- Everything runs in a single Durable Object, which is plenty for hundreds of
  players at once, but not for thousands.
