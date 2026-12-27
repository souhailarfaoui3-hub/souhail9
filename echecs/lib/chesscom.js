// Accès à l'API publique de chess.com (lecture seule, sans compte ni clé).
const BASE = 'https://api.chess.com/pub/player/';

async function lireJSON(url, signal) {
  let rep;
  // Le pare-feu de chess.com refuse parfois une requête isolée : on retente une seule fois, après une pause.
  for (let essai = 0; !rep; essai++) {
    try {
      rep = await fetch(url, { signal });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (essai) throw new Error('chess.com ne répond pas ou refuse la requête. Vérifie ta connexion, réessaie dans une minute, ou importe un fichier PGN.');
      await new Promise(ok => setTimeout(ok, 2000));
      signal?.throwIfAborted();
    }
  }
  if (rep.status === 404) throw new Error('Ce pseudo est introuvable sur chess.com.');
  if (rep.status === 429) throw new Error('chess.com limite les requêtes. Réessaie dans une minute.');
  if (!rep.ok) throw new Error(`chess.com a répondu par une erreur (${rep.status}).`);
  return rep.json();
}

/** Récupère les `nombre` dernières parties standard du joueur, de la plus récente à la plus ancienne. */
export async function recupererParties(pseudo, { nombre, cadence, signal, suivi = () => {} }) {
  const joueur = encodeURIComponent(pseudo.trim().toLowerCase());
  const { archives = [] } = await lireJSON(`${BASE}${joueur}/games/archives`, signal);
  const parties = [];
  // Au plus 24 mois : au-delà, les parties ne reflètent plus le niveau actuel.
  for (const url of archives.slice(-24).reverse()) {
    if (parties.length >= nombre) break;
    if (!url.startsWith('https://api.chess.com/')) continue;
    suivi(parties.length);
    const { games = [] } = await lireJSON(url, signal);
    games.sort((a, b) => b.end_time - a.end_time);
    for (const g of games) {
      if (parties.length >= nombre) break;
      if (g.rules !== 'chess' || !g.pgn) continue;
      if (cadence !== 'toutes' && g.time_class !== cadence) continue;
      parties.push(g);
    }
  }
  return parties;
}

export function decouperPGN(texte) {
  return texte.replace(/\r/g, '').split(/\n(?=\[Event )/).map(s => s.trim()).filter(s => /\d+\.\s*\S/.test(s))
    .map(pgn => ({ pgn }));
}
