import test from 'node:test';
import assert from 'node:assert/strict';
import { chances, lirePartie, analyserPartie, suivreVariante, enFrancais } from '../lib/analyse.js';
import { lireInfo } from '../lib/moteur.js';
import { decouperPGN } from '../lib/chesscom.js';
import { bilan } from '../lib/bilan.js';
import { creerPlan, suivreObjectifs } from '../lib/plan.js';
import { noter, exercices, aFaire } from '../lib/revision.js';

const PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[White "Moi"]
[Black "Rival"]
[Result "0-1"]
[WhiteElo "900"]
[BlackElo "910"]
[TimeControl "600"]
[UTCDate "2026.01.02"]
[UTCTime "10:00:00"]
[ECOUrl "https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-4.d3"]

1. e4 {[%clk 0:09:59]} 1... e5 {[%clk 0:09:58]} 2. Nf3 {[%clk 0:09:50]} 2... Nc6 {[%clk 0:09:50]} 3. Bc4 {[%clk 0:09:40]} 3... Nf6 {[%clk 0:09:40]} 4. d3 {[%clk 0:09:30]} 4... Bc5 {[%clk 0:09:30]} 5. Ng5 {[%clk 0:09:20]} 5... O-O {[%clk 0:09:20]} 6. Qg4 {[%clk 0:00:30]} 6... Nxg4 {[%clk 0:09:00]} 0-1`;

test('lecture du PGN : couleur, résultat, ouverture, horloges', () => {
  const p = lirePartie({ pgn: PGN }, 'moi');
  assert.equal(p.couleur, 'w');
  assert.equal(p.resultat, 0);
  assert.equal(p.ouverture, 'Italian Game');
  assert.equal(p.cadence, 'rapid');
  assert.equal(p.horloges.length, p.coups.length);
  assert.throws(() => lirePartie({ pgn: PGN }, 'autre'), /ne joue pas/);
  assert.equal(decouperPGN(PGN + '\n\n' + PGN).length, 2);
});

test('chances de gain et lecture UCI', () => {
  assert.equal(chances({ cp: 0 }), 50);
  assert.equal(chances({ mate: 3 }), 100);
  assert.equal(chances({ mate: 0 }), 0);
  assert.deepEqual(lireInfo('info depth 9 score cp -31 nodes 5 pv e2e4 e7e5'), { cp: -31, pv: ['e2e4', 'e7e5'] });
  assert.equal(lireInfo('info depth 9 score cp 5 lowerbound pv e2e4'), null);
  assert.equal(enFrancais('Nbxd7+'), 'Cbxd7+');
  assert.equal(enFrancais('O-O'), 'O-O');
});

test('bilan matériel : un échange équilibré vaut zéro', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3';
  assert.equal(suivreVariante(fen, ['e5d4', 'f3d4', 'c6d4', 'd1d4']).materiel, 0);
});

// Moteur factice : tout est égal, sauf après 6.Dg4 où les Noirs prennent la dame.
const faux = p => fen => (fen === p.fens[11] ? { cp: 900, pv: ['f6g4'] } : fen === p.fens[12] ? { cp: -900, pv: ['g5f3'] } : { cp: 0, pv: ['a2a3'] });

async function analyse(date) {
  const p = lirePartie({ pgn: PGN }, 'Moi');
  return { ...(await analyserPartie(p, async f => faux(p)(f))), date: date ?? p.date, id: String(date) };
}

test('la dame donnée est classée « pièce en prise », en manque de temps', async () => {
  const a = await analyse();
  assert.equal(a.erreurs.length, 1);
  assert.equal(a.erreurs[0].san, 'Qg4');
  assert.equal(a.erreurs[0].motif, 'piece_en_prise');
  assert.equal(a.erreurs[0].contexte, 'zeitnot');
  assert.deepEqual(a.erreurs[0].riposte, ['Nxg4']);
  assert.ok(a.courbe.at(-1) < 5);
});

test('le plan vise les faiblesses et respecte le temps demandé', async () => {
  const parties = [await analyse(1), await analyse(2), await analyse(3)];
  const b = bilan(parties);
  assert.equal(b.faiblesses[0].id, 'piece_en_prise');
  for (const minutes of [15, 20, 30, 45, 60, 90]) for (const jours of [2, 3, 4, 5, 6, 7]) {
    const plan = creerPlan(b, { minutes, jours, maintenant: 2 });
    assert.equal(plan.semaines.length, 4);
    for (const s of plan.semaines) {
      assert.equal(s.seances.length, jours);
      for (const x of s.seances) {
        assert.equal(x.blocs.reduce((t, c) => t + c.minutes, 0), minutes);
        assert.ok(x.blocs.every(c => c.minutes >= 5));
      }
    }
    assert.equal(suivreObjectifs(plan, parties).n, 1);
  }
  assert.equal(creerPlan(bilan([]), { minutes: 30, jours: 3 }), null);
});

test('répétition espacée', async () => {
  const liste = exercices([await analyse(1)]);
  assert.equal(liste.length, 1);
  const t = 1e12;
  const e1 = noter(undefined, true, t);
  assert.equal(e1.prochain - t, 86400000);
  assert.equal(aFaire(liste, { [liste[0].cle]: e1 }, t).length, 0);
  assert.equal(aFaire(liste, { [liste[0].cle]: e1 }, t + 86400000).length, 1);
  assert.ok(noter(e1, true, t).prochain > noter(e1, false, t).prochain);
});
