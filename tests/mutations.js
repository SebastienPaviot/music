// Vérifie que les tests servent à quelque chose : on réintroduit, une par une, des
// pannes réellement vécues, et on exige que la suite les attrape. La dernière n'a pas été
// vécue : elle prouve que le test d'extinction, suggéré par un lecteur, sert à quelque chose.
// Lancer avec : node tests/mutations.js
const {execFileSync} = require('child_process');
const path = require('path');

const PANNES = [
  ['l export garde branchées toutes les notes finies (plus de 9 minutes pour un morceau de 3)',
   ['if (p.fin + RENDU_MARGE > t) return true;', 'return true;']],

  ['un exemple chanté s ouvre avec sa voix coupée',
   ['if (ctx) refreshGains();        // décoder', '// décoder']],

  ['la démo oublie les nouveaux réglages d effet (plus aucun son au démarrage)',
   ['t.fx = {...FX_NEUTRE, ...(fxDemo[i] || {rev:.22, echo:0, div:3, fb:.35})};',
    't.fx = {...(fxDemo[i] || {rev:.22, echo:0, div:3, fb:.35})};']],

  ['un vieux morceau importé sans réglages d effet',
   ['t.fx = Object.assign({rev:0.2, echo:0, div:3, fb:0.35}, FX_NEUTRE, s.fx || {});',
    't.fx = Object.assign({rev:0.2, echo:0, div:3, fb:0.35}, s.fx || {});']],

  ['le chant démarre avant l origine du temps',
   ['const depart = Math.max(0, tVoy - 0.01);', 'const depart = tVoy - 0.01;']],

  ['les consonnes chantées gardent la durée de la parole (« Noël » s entend « oël »)',
   ['(DICTION[sons[k].c] || [0])[0]', '0']],

  ['les consonnes faibles restent sous la musique',
   ['gain:clamp(but / force(q.a + 0.02, q.z - 0.01), 1, 4)', 'gain:1']],

  ['la résonance de corps normalisée en crête (le son ×7)',
   ['e = Math.sqrt(e);', 'e = 0; for (let i = 0; i < n; i++) e = Math.max(e, Math.abs(d[i]));']],

  ['la duplication du motif perd les nuances',
   ['if (mv.has(cle)) mv.set(nk, mv.get(cle));', '']],

  ['la duplication laisse traîner les notes de l ancien motif',
   ['[...m.keys()].forEach(cle => { if (+cle.split(\'|\')[1] >= ancien){ m.delete(cle); mv.delete(cle); } });', '']],

  ['la frappe ne change plus le niveau du piano',
   ['out.gain.value = 0.5 * v * v;', 'out.gain.value = 0.5;']],

  ['la relecture MIDI se trompe de résolution',
   ['const parPas = division / 4;', 'const parPas = division / 2;']],

  ['le changement d instrument ne transpose plus',
   ['function setInstrument(t, inst){', 'function setInstrument(t, inst){ t.inst = inst; return;']],

  ['le collage oublie les nuances',
   ['poseNote(t, n[0] + \'|\' + st, Math.min(n[2], state.steps - st), n[3]);',
    'poseNote(t, n[0] + \'|\' + st, Math.min(n[2], state.steps - st));']],

  ['la prononciation ignore le dictionnaire',
   ['const connu = motConnu(mot.toLowerCase());', 'const connu = null;']],

  ['la guitare est coupée net au lieu de s éteindre',
   ['g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.16);   // etouffement', '']]
];

let attrapees = 0;
const ratees = [];
PANNES.forEach(([nom, mutation]) => {
  let sortie = '', code = 0;
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'tests.js')],
      {env: {...process.env, DAW_MUTATIONS: JSON.stringify([mutation])}, encoding: 'utf8', stdio: 'pipe'});
  } catch (e){ code = 1; sortie = (e.stdout || '') + (e.stderr || ''); }
  if (code){
    attrapees++;
    const premier = (sortie.match(/✗ (.*)/) || [,'?'])[1];
    console.log('  ✔ ' + nom + '\n      attrapée par : ' + premier);
  } else {
    ratees.push(nom);
    console.log('  ✗ ' + nom + ' — PASSE INAPERÇUE');
  }
});

console.log('\n' + attrapees + '/' + PANNES.length + ' pannes attrapées');
if (ratees.length) process.exit(1);
