// Agrège les parties analysées et classe les faiblesses.
import { THEMES } from './themes.js';

const somme = (t, f) => t.reduce((a, x) => a + f(x), 0);
const borner = (x, a, b) => Math.min(b, Math.max(a, x));

function cumulMotif(parties, camp, id) {
  return { n: somme(parties, p => p[camp].motifs[id]?.[0] || 0), perte: somme(parties, p => p[camp].motifs[id]?.[1] || 0) };
}

/** Nombre d'occurrences d'un thème par partie : sert d'indicateur de progrès. */
export function frequence(parties, id) {
  if (!parties.length) return null;
  const type = THEMES[id].type;
  if (type === 'conversion') {
    const g = parties.filter(p => p.gagnante);
    return g.length ? g.filter(p => p.resultat < 1).length / g.length : null;
  }
  if (type === 'contexte') return somme(parties, p => p.erreurs.filter(e => e.contexte === id).length) / parties.length;
  return cumulMotif(parties, 'moi', id).n / parties.length;
}

export function faiblesses(parties) {
  const N = parties.length;
  if (!N) return [];
  const liste = Object.keys(THEMES).map(id => {
    const type = THEMES[id].type;
    let n, cout, rapport = null, score;
    if (type === 'conversion') {
      const ratees = parties.filter(p => p.gagnante && p.resultat < 1);
      n = ratees.length;
      cout = somme(ratees, p => (1 - p.resultat) * 50) / N;
      score = cout;
    } else if (type === 'contexte') {
      // Ces erreurs sont déjà comptées par motif : on les pondère un peu moins.
      const er = parties.flatMap(p => p.erreurs.filter(e => e.contexte === id));
      n = er.length;
      cout = somme(er, e => e.perte) / N;
      score = cout * 0.8;
    } else {
      const moi = cumulMotif(parties, 'moi', id);
      const adv = cumulMotif(parties, 'adv', id);
      n = moi.n;
      cout = moi.perte / N;
      rapport = (moi.perte + 10) / (adv.perte + 10); // lissé : peu de données ne donne pas un écart extrême
      score = cout * borner(rapport, 0.7, 1.5);
    }
    return { id, n, cout, rapport, score, frequence: frequence(parties, id) };
  });
  return liste.filter(f => f.n >= 2).sort((a, b) => b.score - a.score);
}

export function bilan(parties) {
  const N = parties.length;
  const phases = ['ouverture', 'milieu', 'finale'].map(id => {
    const calc = camp => {
      const coups = somme(parties, p => p[camp].phases[id][0]);
      return { coups, perte: coups ? somme(parties, p => p[camp].phases[id][1]) / coups : null };
    };
    return { id, moi: calc('moi'), adv: calc('adv') };
  });

  const groupes = {};
  for (const p of parties) {
    const g = groupes[p.couleur + p.ouverture] ||= { nom: p.ouverture, couleur: p.couleur, n: 0, points: 0, sortie: 0 };
    g.n += 1;
    g.points += p.resultat;
    g.sortie += p.courbe[Math.min(20, p.courbe.length - 1)];
  }
  const ouvertures = Object.values(groupes)
    .map(g => ({ ...g, score: 100 * g.points / g.n, sortie: g.sortie / g.n }))
    .sort((a, b) => b.n - a.n || a.score - b.score);

  const cadences = {};
  for (const p of parties) cadences[p.cadence] = (cadences[p.cadence] || 0) + 1;
  return {
    N,
    victoires: parties.filter(p => p.resultat === 1).length,
    nulles: parties.filter(p => p.resultat === 0.5).length,
    defaites: parties.filter(p => p.resultat === 0).length,
    precision: N ? somme(parties, p => p.moi.precision) / N : 0,
    precisionAdv: N ? somme(parties, p => p.adv.precision) / N : 0,
    gaffes: N ? somme(parties, p => p.erreurs.filter(e => e.perte >= 15).length) / N : 0,
    elo: [...parties].sort((a, b) => b.date - a.date).find(p => p.elo)?.elo || null,
    phases, ouvertures, cadences, faiblesses: faiblesses(parties),
  };
}

/** Ouvertures qui méritent du travail : jouées au moins 3 fois et dont on sort moins bien. */
export function ouverturesFaibles(b) {
  return b.ouvertures.filter(o => o.n >= 3 && o.sortie < 45).sort((x, y) => x.sortie - y.sortie);
}
