// Pilotage de Stockfish (UCI) : un groupe de workers qui se partagent une file de positions.
export function lireInfo(ligne) {
  const score = ligne.match(/ score (cp|mate) (-?\d+)/);
  const pv = ligne.match(/ pv (.+)$/);
  if (!score || !pv || / (lower|upper)bound/.test(ligne)) return null;
  return { [score[1]]: Number(score[2]), pv: pv[1].trim().split(/\s+/) };
}

class Moteur {
  constructor(url) {
    this.worker = new Worker(url);
    this.pret = new Promise((ok, ko) => {
      this.worker.onerror = () => ko(new Error('Le moteur Stockfish n’a pas pu démarrer dans ce navigateur.'));
      this.worker.onmessage = e => { if (String(e.data).startsWith('readyok')) ok(); };
    });
    this.worker.postMessage('uci');
    this.worker.postMessage('setoption name Hash value 16');
    this.worker.postMessage('isready');
  }

  async evaluer(fen, profondeur) {
    await this.pret;
    return new Promise((ok, ko) => {
      let derniere = null;
      this.worker.onerror = () => ko(new Error('Le moteur Stockfish s’est arrêté.'));
      this.worker.onmessage = e => {
        const ligne = String(e.data);
        if (ligne.startsWith('info ')) derniere = lireInfo(ligne) || derniere;
        else if (ligne.startsWith('bestmove')) {
          if (derniere) ok(derniere); else ko(new Error('Le moteur n’a pas évalué la position.'));
        }
      };
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${profondeur}`);
    });
  }
}

export class Groupe {
  constructor(url, taille) {
    this.libres = Array.from({ length: taille }, () => new Moteur(url));
    this.tous = [...this.libres];
    this.file = [];
  }

  evaluer(fen, profondeur) {
    return new Promise((ok, ko) => { this.file.push({ fen, profondeur, ok, ko }); this.#avancer(); });
  }

  #avancer() {
    while (this.libres.length && this.file.length) {
      const moteur = this.libres.pop();
      const t = this.file.shift();
      moteur.evaluer(t.fen, t.profondeur).then(t.ok, t.ko).finally(() => { this.libres.push(moteur); this.#avancer(); });
    }
  }

  vider() {
    for (const t of this.file.splice(0)) t.ko(new DOMException('Analyse arrêtée', 'AbortError'));
  }
}
