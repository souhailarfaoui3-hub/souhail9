// Catalogue des faiblesses détectées et de la façon de les travailler.
// `type` : motif (une erreur = un seul motif), contexte (horloge) ou conversion (résultat de la partie).
const L = 'https://lichess.org/training/';

export const THEMES = {
  piece_en_prise: {
    type: 'motif', nom: 'Pièces laissées en prise',
    constat: 'Tu laisses une pièce que l’adversaire peut prendre tout de suite avec profit.',
    routine: 'Avant chaque coup, vérifie tes pièces une par une : attaquée ? défendue combien de fois ?',
    liens: () => [['Pièce non défendue', L + 'hangingPiece'], ['Coups défensifs', L + 'defensiveMove']],
  },
  tactique_subie: {
    type: 'motif', nom: 'Tactiques adverses non vues',
    constat: 'Ton coup permet une combinaison qui te fait perdre du matériel deux ou trois coups plus tard.',
    routine: 'Avant de jouer, cherche tous les échecs, prises et menaces de l’adversaire après ton coup.',
    liens: () => [['Fourchettes', L + 'fork'], ['Clouages', L + 'pin'], ['Attaques à la découverte', L + 'discoveredAttack']],
  },
  tactique_manquee: {
    type: 'motif', nom: 'Gains tactiques manqués',
    constat: 'Un gain de matériel était disponible et tu ne l’as pas joué.',
    routine: 'À chaque coup, examine d’abord tes échecs, puis tes prises, puis tes menaces.',
    liens: () => [['Fourchettes', L + 'fork'], ['Enfilades', L + 'skewer'], ['Élimination du défenseur', L + 'capturingDefender']],
  },
  mat_manque: {
    type: 'motif', nom: 'Mats manqués',
    constat: 'Un mat forcé était sur l’échiquier et la partie a continué.',
    routine: 'Quand le roi adverse est exposé, calcule tous les échecs jusqu’au bout avant autre chose.',
    liens: elo => (elo < 1000
      ? [['Mats en 1', L + 'mateIn1'], ['Mats en 2', L + 'mateIn2']]
      : [['Mats en 2', L + 'mateIn2'], ['Mats en 3', L + 'mateIn3']]),
  },
  mat_subi: {
    type: 'motif', nom: 'Sécurité du roi',
    constat: 'Ton coup donne à l’adversaire un mat forcé.',
    routine: 'Si des pièces adverses visent ton roi, demande-toi quel échec te ferait le plus mal.',
    liens: () => [['Mats du couloir', L + 'backRankMate'], ['Coups défensifs', L + 'defensiveMove'], ['Roi exposé', L + 'exposedKing']],
  },
  ouverture: {
    type: 'motif', nom: 'Choix dans l’ouverture',
    constat: 'Tu perds du terrain dans les 10 premiers coups, sans perte de matériel immédiate.',
    routine: 'Développe toutes tes pièces, roque, et ne joue pas deux fois la même pièce sans raison.',
    liens: () => [['Exercices d’ouverture', L + 'opening'], ['Explorateur d’ouvertures', 'https://lichess.org/analysis#explorer']],
  },
  positionnel: {
    type: 'motif', nom: 'Plans en milieu de jeu',
    constat: 'Tes coups dégradent la position sans perdre de matériel : pièce passive, pion faible, mauvais échange.',
    routine: 'Sans tactique disponible, repère ta pièce la moins active et améliore-la.',
    liens: () => [['Milieu de jeu', L + 'middlegame'], ['Coups calmes', L + 'quietMove']],
  },
  finale: {
    type: 'motif', nom: 'Technique de finale',
    constat: 'Tu perds des demi-points quand il reste peu de pièces.',
    routine: 'En finale, active ton roi dès que possible et compte les courses de pions avant de jouer.',
    liens: elo => (elo < 1000
      ? [['Finales de pions', L + 'pawnEndgame'], ['Bases des finales', 'https://lichess.org/practice']]
      : [['Finales de tours', L + 'rookEndgame'], ['Finales de pions', L + 'pawnEndgame'], ['Lucena et Philidor', 'https://lichess.org/practice']]),
  },
  zeitnot: {
    type: 'contexte', nom: 'Erreurs en manque de temps',
    constat: 'Tu commets ces erreurs avec moins de 10 % de ton temps restant.',
    routine: 'Garde la moitié de ton temps au 20e coup. Si tu hésites entre deux bons coups, joues-en un.',
    liens: () => [['Exercices contre la montre', 'https://lichess.org/storm']],
  },
  precipitation: {
    type: 'contexte', nom: 'Coups joués trop vite',
    constat: 'Tu commets ces erreurs en quelques secondes alors qu’il te reste beaucoup de temps.',
    routine: 'Hors reprise évidente, prends au moins 5 secondes pour chercher la réponse adverse.',
    liens: () => [['Exercices variés, sans chrono', L + 'mix']],
  },
  conversion: {
    type: 'conversion', nom: 'Positions gagnantes non gagnées',
    constat: 'Tu obtiens un avantage décisif, mais la partie n’est pas gagnée.',
    routine: 'Avec un gros avantage, échange les pièces, coupe le contre-jeu et refuse les complications.',
    liens: () => [['Concrétiser un avantage', L + 'advantage'], ['Positions gagnantes', L + 'crushing']],
  },
};
