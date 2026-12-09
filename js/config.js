/* Podium settings you may need to change.

   server: the address of your Podium ranked server (the Cloudflare Worker in
   the server/ folder), for example 'https://podium-ranked.yourname.workers.dev'.
   Leave it empty ('') to turn ranked online duels off; everything else in
   Podium keeps working offline. See server/README.md for how to set one up. */
window.Podium = window.Podium || {};
window.Podium.CONFIG = {
  server: 'https://podium-ranked.pranav7bhogaraju.workers.dev',
};
