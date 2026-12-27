import { Chess } from './vendor/chess.js';
import { recupererParties, decouperPGN } from './lib/chesscom.js';
import { Groupe } from './lib/moteur.js';
import { VERSION, lirePartie, analyserPartie, chances, gravite, enFrancais } from './lib/analyse.js';
import { bilan } from './lib/bilan.js';
import { creerPlan, suivreObjectifs, NOMS_JOURS } from './lib/plan.js';
import { exercices, aFaire, noter } from './lib/revision.js';
import { THEMES } from './lib/themes.js';
import { Echiquier } from './lib/echiquier.js';

const $ = (s, r = document) => r.querySelector(s);
const vue = $('#vue');
const ech = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nb = (x, d = 1) => x.toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: d });
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const CADENCES = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Correspondance' };
const PHASES = { ouverture: 'Ouverture', milieu: 'Milieu de jeu', finale: 'Finale' };
const GRAVITES = { gaffe: 'Gaffe', erreur: 'Erreur', imprecision: 'Imprécision' };

/* ---------- Sauvegarde locale ---------- */
const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(`coach:${cle}`)) ?? defaut; } catch { return defaut; } };
const ecrire = (cle, v) => { try { localStorage.setItem(`coach:${cle}`, JSON.stringify(v)); return true; } catch { return false; } };

let profil = null; // { pseudo, parties, plan, suivi }
let sauvegardeOk = true;

function charger(pseudo) {
  const cle = pseudo.toLowerCase();
  const p = lire(`profil:${cle}`, null);
  return { pseudo, parties: (p?.parties || []).filter(x => x.version === VERSION), plan: p?.plan || null, suivi: p?.suivi || {}, reglages: p?.reglages || { minutes: 30, jours: 4 } };
}
function sauver() {
  sauvegardeOk = ecrire(`profil:${profil.pseudo.toLowerCase()}`, profil) && ecrire('dernier', profil.pseudo);
}

/* ---------- Moteur ---------- */
let groupe = null;
function moteur() {
  // Assez de workers pour aller vite, sans bloquer l'ordinateur ni saturer un téléphone.
  return groupe ||= new Groupe('vendor/stockfish-19-lite-single.js', Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)));
}

/* ---------- Navigation ---------- */
const VUES = { bilan: vueBilan, exercices: vueExercices, plan: vuePlan, parties: vueParties };
function aller(nom, arg) {
  $('#onglets').hidden = $('#nouvelle').hidden = false;
  for (const b of document.querySelectorAll('#onglets button')) {
    if (b.dataset.vue === nom) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  document.onkeydown = null;
  vue.innerHTML = '';
  VUES[nom](arg);
  if (!sauvegardeOk) vue.insertAdjacentHTML('afterbegin', '<p class="erreur">Le stockage du navigateur est plein ou bloqué : tes progrès seront perdus à la fermeture de la page.</p>');
  scrollTo(0, 0);
  vue.focus({ preventScroll: true });
}
$('#onglets').onclick = e => { const b = e.target.closest('button'); if (b) aller(b.dataset.vue); };
$('#nouvelle').onclick = () => vueAccueil();

/* ---------- Accueil et analyse ---------- */
function vueAccueil(message = '') {
  document.onkeydown = null;
  $('#onglets').hidden = !profil?.parties.length;
  $('#nouvelle').hidden = true;
  for (const b of document.querySelectorAll('#onglets button')) b.removeAttribute('aria-current');
  vue.innerHTML = `<section class="carte accueil">
    <h2>Trouve ce qui te coûte des points</h2>
    <p>Donne ton pseudo chess.com. Stockfish relit tes parties ici, dans ton navigateur, puis l'application en tire tes faiblesses, des exercices et un programme de 4 semaines.</p>
    <form id="f">
      <label>Pseudo chess.com<input name="pseudo" required autocomplete="off" autocapitalize="none" spellcheck="false" value="${ech(profil?.pseudo || lire('dernier', ''))}"></label>
      <div class="trois">
        <label>Cadence<select name="cadence"><option value="toutes">Toutes</option><option value="rapid">Rapide</option><option value="blitz">Blitz</option><option value="bullet">Bullet</option><option value="daily">Correspondance</option></select></label>
        <label>Parties<select name="nombre"><option>10</option><option selected>20</option><option>40</option><option>80</option></select></label>
        <label>Analyse<select name="profondeur"><option value="10">Rapide</option><option value="13" selected>Normale</option><option value="16">Approfondie</option></select></label>
      </div>
      <details><summary>Importer un fichier PGN à la place</summary>
        <label>Fichier PGN<input type="file" name="pgn" accept=".pgn,.txt"></label>
        <p class="doux petit">Le pseudo ci-dessus doit être celui qui figure dans le fichier.</p></details>
      <button class="fort">Analyser mes parties</button>
      <p class="erreur" role="alert">${ech(message)}</p>
    </form></section>`;
  $('#f').onsubmit = e => { e.preventDefault(); lancer(new FormData(e.target)); };
}

async function lancer(d) {
  const pseudo = d.get('pseudo').trim();
  if (!pseudo) return;
  const nombre = Number(d.get('nombre'));
  const profondeur = Number(d.get('profondeur'));
  const fichier = d.get('pgn');
  const arret = new AbortController();
  $('#onglets').hidden = true;
  vue.innerHTML = `<section class="carte accueil"><h2>Analyse en cours</h2>
    <p id="etat" role="status">Récupération des parties…</p><progress id="barre"></progress>
    <p id="reste" class="doux petit">Garde cet onglet ouvert : les navigateurs ralentissent les onglets cachés.</p>
    <button id="stop">Arrêter</button></section>`;
  $('#stop').onclick = () => { arret.abort(); groupe?.vider(); };

  const ancien = profil;
  const faites = [];
  try {
    const sources = fichier?.size
      ? decouperPGN(await fichier.text()).slice(0, 200)
      : await recupererParties(pseudo, { nombre, cadence: d.get('cadence'), signal: arret.signal, suivi: n => { $('#etat').textContent = `Récupération des parties… ${n} trouvées`; } });
    const lues = [];
    let refus = null;
    for (const s of sources) {
      try { const p = lirePartie(s, pseudo); if (p) lues.push(p); } catch (e) { refus = e; }
    }
    lues.sort((a, b) => b.date - a.date);
    const parties = lues.slice(0, nombre);
    if (!parties.length) throw refus || new Error('Aucune partie exploitable trouvée avec ces réglages.');

    const nouveau = charger(pseudo);
    const cache = new Map(nouveau.parties.filter(p => p.profondeur >= profondeur).map(p => [p.id, p]));
    const total = parties.reduce((n, p) => n + (cache.has(p.id) ? 0 : p.fens.length), 0) || 1;
    let fait = 0;
    const debut = performance.now();
    $('#barre').max = total;
    for (const [i, p] of parties.entries()) {
      arret.signal.throwIfAborted();
      $('#etat').textContent = `Partie ${i + 1} sur ${parties.length}, contre ${p.adversaire}`;
      if (cache.has(p.id)) { faites.push(cache.get(p.id)); continue; }
      const a = await analyserPartie(p, async fen => {
        const r = await moteur().evaluer(fen, profondeur);
        fait += 1;
        const barre = $('#barre');
        if (barre) barre.value = fait;
        if (fait > 100 && fait % 20 === 0 && $('#reste')) {
          const s = (performance.now() - debut) / fait * (total - fait) / 1000;
          $('#reste').textContent = s < 60 ? 'Moins d’une minute restante.' : `Environ ${Math.round(s / 60)} min restantes. Garde cet onglet ouvert.`;
        }
        return r;
      });
      faites.push({ ...a, profondeur });
    }
    terminer(nouveau, faites);
  } catch (e) {
    if (e.name === 'AbortError' && faites.length) return terminer(charger(pseudo), faites); // on garde ce qui est déjà analysé
    profil = ancien;
    if (e.name !== 'AbortError') console.error(e);
    vueAccueil(e.name === 'AbortError' ? 'Analyse arrêtée.' : e.message);
  }
}

function terminer(nouveau, parties) {
  profil = { ...nouveau, parties };
  sauver();
  aller('bilan');
}

/* ---------- Bilan ---------- */
function barre(v, max, classe, texte, titre) {
  return `<div class="barre ${classe}" title="${ech(titre)}"><i style="width:${v / max * 75}%"></i>${texte}</div>`;
}

function vueBilan() {
  const b = bilan(profil.parties);
  const maxPh = Math.max(...b.phases.flatMap(p => [p.moi.perte || 0, p.adv.perte || 0]), 0.1);
  const maxCout = Math.max(...b.faiblesses.map(f => f.cout), 0.1);
  const detail = f => {
    const freq = f.id === 'conversion'
      ? `${Math.round(f.frequence * 100)} % de tes positions gagnantes (${pluriel(f.n, 'partie')})`
      : `${f.n} fois, soit ${nb(f.frequence)} par partie`;
    const comp = f.rapport === null ? '' : f.rapport > 1.2 ? ' Tes adversaires en souffrent moins que toi.' : f.rapport < 0.8 ? ' Tes adversaires en souffrent davantage.' : '';
    return freq + '.' + comp;
  };
  vue.innerHTML = `
  <section class="carte"><h2>${ech(profil.pseudo)}, ${pluriel(b.N, 'partie')} analysée${b.N > 1 ? 's' : ''}</h2>
    <div class="chiffres">
      <div><b>${b.victoires} / ${b.nulles} / ${b.defaites}</b><span class="doux">gagnées / nulles / perdues</span></div>
      <div><b>${nb(b.precision)} %</b><span class="doux">précision (adversaires ${nb(b.precisionAdv)} %)</span></div>
      <div><b>${nb(b.gaffes)}</b><span class="doux">gaffes par partie</span></div>
      ${b.elo ? `<div><b>${b.elo}</b><span class="doux">Elo de la partie la plus récente</span></div>` : ''}
    </div>
    <p class="doux petit">${b.N < 15 ? 'Avec moins de 15 parties, prends ces tendances avec prudence. ' : ''}${Object.keys(b.cadences).length > 1 ? 'Ces parties mélangent plusieurs cadences. ' : ''}La précision est calculée ici et peut différer de celle de chess.com.</p>
  </section>
  <section class="carte"><h2>Tes priorités</h2>
    ${b.faiblesses.length ? `<ol class="priorites">${b.faiblesses.slice(0, 3).map(f => `<li><h3>${THEMES[f.id].nom}</h3>
      <p>${THEMES[f.id].constat} ${detail(f)}</p><p><strong>À faire :</strong> ${THEMES[f.id].routine}</p></li>`).join('')}</ol>
      <div class="rangee"><button class="fort" id="versPlan">${profil.plan ? 'Voir mon plan' : 'Créer mon plan'}</button><button id="versExos">Rejouer mes erreurs</button></div>`
    : '<p>Aucune faiblesse ne se répète dans ces parties. Analyse-en davantage pour en faire apparaître.</p>'}
  </section>
  ${b.faiblesses.length ? `<section class="carte"><h2>Ce que chaque faiblesse te coûte</h2>
    <p class="doux petit">Points de chances de gain perdus par partie, en moyenne. Les erreurs liées au temps et les gains non convertis recoupent les autres lignes : ne les additionne pas.</p>
    <div class="barres">${[...b.faiblesses].sort((x, y) => y.cout - x.cout).map(f => `<span>${THEMES[f.id].nom}</span><div class="piste">${barre(f.cout, maxCout, '', nb(f.cout), `${THEMES[f.id].nom} : ${nb(f.cout)} points par partie, ${f.n} fois`)}</div>`).join('')}</div></section>` : ''}
  <section class="carte"><h2>Par phase de jeu</h2>
    <p class="doux petit">Chances de gain perdues par coup, en points. Plus la barre est courte, mieux c'est.</p>
    <div class="legende"><span>Toi</span><span class="adv">Tes adversaires</span></div>
    <div class="barres">${b.phases.map(p => `<span>${PHASES[p.id]}</span><div class="piste">${p.moi.coups ? ['moi', 'adv'].map(c => barre(p[c].perte || 0, maxPh, c, nb(p[c].perte || 0), `${PHASES[p.id]}, ${c === 'moi' ? 'toi' : 'adversaires'} : ${nb(p[c].perte || 0)} sur ${p[c].coups} coups`)).join('') : '<span class="doux">Aucune partie</span>'}</div>`).join('')}</div>
  </section>
  <section class="carte"><h2>Tes ouvertures</h2>
    <div class="defile"><table><thead><tr><th>Ouverture</th><th>Couleur</th><th class="n">Parties</th><th class="n">Score</th><th class="n">Chances au 10e coup</th></tr></thead>
    <tbody>${b.ouvertures.slice(0, 12).map(o => `<tr><td>${ech(o.nom)}</td><td>${o.couleur === 'w' ? 'Blancs' : 'Noirs'}</td><td class="n">${o.n}</td><td class="n">${nb(o.score, 0)} %</td><td class="n">${nb(o.sortie, 0)} %</td></tr>`).join('')}</tbody></table></div>
  </section>`;
  if ($('#versPlan')) { $('#versPlan').onclick = () => aller('plan'); $('#versExos').onclick = () => aller('exercices'); }
}

/* ---------- Exercices ---------- */
function vueExercices(themeInitial = '') {
  const toutes = exercices(profil.parties);
  if (!toutes.length) { vue.innerHTML = '<section class="carte"><h2>Aucun exercice</h2><p>Aucune erreur nette dans ces parties. Analyse-en davantage pour créer des exercices.</p></section>'; return; }
  const themes = [...new Set(toutes.flatMap(x => [x.motif, x.contexte].filter(Boolean)))];
  vue.innerHTML = `<div class="atelier"><div id="plateau"></div>
    <section class="carte"><div class="rangee"><label style="flex:1">Thème<select id="theme"><option value="">Tous (${toutes.length})</option>${themes.map(t => `<option value="${t}">${THEMES[t].nom} (${toutes.filter(x => x.motif === t || x.contexte === t).length})</option>`).join('')}</select></label></div>
    <p id="compte" class="doux petit"></p><h2 id="consigne"></h2><p id="source" class="doux petit"></p>
    <div id="message" class="message" role="status"></div><div class="rangee" id="actions" style="margin-top:1rem"></div></section></div>`;
  let ex = null, essais = 0, note = false;
  const plateau = new Echiquier($('#plateau'), { surCoup: jouer });
  $('#theme').value = themes.includes(themeInitial) ? themeInitial : '';
  $('#theme').onchange = suivant;

  const file = () => aFaire(toutes.filter(x => { const t = $('#theme').value; return !t || x.motif === t || x.contexte === t; }), profil.suivi);
  const dire = (html, classe = '') => { const m = $('#message'); if (m) { m.className = `message ${classe}`; m.innerHTML = html; } };
  const enregistrer = ok => {
    if (note) return; // seule la première réponse compte pour la révision
    note = true;
    profil.suivi[ex.cle] = noter(profil.suivi[ex.cle], ok);
    sauver();
  };
  const position = (options = {}) => plateau.afficher(ex.fen, { orientation: ex.partie.couleur, ...options });

  function suivant() {
    const f = file();
    const vus = toutes.filter(x => profil.suivi[x.cle]).length;
    $('#compte').textContent = `${pluriel(f.length, 'exercice')} à faire maintenant. ${vus} sur ${toutes.length} déjà travaillés.`;
    if (!f.length) {
      ex = null;
      plateau.afficher(new Chess().fen());
      $('#consigne').textContent = 'C’est tout pour aujourd’hui';
      $('#source').textContent = '';
      $('#actions').innerHTML = '';
      dire('Les exercices réussis reviennent de plus en plus tard, les ratés dès demain.');
      return;
    }
    // On évite de reproposer aussitôt l'exercice qui vient d'être passé.
    ex = f.find(x => x !== ex) || f[0];
    essais = 0; note = false;
    $('#consigne').textContent = `Aux ${ex.partie.couleur === 'w' ? 'Blancs' : 'Noirs'} de jouer\u00a0: trouve mieux`;
    $('#source').textContent = `Ta partie contre ${ex.partie.adversaire}, coup ${Math.floor(ex.i / 2) + 1}.`;
    dire('Dans la partie, ton coup t’a coûté cher. Que faut-il jouer ?');
    $('#actions').innerHTML = '<button id="voir">Voir la solution</button><button id="passer" class="discret">Passer</button>';
    $('#voir').onclick = () => { enregistrer(false); solution('faux', 'Voici la solution.'); };
    $('#passer').onclick = suivant;
    position({ actif: true });
  }

  async function jouer(uci) {
    const courant = ex;
    const jeu = new Chess(ex.fen);
    const m = jeu.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const san = enFrancais(m.san);
    const montrer = marque => plateau.afficher(jeu.fen(), { orientation: ex.partie.couleur, dernier: uci, marques: marque ? { [uci.slice(2, 4)]: marque } : {} });
    montrer();
    let verdict = uci === ex.meilleur || jeu.isCheckmate() ? 'bon' : uci === ex.uci ? 'partie' : null;
    if (!verdict) {
      dire(`Vérification de ${san}…`);
      try {
        const ev = jeu.isGameOver() ? { cp: 0 } : await moteur().evaluer(jeu.fen(), 14);
        const mat = ev.mate !== undefined && ev.mate <= 0;
        if (ex !== courant || !$('#message')) return;
        const perte = ex.avant - (100 - chances(ev));
        verdict = ex.motif === 'mat_manque' && !mat && perte <= 5 ? 'presque' : perte <= 5 ? 'bon' : 'faux';
      } catch (e) {
        if (ex !== courant || !$('#message')) return;
        dire(ech(e.message), 'faux'); position({ actif: true });
        return;
      }
    }
    if (verdict === 'bon') {
      enregistrer(essais === 0);
      montrer('bon');
      solution('bon', uci === ex.meilleur ? `${san}, c’est le meilleur coup.` : `${san} est un bon coup aussi.`, true);
      return;
    }
    if (verdict === 'presque') dire(`${san} gagne aussi, mais il y a un mat forcé. Cherche-le.`);
    else {
      essais += 1;
      enregistrer(false);
      montrer('faux');
      dire(verdict === 'partie' ? `${san} est le coup que tu avais joué. Cherche autre chose.` : `${san} ne suffit pas. Essaie encore.`, 'faux');
    }
    setTimeout(() => { if (ex === courant && $('#voir')) position({ actif: true }); }, 900);
  }

  function solution(classe, intro, garder = false) {
    if (!garder) {
      const jeu = new Chess(ex.fen);
      jeu.move({ from: ex.meilleur.slice(0, 2), to: ex.meilleur.slice(2, 4), promotion: ex.meilleur[4] });
      plateau.afficher(jeu.fen(), { orientation: ex.partie.couleur, dernier: ex.meilleur });
    }
    dire(`<p><strong>${ech(intro)}</strong></p>${explication(ex)}`, classe);
    $('#actions').innerHTML = `<button class="fort" id="suite">Exercice suivant</button>${ex.partie ? '<button id="versPartie">Voir dans la partie</button>' : ''}`;
    $('#suite').onclick = suivant;
    $('#versPartie').onclick = () => aller('parties', { id: ex.partie.id, i: ex.i });
    $('#suite').focus();
  }
  suivant();
}

/** Numérote une variante à partir d'un demi-coup : « 12. Cf3 d5 13. e5 ». */
function variante(sans, i) {
  return sans.map((s, k) => {
    const j = i + k;
    return (j % 2 === 0 ? `${j / 2 + 1}. ` : k === 0 ? `${(j + 1) / 2}… ` : '') + enFrancais(s).replaceAll('-', '\u2011'); // tiret insécable pour O-O
  }).join(' ');
}
function explication(e) {
  return `<p>Meilleure suite : ${ech(variante(e.ligne, e.i))}</p>
    <p>Joué : ${ech(variante([e.san], e.i))}${e.riposte.length ? `, puis ${ech(variante(e.riposte, e.i + 1))}` : ''}</p>
    <p class="petit">${THEMES[e.motif].nom}${e.contexte ? `. ${THEMES[e.contexte].nom}` : ''}. Chances de gain : ${e.avant} % → ${Math.max(0, e.avant - e.perte)} %.</p>`;
}

/* ---------- Plan ---------- */
function vuePlan() {
  const b = bilan(profil.parties);
  const r = profil.reglages;
  const reglages = `<form id="r" class="trois" style="align-items:end">
      <label>Temps par séance<select name="minutes">${[15, 20, 30, 45, 60, 90].map(m => `<option value="${m}" ${m === r.minutes ? 'selected' : ''}>${m} min</option>`).join('')}</select></label>
      <label>Séances par semaine<select name="jours">${[2, 3, 4, 5, 6, 7].map(j => `<option ${j === r.jours ? 'selected' : ''}>${j}</option>`).join('')}</select></label>
      <button class="fort">${profil.plan ? 'Refaire le plan' : 'Créer mon plan'}</button></form>`;
  const p = profil.plan;
  if (!b.faiblesses.length && !p) {
    vue.innerHTML = '<section class="carte"><h2>Pas encore de plan</h2><p>Il faut au moins une faiblesse qui se répète pour construire un plan. Analyse davantage de parties.</p></section>';
    return;
  }
  if (!p) {
    vue.innerHTML = `<section class="carte"><h2>Ton programme de 4 semaines</h2><p>Il visera ${b.faiblesses.slice(0, 3).map(f => `<strong>${THEMES[f.id].nom.toLowerCase()}</strong>`).join(', ')}. Choisis un rythme que tu peux vraiment tenir.</p>${reglages}</section>`;
  } else {
    const suivi = suivreObjectifs(p, profil.parties);
    const val = (o, v) => v === null ? '–' : o.id === 'conversion' ? `${Math.round(v * 100)} %` : nb(v);
    const total = p.semaines.reduce((n, s) => n + s.seances.reduce((m, x) => m + x.blocs.length, 0), 0);
    const semaineEnCours = Math.min(3, Math.floor((Date.now() - p.creeLe) / 604800000));
    vue.innerHTML = `<section class="carte"><h2>Tes objectifs</h2>
      <p class="doux petit">Erreurs par partie, sauf pour les positions gagnantes (part non gagnée). ${suivi.n ? `« Maintenant » porte sur ${pluriel(suivi.n, 'partie')} jouée${suivi.n > 1 ? 's' : ''} depuis le début du plan${suivi.n < 10 ? ', encore trop peu pour conclure' : ''}.` : 'Relance une analyse après quelques parties pour mesurer tes progrès.'}</p>
      <div class="defile"><table><thead><tr><th>Faiblesse</th><th class="n">Au départ</th><th class="n">Maintenant</th><th class="n">Objectif</th></tr></thead><tbody>
      ${suivi.objectifs.map(o => `<tr><td>${THEMES[o.id].nom}</td><td class="n">${val(o, o.depart)}</td><td class="n"><strong>${val(o, o.actuel)}</strong>${o.actuel !== null && o.actuel <= o.cible ? ' ✓ atteint' : ''}</td><td class="n">${val(o, o.cible)}</td></tr>`).join('')}</tbody></table></div>
      <p id="avance"></p><progress id="pa" max="${total}" aria-label="Avancement du plan"></progress></section>
      ${p.semaines.map((s, i) => `<details class="carte semaine" ${i === semaineEnCours ? 'open' : ''}><summary><strong>Semaine ${i + 1} : ${s.titre}</strong></summary>
        ${s.theme ? `<p>${THEMES[s.theme].constat}</p>` : '<p>Tu alternes les thèmes pour vérifier que les réflexes tiennent. Relance une analyse à la fin de la semaine.</p>'}
        <div class="seances">${s.seances.map((x, k) => `<div class="seance"><h4>${NOMS_JOURS[x.jour]}, ${p.minutes} min</h4>${x.blocs.map((c, n) => {
          const cle = `${i}-${k}-${n}`;
          return `<div class="tache ${p.faits[cle] ? 'faite' : ''}"><input type="checkbox" id="t${cle}" data-cle="${cle}" ${p.faits[cle] ? 'checked' : ''}><div><label for="t${cle}" class="txt" style="font-weight:400;display:inline"><strong>${c.minutes} min.</strong> ${ech(c.texte)}</label> ${
            c.type === 'perso' ? `<a href="#" data-exos="${c.theme}">Ouvrir</a>` : c.lien ? `<a href="${c.lien}" target="_blank" rel="noopener">Ouvrir</a>` : ''}</div></div>`;
        }).join('')}</div>`).join('')}</div></details>`).join('')}
      ${b.faiblesses.length ? `<details class="carte"><summary>Changer de rythme ou refaire le plan</summary><p>Un nouveau plan repart de ta dernière analyse et efface les cases cochées.</p>${reglages}</details>` : ''}`;
    const avancer = () => {
      const n = Object.values(p.faits).filter(Boolean).length;
      $('#pa').value = n;
      $('#avance').textContent = `Activités faites : ${n} sur ${total}`;
    };
    avancer();
    vue.querySelectorAll('[data-cle]').forEach(c => { c.onchange = () => {
      if (c.checked) p.faits[c.dataset.cle] = true; else delete p.faits[c.dataset.cle];
      c.closest('.tache').classList.toggle('faite', c.checked);
      sauver(); avancer();
    }; });
    vue.querySelectorAll('[data-exos]').forEach(a => { a.onclick = e => { e.preventDefault(); aller('exercices', a.dataset.exos); }; });
  }
  if ($('#r')) $('#r').onsubmit = e => {
    e.preventDefault();
    const d = new FormData(e.target);
    profil.reglages = { minutes: Number(d.get('minutes')), jours: Number(d.get('jours')) };
    profil.plan = creerPlan(b, profil.reglages);
    sauver();
    aller('plan');
  };
}

/* ---------- Parties ---------- */
function vueParties(cible) {
  if (cible) return vuePartie(cible);
  const res = r => (r === 1 ? 'Gagnée' : r === 0 ? 'Perdue' : 'Nulle');
  vue.innerHTML = `<section class="carte"><h2>Parties analysées</h2><div class="defile"><table><thead><tr><th>Date</th><th>Adversaire</th><th>Couleur</th><th>Cadence</th><th>Résultat</th><th class="n">Précision</th><th class="n">Gaffes</th><th></th></tr></thead><tbody>
    ${profil.parties.map((p, i) => `<tr><td>${p.date ? new Date(p.date).toLocaleDateString('fr-FR') : '–'}</td><td>${ech(p.adversaire)}${p.eloAdv ? ` (${p.eloAdv})` : ''}</td><td>${p.couleur === 'w' ? 'Blancs' : 'Noirs'}</td><td>${CADENCES[p.cadence] || '–'}</td><td>${res(p.resultat)}</td><td class="n">${nb(p.moi.precision)} %</td><td class="n">${p.erreurs.filter(e => gravite(e.perte) === 'gaffe').length}</td><td class="n"><button data-p="${i}">Revoir</button></td></tr>`).join('')}</tbody></table></div></section>`;
  vue.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => aller('parties', { id: profil.parties[b.dataset.p].id }); });
}

function vuePartie({ id, i = -1 }) {
  const p = profil.parties.find(x => x.id === id);
  const jeu = new Chess(p.depart);
  const fens = [p.depart];
  const ucis = p.coups.map(s => { const m = jeu.move(s); fens.push(jeu.fen()); return m.lan; });
  const N = p.coups.length;
  const err = new Map(p.erreurs.map(e => [e.i, e]));
  const y = v => 116 - v * 1.12;
  const x = k => k / N * 600;
  vue.innerHTML = `<div><button class="discret" id="retour">← Toutes les parties</button></div>
  <div class="atelier"><div><div id="plateau"></div><div class="rangee" style="margin-top:.8rem"><button id="debut" aria-label="Début">⏮</button><button id="prec" aria-label="Coup précédent">◀</button><button id="suiv" aria-label="Coup suivant">▶</button><button id="prochaine">Erreur suivante</button></div></div>
  <section class="carte"><h2>Contre ${ech(p.adversaire)}</h2><p class="doux petit">${ech(p.ouverture)}. ${CADENCES[p.cadence] || ''}. ${p.lien ? `<a href="${ech(p.lien)}" target="_blank" rel="noopener">Ouvrir sur chess.com</a>` : ''}</p>
    <h3>Tes chances de gain</h3>
    <div class="courbe"><svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label="Évolution de tes chances de gain">
      <line x1="0" x2="600" y1="${y(50)}" y2="${y(50)}" stroke="var(--trait)" vector-effect="non-scaling-stroke"/>
      <path d="M${p.courbe.map((v, k) => `${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}" fill="none" stroke="var(--serie-1)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <line id="curseur" y1="0" y2="120" stroke="var(--encre)" vector-effect="non-scaling-stroke"/></svg><div class="bulle" hidden></div></div>
    <div id="message" class="message" role="status" style="margin:.8rem 0"></div>
    <div class="coups">${p.coups.map((s, k) => `${k % 2 === 0 ? `<span>${k / 2 + 1}.</span>` : ''}<button data-k="${k + 1}" class="${err.get(k)?.perte >= 10 ? 'marque' : ''}">${enFrancais(s)}</button>`).join('')}</div></section></div>`;
  const plateau = new Echiquier($('#plateau'));
  let k = 0;
  const montrer = n => {
    k = Math.max(0, Math.min(N, n));
    const e = err.get(k - 1);
    plateau.afficher(fens[k], { orientation: p.couleur, dernier: k ? ucis[k - 1] : null, marques: e?.perte >= 10 ? { [e.uci.slice(2, 4)]: 'faux' } : {} });
    $('#curseur').setAttribute('x1', x(k)); $('#curseur').setAttribute('x2', x(k));
    const m = $('#message');
    m.className = `message ${e ? 'faux' : ''}`;
    m.innerHTML = e ? `<p><strong>${GRAVITES[gravite(e.perte)] || 'Imprécision'}</strong></p>${explication(e)}` : `Tes chances de gain : ${p.courbe[k]} %`;
    vue.querySelector('.coups [aria-current]')?.removeAttribute('aria-current');
    const b = vue.querySelector(`.coups [data-k="${k}"]`);
    if (b) { b.setAttribute('aria-current', 'true'); const c = b.parentElement; c.scrollTop = b.offsetTop - c.offsetTop - c.clientHeight / 2; }
  };
  const graves = p.erreurs.filter(e => e.perte >= 10).map(e => e.i + 1);
  $('#prochaine').disabled = !graves.length;
  $('#prochaine').onclick = () => montrer(graves.find(g => g > k) ?? graves[0]);
  $('#retour').onclick = () => aller('parties');
  $('#debut').onclick = () => montrer(0);
  $('#prec').onclick = () => montrer(k - 1);
  $('#suiv').onclick = () => montrer(k + 1);
  $('.coups').onclick = e => { const b = e.target.closest('[data-k]'); if (b) montrer(Number(b.dataset.k)); };
  document.onkeydown = e => { if (e.key === 'ArrowLeft') montrer(k - 1); else if (e.key === 'ArrowRight') montrer(k + 1); };
  const svg = $('.courbe svg');
  const bulle = $('.bulle');
  const pos = e => { const r = svg.getBoundingClientRect(); return Math.max(0, Math.min(N, Math.round((e.clientX - r.left) / r.width * N))); };
  svg.onpointermove = e => {
    const n = pos(e);
    bulle.hidden = false;
    bulle.style.left = `${Math.min(85, Math.max(15, n / N * 100))}%`;
    bulle.textContent = n ? `${variante([p.coups[n - 1]], n - 1)} : ${p.courbe[n]} %` : `Départ : ${p.courbe[0]} %`;
  };
  svg.onpointerleave = () => { bulle.hidden = true; };
  svg.onclick = e => montrer(pos(e));
  montrer(i + 1);
}

/* ---------- Démarrage ---------- */
const dernier = lire('dernier', '');
if (dernier) profil = charger(dernier);
if (profil?.parties.length) aller('bilan'); else vueAccueil();
