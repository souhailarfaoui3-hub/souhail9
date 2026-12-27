# Coach d'échecs

Analyse tes parties chess.com, repère ce qui te coûte des points et construit un entraînement sur mesure.
Tout se passe dans le navigateur : pas de compte, pas de serveur, rien n'est envoyé ailleurs que la requête à l'API publique de chess.com.

## Lancer

- En ligne : publié avec GitHub Pages, le dossier s'ouvre à l'adresse `…/echecs/`.
- En local, avec Node.js 18 ou plus : `cd echecs && npm start`, puis http://localhost:8080. Ouvrir `index.html` par double-clic ne marche pas.

## Ce que fait l'application

1. **Bilan** : Stockfish évalue chaque position. Chaque erreur est classée par motif (pièce en prise, tactique subie ou manquée, mat, ouverture, plan, finale) et par contexte (manque de temps, précipitation). Les tiens sont comparés à ceux de tes adversaires.
2. **Exercices** : tes propres erreurs à rejouer, en répétition espacée (1, 3, 7, 16 puis 35 jours). Tout coup presque aussi bon que le meilleur est accepté.
3. **Plan** : 4 semaines sur tes 3 faiblesses principales, selon ton temps, avec des objectifs mesurés sur les parties jouées ensuite.
4. **Parties** : relecture coup par coup avec la courbe des chances de gain.

## Règles de calcul

- Chances de gain : courbe de Lichess. Perte de 5, 10 ou 15 points : imprécision, erreur, gaffe.
- Ouverture : 10 premiers coups. Finale : 6 pièces ou moins (hors rois et pions), pour les deux camps réunis.
- Une faiblesse doit apparaître au moins 2 fois. Classement : points perdus par partie, pondérés par l'écart avec les adversaires.
- Les données restent dans le `localStorage` du navigateur : changer d'appareil ou vider le navigateur les efface.

Tests : `npm test`.

## Bibliothèques incluses (`vendor/`)

- chess.js 1.4.0, licence BSD-2-Clause.
- Stockfish.js 19.0.2 (lite, un seul thread), licence GPL-3.0, source : https://github.com/nmrugg/stockfish.js
- Pièces : Cburnett et Rfc1394, CC BY-SA 3.0, via cm-chessboard. Les icônes `icone-*.png` en sont dérivées, sous la même licence.
