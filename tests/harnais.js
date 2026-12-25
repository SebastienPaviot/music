// Charge le vrai code de daw.html dans Node, avec juste assez de navigateur simulé
// pour que tout s'exécute. Aucun test ne doit dupliquer la logique de l'application :
// on teste le code tel qu'il tourne dans le navigateur.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RACINE = path.join(__dirname, '..');

/* ------------------------------ faux DOM ------------------------------ */
function elementFactice(tag = 'div'){
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    style: {setProperty(){}, removeProperty(){}},
    classList: {
      _s: new Set(),
      add(...c){ c.forEach(x => this._s.add(x)); },
      remove(...c){ c.forEach(x => this._s.delete(x)); },
      toggle(c, f){ f === undefined ? (this._s.has(c) ? this._s.delete(c) : this._s.add(c)) : (f ? this._s.add(c) : this._s.delete(c)); },
      contains(c){ return this._s.has(c); }
    },
    dataset: {}, children: [], options: [], value: '', textContent: '', hidden: false,
    checked: false, disabled: false, files: [],
    addEventListener(){}, removeEventListener(){}, dispatchEvent(){ return true; },
    appendChild(n){ this.children.push(n); return n; },
    insertBefore(n){ this.children.push(n); return n; },
    removeChild(){}, remove(){}, click(){}, focus(){}, blur(){},
    setPointerCapture(){}, releasePointerCapture(){},
    closest(){ return null; },
    querySelector(){ return elementFactice(); },
    querySelectorAll(){ return []; },
    getBoundingClientRect(){ return {left:0, top:0, right:0, bottom:0, width:0, height:0}; },
    getAttribute(){ return null; }, setAttribute(){},
    clientWidth: 1200, clientHeight: 400, scrollLeft: 0, scrollWidth: 1200,
    get innerHTML(){ return ''; },
    set innerHTML(v){ this.children = []; }
  };
  return el;
}

function fauxDocument(){
  const parId = new Map();
  return {
    getElementById(id){
      if (!parId.has(id)) parId.set(id, elementFactice());
      return parId.get(id);
    },
    createElement: elementFactice,
    querySelector(){ return elementFactice(); },
    querySelectorAll(){ return []; },
    addEventListener(){}, removeEventListener(){},
    head: elementFactice(), body: elementFactice(), title: '',
    visibilityState: 'visible', hasFocus(){ return true; }
  };
}

/* --------------------------- faux Web Audio --------------------------- */
// On enregistre tout ce qui est programmé : c'est ce que les tests inspectent.
function fauxContexte(journal, sampleRate = 48000){
  // Un paramètre retient tout ce qu'on lui demande, et le plus haut niveau atteint :
  // c'est ce qui permet de mesurer « ce coup-là sonne-t-il plus fort que celui-ci ».
  const param = (nom, valeur = 0) => ({
    _v: valeur, _haut: valeur, _touche: false, _suite: [],
    get value(){ return this._v; },
    set value(v){ this._v = v; this._note('valeur', v, 0); },
    _note(type, v, t, tau){
      this._haut = this._touche ? Math.max(this._haut, v) : v;   // la valeur de départ ne compte pas
      this._touche = true;
      journal.params.push({nom, type, v, t});
      this._suite.push({type, v, t, tau});
    },
    plusHaut(){ return this._touche ? this._haut : this._v; },
    // Valeur à l'instant t, en suivant les rampes comme le ferait un vrai AudioParam.
    valeurA(t){
      let v = valeur, t0 = 0, cible = null;
      const ici = x => cible ? cible.v + (v - cible.v) * Math.exp(-(x - t0) / cible.tau) : v;
      for (const e of [...this._suite].sort((a, b) => a.t - b.t)){
        if (e.t > t){
          const part = (t - t0) / (e.t - t0);
          if (e.type === 'lin') return v + (e.v - v) * part;
          if (e.type === 'exp') return v * Math.pow(e.v / v, part);
          break;
        }
        if (e.type === 'cible'){ v = ici(e.t); cible = e; }
        else { v = e.v; cible = null; }
        t0 = e.t;
      }
      return ici(t);
    },
    setValueAtTime(v, t){ this._note('set', v, t); return this; },
    linearRampToValueAtTime(v, t){ this._note('lin', v, t); return this; },
    exponentialRampToValueAtTime(v, t){ this._note('exp', v, t); return this; },
    setTargetAtTime(v, t, tau){ this._note('cible', v, t, tau); return this; },
    cancelScheduledValues(){ return this; }
  });
  const noeud = (type, extra = {}) => {
    const id = ++journal.compteur;
    const n = Object.assign({
      type: '', numberOfInputs: 1, __id: id, __type: type,
      connect(cible){
        journal.liens.push({de: id, vers: cible && cible.__id});
        journal.connexions++;
        return cible;
      },
      disconnect(){ journal.debranches.push({id, a: ctx.currentTime}); },
      start(t = 0, offset){ journal.departs.push({type, t, offset, id, a: ctx.currentTime}); },
      stop(t){ journal.arrets.push({type, t, id}); }
    }, extra);
    if (type === 'gain') journal.gains.set(id, n.gain);   // seuls les gains atténuent
    return n;
  };
  const ctx = {
    sampleRate, currentTime: 0, state: 'running',
    destination: noeud('destination'),
    createGain: () => noeud('gain', {gain: param('gain', 1)}),
    createOscillator: () => noeud('osc', {frequency: param('frequency', 440), detune: param('detune', 0)}),
    createBiquadFilter: () => noeud('filtre', {frequency: param('frequency', 350), Q: param('Q', 1), gain: param('gain', 0)}),
    createBufferSource: () => noeud('source', {buffer: null, playbackRate: param('playbackRate', 1), loop: false}),
    createConvolver: () => noeud('convolveur', {buffer: null, normalize: true}),
    createDelay: () => noeud('delai', {delayTime: param('delayTime', 0)}),
    createWaveShaper: () => noeud('shaper', {curve: null, oversample: 'none'}),
    createStereoPanner: () => noeud('pan', {pan: param('pan', 0)}),
    createDynamicsCompressor: () => noeud('compresseur', {
      threshold: param('threshold', -24), knee: param('knee', 30), ratio: param('ratio', 12),
      attack: param('attack', 0.003), release: param('release', 0.25)}),
    createAnalyser: () => noeud('analyseur', {fftSize: 2048, frequencyBinCount: 1024,
      getFloatTimeDomainData(){}, getFloatFrequencyData(){}}),
    createMediaStreamDestination: () => noeud('flux', {stream: {}}),
    createMediaStreamSource: () => noeud('entree'),
    createBuffer(canaux, longueur, sr){
      const données = Array.from({length: canaux}, () => new Float32Array(longueur));
      return {numberOfChannels: canaux, length: longueur, sampleRate: sr || sampleRate,
              duration: longueur / (sr || sampleRate), getChannelData: c => données[c]};
    },
    decodeAudioData(){ return Promise.reject(new Error('pas de décodage hors navigateur')); },
    resume(){ return Promise.resolve(); },
    suspend(){ return Promise.resolve(); },
    startRendering(){ return Promise.resolve(this.createBuffer(2, 1024, sampleRate)); },
    close(){ return Promise.resolve(); }
  };
  return ctx;
}

/* ------------------------------ chargement ---------------------------- */
// mutations : couples [texte cherché, remplacement] appliqués au code avant exécution.
// Sert à vérifier que les tests attrapent bien une régression — voir tests/mutations.js.
function charger({avecLexique = true, avecExemples = true, mutations} = {}){
  const html = fs.readFileSync(path.join(RACINE, 'daw.html'), 'utf8');
  let script = html.split('<script>')[1].split('</script>')[0];
  const changements = mutations || JSON.parse(process.env.DAW_MUTATIONS || '[]');
  changements.forEach(([cherche, par]) => {
    if (!script.includes(cherche)) throw new Error('mutation introuvable : ' + cherche);
    script = script.replace(cherche, par);
  });

  const journal = {departs: [], arrets: [], debranches: [], params: [], liens: [], gains: new Map(),
                   connexions: 0, compteur: 0,
                   vider(){ this.departs.length = 0; this.arrets.length = 0; this.debranches.length = 0;
                            this.params.length = 0; this.liens.length = 0; this.gains.clear(); }};
  const stockage = new Map();

  const bac = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame(){ return 0; },            // pas d'animation dans les tests
    cancelAnimationFrame(){},
    performance: {now: () => Date.now()},
    TextEncoder, TextDecoder, URL, URLSearchParams, Blob,
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    Math, Date, JSON, Map, Set, Promise, Float32Array, Int16Array, Uint8Array,
    BigInt64Array, BigInt, ArrayBuffer, DataView, Error, RangeError,
    document: fauxDocument(),
    navigator: {mediaDevices: undefined},
    location: {href: 'http://test/daw.html', search: '', origin: 'http://test'},
    localStorage: {
      getItem: k => (stockage.has(k) ? stockage.get(k) : null),
      setItem: (k, v) => stockage.set(k, String(v)),
      removeItem: k => stockage.delete(k),
      clear: () => stockage.clear()
    },
    __journal: journal,
    __fauxContexte: sr => fauxContexte(journal, sr),
    // Niveau qui arrive de chaque source jusqu'à un nœud donné : on suit les branchements
    // enregistrés et on multiplie les gains rencontrés. C'est notre oreille de test.
    // `lire` dit quelle valeur du gain compter : la plus haute, ou celle d'un instant.
    __niveauDe: (depart, cible, lire) => {
      const sortants = new Map();
      journal.liens.forEach(l => {
        if (!sortants.has(l.de)) sortants.set(l.de, []);
        sortants.get(l.de).push(l.vers);
      });
      const vu = new Map();
      const depuis = (id, prof) => {
        if (id === cible.__id) return 1;
        if (prof > 40) return 0;
        if (vu.has(id)) return vu.get(id);
        vu.set(id, 0);                                   // coupe les boucles (échos)
        let mieux = 0;
        (sortants.get(id) || []).forEach(v => { mieux = Math.max(mieux, depuis(v, prof + 1)); });
        const g = journal.gains.get(id);
        const r = mieux * (g ? lire(g) : 1);
        vu.set(id, r);
        return r;
      };
      return depuis(depart, 0);
    },
    __niveauVers: cible => Math.max(0, ...journal.departs.map(d =>
      bac.__niveauDe(d.id, cible, g => g.plusHaut()))),
    // Pour chaque source démarrée : est-elle arrêtée, quel est son niveau le plus haut, et
    // quel niveau lui reste-t-il à l'instant de l'arrêt (proche de 0, sinon la coupure claque) ?
    __finsVers: cible => journal.departs.map(d => {
      const arret = journal.arrets.find(a => a.id === d.id);
      const pic = bac.__niveauDe(d.id, cible, g => g.plusHaut());
      const fin = arret ? bac.__niveauDe(d.id, cible, g => g.valeurA(arret.t)) : pic;
      return {arretee: !!arret, pic, fin};
    })
  };
  bac.window = bac;
  bac.addEventListener = () => {};        // écouteurs posés sur window
  bac.removeEventListener = () => {};
  bac.matchMedia = () => ({matches: false, addEventListener(){}});
  bac.AudioContext = function(){ return fauxContexte(journal); };
  bac.OfflineAudioContext = function(canaux, longueur, sr){
    const c = fauxContexte(journal, sr);
    c.length = longueur;
    // Le temps avance de pause en pause, comme dans un vrai rendu : à chaque suspend(t),
    // on attend que l'application ait repris la main avant de continuer.
    const pauses = [];
    let reprendre = null;
    c.suspend = t => new Promise(r => pauses.push({t, r}));
    c.resume = () => { if (reprendre) reprendre(); return Promise.resolve(); };
    c.startRendering = async () => {
      while (pauses.length){
        pauses.sort((x, y) => x.t - y.t);
        const p = pauses.shift();
        c.currentTime = p.t;
        const reprise = new Promise(r => { reprendre = r; });
        p.r();
        await reprise;
      }
      c.currentTime = longueur / sr;
      return c.createBuffer(canaux, 1024, sr);
    };
    if (bac.__sansPause) delete c.suspend;           // Firefox ne sait pas suspendre un rendu
    return c;
  };

  const contexte = vm.createContext(bac);

  if (avecLexique && fs.existsSync(path.join(RACINE, 'lexique.js')))
    vm.runInContext(fs.readFileSync(path.join(RACINE, 'lexique.js'), 'utf8'), contexte);
  if (avecExemples && fs.existsSync(path.join(RACINE, 'exemples.js')))
    vm.runInContext(fs.readFileSync(path.join(RACINE, 'exemples.js'), 'utf8'), contexte);
  if (avecExemples && fs.existsSync(path.join(RACINE, 'exemple-noel.js')))
    vm.runInContext(fs.readFileSync(path.join(RACINE, 'exemple-noel.js'), 'utf8'), contexte);

  vm.runInContext(script, contexte, {filename: 'daw.html'});

  // Les const/let du script vivent dans l'environnement lexical du contexte, pas sur l'objet
  // global : on y accède en évaluant du code dans ce même contexte, comme depuis une console.
  const ev = code => vm.runInContext(code, contexte);
  return {contexte, ev, journal,
          get: nom => ev(nom),
          appel: (nom, ...args) => {
            contexte.__args = args;
            return ev(nom + '(...__args)');
          }};
}

module.exports = {charger, RACINE};
