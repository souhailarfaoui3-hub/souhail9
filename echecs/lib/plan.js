// Construit un programme de 4 semaines à partir du bilan.
import { THEMES } from './themes.js';
import { frequence, ouverturesFaibles } from './bilan.js';

const JOURS = { 2: [1, 5], 3: [0, 2, 5], 4: [0, 2, 4, 5], 5: [0, 1, 3, 4, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };
export const NOMS_JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

/** Cadence conseillée pour les parties d'entraînement et durée d'une partie, en minutes. */
function cadenceConseillee(minutes) {
  if (minutes >= 60) return { nom: '15+10', duree: 35 };
  if (minutes >= 30) return { nom: '10+0', duree: 20 };
  return { nom: '5+3', duree: 13 };
}

const arrondi = m => Math.max(5, Math.round(m / 5) * 5);

function bloc(type, minutes, texte, extra = {}) {
  return { type, minutes, texte, ...extra };
}

export function creerPlan(b, { minutes, jours, maintenant = Date.now() }) {
  const elo = b.elo || 1200;
  const retenues = b.faiblesses.slice(0, 3);
  if (!retenues.length) return null;
  const cadence = cadenceConseillee(minutes);
  const aRevoir = ouverturesFaibles(b)[0] || null;

  const objectifs = retenues.map(f => ({
    id: f.id, depart: f.frequence, cible: f.frequence * 0.7, // −30 % en un mois
  }));

  const semaines = [0, 1, 2, 3].map(s => {
    const consolidation = s === 3 || !retenues[s];
    const principal = retenues[s] || retenues[s % retenues.length];
    const seances = JOURS[jours].map((jour, k) => {
      // Dernière semaine : on alterne les thèmes au lieu d'en approfondir un seul.
      const f = consolidation ? retenues[k % retenues.length] : (k % 3 === 2 ? retenues[(s + 1) % retenues.length] : principal);
      const th = THEMES[f.id];
      const liens = th.liens(elo);
      const lien = liens[(s + k) % liens.length];
      const theme = n => bloc('theme', n, `Exercices « ${lien[0]} » : cherche la solution entière avant de bouger.`, { lien: lien[1], theme: f.id });
      const perso = n => bloc('perso', n, 'Rejoue tes propres erreurs dans l’onglet Exercices.', { theme: f.id });
      const ouverture = n => bloc('ouverture', n, aRevoir
        ? `Revois ta ${aRevoir.nom} avec les ${aRevoir.couleur === 'w' ? 'Blancs' : 'Noirs'} : trouve où tu quittes les bons coups.`
        : 'Revois les 10 premiers coups de ta dernière partie et compare-les à l’explorateur.', { lien: 'https://lichess.org/analysis#explorer' });
      const partie = n => bloc('partie', n, `Joue en ${cadence.nom}. Consigne : ${th.routine.charAt(0).toLowerCase()}${th.routine.slice(1)}`, { lien: 'https://www.chess.com/play/online' });
      const revue = n => bloc('revue', n, 'Relis la partie sans moteur et note le moment où elle a basculé.');

      const blocs = [];
      // Une séance par semaine (la première) touche au répertoire, si les parties montrent un problème d'ouverture.
      const repertoire = k === 0 && (aRevoir || principal.id === 'ouverture');
      if (minutes >= 45) {
        const reste = minutes - cadence.duree - 5;
        const p = arrondi(reste * 0.4);
        blocs.push(perso(p), repertoire ? ouverture(reste - p) : theme(reste - p), partie(cadence.duree), revue(5));
      } else if (k % 2 === 0) {
        const p = arrondi(minutes * 0.4);
        blocs.push(perso(p), repertoire ? ouverture(minutes - p) : theme(minutes - p));
      } else if (minutes - cadence.duree >= 5) {
        blocs.push(partie(cadence.duree), revue(minutes - cadence.duree));
      } else {
        blocs.push(partie(minutes));
      }
      return { jour, blocs };
    });
    return { titre: consolidation ? 'Consolidation' : THEMES[principal.id].nom, theme: consolidation ? null : principal.id, seances };
  });

  return { creeLe: maintenant, minutes, jours, objectifs, semaines, faits: {} };
}

/** Compare les parties jouées depuis la création du plan à la situation de départ. */
export function suivreObjectifs(plan, parties) {
  const depuis = parties.filter(p => p.date > plan.creeLe);
  return { n: depuis.length, objectifs: plan.objectifs.map(o => ({ ...o, actuel: frequence(depuis, o.id) })) };
}
