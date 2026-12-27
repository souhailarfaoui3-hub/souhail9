// Échiquier interactif : clic-clic, glisser-déposer et clavier.
import { Chess } from '../vendor/chess.js';

const NOMS = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const image = (c, t) => `<svg viewBox="0 0 40 40" aria-hidden="true"><use href="vendor/pieces.svg#${c}${t}"></use></svg>`;

export class Echiquier {
  /** `surCoup(uci)` est appelé quand l'utilisateur joue un coup légal. */
  constructor(hote, { surCoup } = {}) {
    this.surCoup = surCoup;
    this.grille = document.createElement('div');
    this.grille.className = 'echiquier';
    this.choix = document.createElement('div');
    this.choix.className = 'promotion';
    this.choix.hidden = true;
    hote.replaceChildren(this.grille, this.choix);
    this.grille.addEventListener('click', e => {
      const c = e.target.closest('.case');
      if (c && !this.ignorer) this.#toucher(c.dataset.c);
      this.ignorer = false;
    });
    this.grille.addEventListener('pointerdown', e => this.#saisir(e));
  }

  afficher(fen, { orientation = 'w', actif = false, dernier = null, marques = {} } = {}) {
    Object.assign(this, { fen, orientation, actif: actif && Boolean(this.surCoup), dernier, marques, depart: null });
    this.jeu = new Chess(fen);
    this.choix.hidden = true;
    this.#dessiner();
  }

  #dessiner() {
    const focus = this.grille.contains(document.activeElement) ? document.activeElement.dataset.c : null;
    const cibles = this.depart ? this.jeu.moves({ square: this.depart, verbose: true }).map(m => m.to) : [];
    const cols = [...'abcdefgh'];
    const rangs = [...'87654321'];
    if (this.orientation === 'b') { cols.reverse(); rangs.reverse(); }
    this.grille.innerHTML = rangs.flatMap((r, y) => cols.map((c, x) => {
      const nom = c + r;
      const p = this.jeu.get(nom);
      const classes = ['case', (x + y) % 2 && 'f',
        this.dernier && (this.dernier.startsWith(nom) || this.dernier.slice(2, 4) === nom) && 'dernier',
        nom === this.depart && 'choisie', cibles.includes(nom) && 'cible', cibles.includes(nom) && p && 'pleine', this.marques[nom]];
      return `<button type="button" class="${classes.filter(Boolean).join(' ')}" data-c="${nom}" tabindex="${this.actif ? 0 : -1}"
        aria-label="${nom}${p ? `, ${NOMS[p.type]} ${p.color === 'w' ? 'blanc' : 'noir'}` : ''}">${p ? image(p.color, p.type) : ''}${
        y === 7 ? `<small class="c">${c}</small>` : ''}${x === 0 ? `<small class="r">${r}</small>` : ''}</button>`;
    })).join('');
    if (focus) this.grille.querySelector(`[data-c="${focus}"]`)?.focus();
  }

  #amoi(c) { return this.jeu.get(c)?.color === this.jeu.turn(); }

  #toucher(c) {
    if (!this.actif) return;
    if (this.depart && this.depart !== c && this.#jouer(this.depart, c)) return;
    this.depart = this.depart === c || !this.#amoi(c) ? null : c;
    this.#dessiner();
  }

  #jouer(de, vers) {
    const coups = this.jeu.moves({ square: de, verbose: true }).filter(m => m.to === vers);
    if (!coups.length) return false;
    if (!coups[0].promotion) { this.actif = false; this.surCoup(de + vers); return true; }
    this.choix.innerHTML = ['q', 'r', 'b', 'n'].map(t => `<button type="button" data-t="${t}" aria-label="Promouvoir en ${NOMS[t]}">${image(this.jeu.turn(), t)}</button>`).join('');
    this.choix.hidden = false;
    this.choix.onclick = e => {
      const b = e.target.closest('button');
      if (!b || !this.actif) return;
      this.choix.hidden = true;
      this.actif = false;
      this.surCoup(de + vers + b.dataset.t);
    };
    this.choix.firstChild.focus();
    return true;
  }

  #saisir(e) {
    const c = e.target.closest('.case');
    this.ignorer = false;
    if (!this.actif || !c || e.button || !this.#amoi(c.dataset.c)) return;
    const de = c.dataset.c;
    const { clientX: x0, clientY: y0 } = e;
    let glisse = false;
    const bouger = ev => {
      if (!glisse && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!glisse) { glisse = true; this.depart = de; this.#dessiner(); }
      const el = this.grille.querySelector(`[data-c="${de}"]`);
      el.classList.add('glisse');
      el.querySelector('svg').style.transform = `translate(${ev.clientX - x0}px,${ev.clientY - y0}px)`;
    };
    const fin = ev => {
      removeEventListener('pointermove', bouger);
      removeEventListener('pointerup', fin);
      removeEventListener('pointercancel', fin);
      if (!glisse) return;
      this.ignorer = true;
      setTimeout(() => { this.ignorer = false; });
      const vers = ev.type === 'pointerup' && document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.case')?.dataset.c;
      if (vers && vers !== de && this.#jouer(de, vers)) return;
      this.depart = null;
      this.#dessiner();
    };
    addEventListener('pointermove', bouger);
    addEventListener('pointerup', fin);
    addEventListener('pointercancel', fin);
  }
}
