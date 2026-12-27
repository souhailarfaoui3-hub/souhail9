// Analyse d'une partie : transforme les évaluations du moteur en erreurs classées par motif.
import { Chess } from '../vendor/chess.js';

export const VERSION = 1; // à augmenter si le format ou les règles changent : invalide le cache
const VALEUR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const SEUILS = { imprecision: 5, erreur: 10, gaffe: 15 }; // points de % de chances de gain perdus

const borner = (x, a, b) => Math.min(b, Math.max(a, x));
const moyenne = t => (t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0);

/** Chances de gain (0–100) du camp au trait. Même courbe que Lichess. */
export function chances(ev) {
  if (ev.mate !== undefined) return ev.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * borner(ev.cp, -1500, 1500))) - 1);
}

export function precisionCoup(perte) {
  return borner(103.1668 * Math.exp(-0.04354 * perte) - 3.1669, 0, 100);
}

export function gravite(perte) {
  return perte >= SEUILS.gaffe ? 'gaffe' : perte >= SEUILS.erreur ? 'erreur' : perte >= SEUILS.imprecision ? 'imprecision' : null;
}

/** « Bg5+ » → « Fg5+ » */
export function enFrancais(san) {
  return san.replace(/[KQRBN]/g, c => ({ K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' })[c]);
}

function secondes(h) {
  return h.split(':').reduce((t, x) => t * 60 + Number(x), 0);
}

function lireCadence(tc) {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc || '');
  return m ? { base: Number(m[1]), increment: Number(m[2] || 0) } : null; // null : partie par correspondance
}

function classeCadence(tc) {
  if (!tc) return 'daily';
  const t = tc.base + 40 * tc.increment;
  return t < 180 ? 'bullet' : t < 600 ? 'blitz' : 'rapid';
}

function nomOuverture(entetes) {
  const url = entetes.ECOUrl || '';
  let nom = url ? decodeURIComponent(url.split('/').pop()).replace(/-/g, ' ') : entetes.Opening || '';
  nom = nom.replace(/[:,].*$/, '');
  const famille = /^(.*?\b(?:Defense|Opening|Game|Gambit|Attack|System))\b/.exec(nom);
  return (famille ? famille[1] : nom.replace(/\s*\d+\..*$/, '')).trim() || 'Ouverture inconnue';
}

/** Lit un PGN (et les métadonnées chess.com si présentes) du point de vue de `pseudo`. */
export function lirePartie(source, pseudo) {
  const jeu = new Chess();
  jeu.loadPgn(source.pgn);
  const e = jeu.getHeaders();
  const moi = pseudo.trim().toLowerCase();
  const couleur = (e.White || '').toLowerCase() === moi ? 'w' : (e.Black || '').toLowerCase() === moi ? 'b' : null;
  if (!couleur) throw new Error(`« ${pseudo} » ne joue pas dans cette partie (${e.White} – ${e.Black}).`);
  const coups = jeu.history({ verbose: true });
  if (coups.length < 10) return null; // abandon immédiat : rien à apprendre
  const score = { '1-0': 1, '0-1': 0, '1/2-1/2': 0.5 }[e.Result];
  if (score === undefined) return null;

  const horloges = [...source.pgn.matchAll(/\[%clk\s+([\d:.]+)\]/g)].map(m => secondes(m[1]));
  const tc = lireCadence(e.TimeControl);
  const lien = source.url || e.Link || '';
  const blanc = couleur === 'w';
  const jour = (e.UTCDate || e.EndDate || e.Date || '').replace(/\./g, '-');
  const date = source.end_time ? source.end_time * 1000 : Date.parse(`${jour}T${e.UTCTime || e.EndTime?.slice(0, 8) || '00:00:00'}Z`) || Date.parse(jour) || 0;
  return {
    id: lien || `${e.White}|${e.Black}|${date}|${coups.length}|${coups.at(-1).after}`,
    lien: /^https:\/\/www\.chess\.com\//.test(lien) ? lien : '',
    date, couleur,
    adversaire: (blanc ? e.Black : e.White) || '?',
    elo: Number(blanc ? e.WhiteElo : e.BlackElo) || null,
    eloAdv: Number(blanc ? e.BlackElo : e.WhiteElo) || null,
    resultat: blanc ? score : 1 - score,
    cadence: source.time_class || classeCadence(tc), tc,
    ouverture: nomOuverture(e),
    fens: [coups[0].before, ...coups.map(c => c.after)],
    coups: coups.map(c => ({ san: c.san, uci: c.lan, camp: c.color, prise: c.captured || null })),
    horloges: horloges.length === coups.length ? horloges : null,
  };
}

function phase(fen, demiCoup) {
  const pieces = fen.split(' ')[0].replace(/[^qrbnQRBN]/g, '').length;
  return pieces <= 6 ? 'finale' : demiCoup < 20 ? 'ouverture' : 'milieu';
}

/** Suit une variante ; rend les coups en SAN et le gain matériel du camp au trait, mesuré hors d'un échange en cours. */
export function suivreVariante(fen, uci, max = 8) {
  const jeu = new Chess(fen);
  const san = [];
  const bilans = [];
  const prises = [];
  let solde = 0;
  for (const [i, c] of uci.slice(0, max).entries()) {
    let m;
    try { m = jeu.move({ from: c.slice(0, 2), to: c.slice(2, 4), promotion: c[4] }); } catch { break; }
    const gain = (m.captured ? VALEUR[m.captured] : 0) + (m.promotion ? VALEUR[m.promotion] - 1 : 0);
    solde += i % 2 ? -gain : gain;
    san.push(m.san);
    bilans.push(solde);
    prises.push(m.captured || null);
  }
  let materiel = 0;
  for (let i = bilans.length - 1; i >= 0; i--) {
    // On s'arrête sur un coup qui n'est pas suivi d'une reprise dans la variante.
    const coupee = i === bilans.length - 1 && uci.length > max && prises[i];
    if (!prises[i + 1] && !coupee) { materiel = bilans[i]; break; }
  }
  return { san, materiel, premierePrise: prises[0] || null };
}

function motif({ avant, apres, coup, fenAvant, fenApres, ph }) {
  const matAvant = avant.mate > 0;
  const subiAvant = avant.mate !== undefined && avant.mate < 0;
  const matApres = apres.mate !== undefined && apres.mate <= 0;
  const subiApres = apres.mate > 0;
  if (matAvant && !matApres) return 'mat_manque';
  if (subiApres && !subiAvant) return 'mat_subi';
  const riposte = suivreVariante(fenApres, apres.pv);
  const bilanJoue = (coup.prise ? VALEUR[coup.prise] : 0) - riposte.materiel;
  if (bilanJoue <= -2) {
    return riposte.premierePrise && riposte.premierePrise !== 'p' ? 'piece_en_prise' : 'tactique_subie';
  }
  const meilleur = suivreVariante(fenAvant, avant.pv).materiel;
  if (meilleur >= 2 && meilleur - bilanJoue >= 2) return 'tactique_manquee';
  return ph === 'milieu' ? 'positionnel' : ph;
}

function contexte(partie, i, ph) {
  const { horloges: h, tc } = partie;
  if (!h || !tc || tc.base < 180) return null; // en bullet, tout est joué vite : pas informatif
  if (h[i] < tc.base * 0.1) return 'zeitnot';
  const precedent = i >= 2 ? h[i - 2] : tc.base;
  const temps = precedent + tc.increment - h[i];
  if (ph !== 'ouverture' && h[i] > tc.base * 0.4 && temps <= Math.max(2, tc.base * 0.01)) return 'precipitation';
  return null;
}

function terminal(fen) {
  const jeu = new Chess(fen);
  if (jeu.isCheckmate()) return { mate: 0, pv: [] };
  if (jeu.isStalemate() || jeu.isInsufficientMaterial()) return { cp: 0, pv: [] };
  return null;
}

/** `evaluer(fen)` rend { cp | mate, pv } du point de vue du camp au trait. */
export async function analyserPartie(partie, evaluer) {
  const evals = await Promise.all(partie.fens.map(f => terminal(f) || evaluer(f)));
  const vide = () => ({ pertes: [], phases: { ouverture: [0, 0], milieu: [0, 0], finale: [0, 0] }, motifs: {} });
  const camps = { moi: vide(), adv: vide() };
  const erreurs = [];

  partie.coups.forEach((coup, i) => {
    const [avant, apres] = [evals[i], evals[i + 1]];
    const joueMeilleur = avant.pv[0] === coup.uci;
    const cAvant = chances(avant);
    const cApres = 100 - chances(apres);
    const perte = joueMeilleur ? 0 : Math.max(0, cAvant - cApres);
    const ph = phase(partie.fens[i], i);
    const amoi = coup.camp === partie.couleur;
    const camp = camps[amoi ? 'moi' : 'adv'];
    camp.pertes.push(perte);
    camp.phases[ph][0] += 1;
    camp.phases[ph][1] += perte;
    if (perte < SEUILS.imprecision) return;

    const m = motif({ avant, apres, coup, fenAvant: partie.fens[i], fenApres: partie.fens[i + 1], ph });
    const cumul = camp.motifs[m] ||= [0, 0];
    cumul[0] += 1;
    cumul[1] += perte;
    if (!amoi) return;
    erreurs.push({
      i, fen: partie.fens[i], san: coup.san, uci: coup.uci, perte: Math.round(perte), avant: Math.round(cAvant),
      motif: m, phase: ph, contexte: contexte(partie, i, ph),
      meilleur: avant.pv[0], ligne: suivreVariante(partie.fens[i], avant.pv, 7).san,
      riposte: suivreVariante(partie.fens[i + 1], apres.pv, 6).san,
    });
  });

  // Courbe du point de vue du joueur, une valeur par position.
  const courbe = evals.map((ev, i) => {
    const trait = partie.fens[i].split(' ')[1];
    return Math.round(trait === partie.couleur ? chances(ev) : 100 - chances(ev));
  });
  const resume = c => ({ precision: Math.round(moyenne(c.pertes.map(precisionCoup)) * 10) / 10, phases: c.phases, motifs: c.motifs });
  const { fens, coups, horloges, tc, ...infos } = partie;
  return {
    ...infos, version: VERSION, depart: fens[0], coups: coups.map(c => c.san), courbe, erreurs,
    moi: resume(camps.moi), adv: resume(camps.adv),
    gagnante: courbe.some((v, i) => v >= 85 && courbe[i + 1] >= 85), // avantage décisif tenu au moins un coup
  };
}
