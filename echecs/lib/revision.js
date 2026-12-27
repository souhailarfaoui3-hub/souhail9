// Répétition espacée des exercices tirés des parties (boîtes de Leitner).
const JOUR = 86400000;
const DELAIS = [0, 1, 3, 7, 16, 35]; // en jours
export const SEUIL_EXERCICE = 10;

export function exercices(parties) {
  return parties.flatMap(p => p.erreurs.filter(e => e.perte >= SEUIL_EXERCICE).map(e => ({ ...e, cle: `${p.id}#${e.i}`, partie: p })));
}

export function aFaire(liste, suivi, maintenant = Date.now()) {
  return liste.filter(x => (suivi[x.cle]?.prochain || 0) <= maintenant)
    // D'abord les révisions dues, puis les nouvelles erreurs, les plus coûteuses en tête.
    .sort((a, b) => Boolean(suivi[b.cle]) - Boolean(suivi[a.cle]) || b.perte - a.perte);
}

export function noter(etat, reussi, maintenant = Date.now()) {
  const boite = reussi ? Math.min((etat?.boite || 0) + 1, DELAIS.length - 1) : 1;
  return { boite, prochain: maintenant + DELAIS[boite] * JOUR, vus: (etat?.vus || 0) + 1, reussis: (etat?.reussis || 0) + Boolean(reussi) };
}
