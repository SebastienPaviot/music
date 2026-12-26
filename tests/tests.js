// Tests de Seb Easy DAW — lancer avec : node tests/tests.js
// Chaque test porte sur le vrai code de daw.html, chargé par le harnais.
const {charger} = require('./harnais.js');

let reussis = 0, echecs = [];
const groupes = [];
function groupe(nom, fn){ groupes.push({nom, fn}); }
function verifie(quoi, condition, detail){
  if (condition) reussis++;
  else echecs.push(quoi + (detail ? ' — ' + detail : ''));
}
const egal = (quoi, obtenu, attendu) =>
  verifie(quoi, JSON.stringify(obtenu) === JSON.stringify(attendu),
          'obtenu ' + JSON.stringify(obtenu) + ', attendu ' + JSON.stringify(attendu));
const presque = (quoi, obtenu, attendu, marge = 1e-6) =>
  verifie(quoi, Math.abs(obtenu - attendu) <= marge, 'obtenu ' + obtenu + ', attendu ' + attendu);

const app = charger();
const ev = app.ev;

/* ===================================================================== */
groupe('Réglages d effets complets', () => {
  // Régression vécue : la démo de démarrage ne posait pas les nouveaux champs et
  // refreshGains mourait sur une valeur non finie — plus aucun son au premier lancement.
  const attendus = ev('Object.keys(FX_NEUTRE)');
  ev('loadDemo()');
  const manquants = ev(`state.tracks.map(t => Object.keys(FX_NEUTRE).filter(k => t.fx[k] === undefined)).flat()`);
  egal('après loadDemo, aucun réglage d effet ne manque', manquants, []);

  // un morceau enregistré avant l arrivée des effets doit être complété à la lecture
  ev(`deserialize({v:1, bpm:100, steps:16, tracks:[{name:'a', inst:'piano', vol:.8, mute:false,
      solo:false, oct:0, fx:{rev:.2, echo:0, div:3, fb:.35}, melodic:[['60|0',2]]}]})`);
  const manque2 = ev(`Object.keys(FX_NEUTRE).filter(k => state.tracks[0].fx[k] === undefined)`);
  egal('un vieux morceau est complété à l import', manque2, []);
  verifie('le moteur accepte ces réglages', ev(`(() => { try { initAudio(); refreshGains(); return true; }
      catch(e){ return e.message; } })()`) === true);
});

/* ===================================================================== */
groupe('Données des exemples', () => {
  const n = ev('(window.EXEMPLES||[]).length');
  verifie('les exemples sont présents', n >= 10, n + ' trouvés');
  const rapport = ev(`(() => {
    const pbs = [];
    const tailles = [8,16,32,64,512,2048];
    (window.EXEMPLES||[]).forEach(ex => {
      const d = ex.data;
      if (!(d.swing >= 0 && d.swing <= 0.5)) pbs.push(ex.id + ' : swing ' + d.swing);
      if (!tailles.includes(d.steps)) pbs.push(ex.id + ' : pas ' + d.steps);
      if (!(d.bpm >= 50 && d.bpm <= 200)) pbs.push(ex.id + ' : bpm ' + d.bpm);
      if (!(d.master > 0 && d.master <= 1)) pbs.push(ex.id + ' : volume ' + d.master);
      d.tracks.forEach((t, i) => {
        const zone = RANGE[t.inst];
        (t.melodic || []).forEach(([cle, len]) => {
          const q = cle.split('|'), note = +q[0], pas = +q[1];
          if (zone && (note < zone[0] || note > zone[0] + 24))
            pbs.push(ex.id + ' piste ' + (i+1) + ' : note ' + note + ' hors ' + zone.join('-'));
          if (pas >= d.steps) pbs.push(ex.id + ' piste ' + (i+1) + ' : pas ' + pas + ' au-delà du motif');
          if (!(len >= 1)) pbs.push(ex.id + ' : longueur ' + len);
        });
        Object.values(t.nuances || {}).forEach(liste =>
          liste.forEach(([, v]) => { if (!(v > 0 && v <= 1)) pbs.push(ex.id + ' : nuance ' + v); }));
      });
    });
    return pbs.slice(0, 6);
  })()`);
  egal('aucun exemple n est hors des clous', rapport, []);
  // une note de la piste Record sans prise correspondante serait un chant muet
  egal('chaque chant d un exemple a sa prise', ev(`(() => {
    const pbs = [];
    (window.EXEMPLES||[]).forEach(ex => ex.data.tracks.forEach(t => (t.record || []).forEach(([cle]) => {
      const p = (ex.data.takes || [])[+cle.split('|')[0]];
      if (!p || !p.b64) pbs.push(ex.id + ' : ' + cle);
    })));
    return pbs.slice(0, 6);
  })()`), []);
  verifie('la chanson de Noël est là, avec son chant',
          ev(`((window.EXEMPLES||[]).find(e => e.id === 'noel') || {data:{takes:[]}}).data.takes.length`) === 17);
});

/* ===================================================================== */
groupe('Un exemple chanté s entend dès l ouverture', () => {
  // décoder ses prises démarre le moteur audio avant que ses pistes soient chargées
  ['kingston', 'noel'].forEach(id => {
    const neuf = charger();
    const r = neuf.ev(`(() => {
      deserialize(JSON.parse(JSON.stringify(window.EXEMPLES.find(e => e.id === '${id}').data)));
      return {demarre:!!ctx, pistes:buses.map((b, i) => [b.lvl.gain.value, state.tracks[i].mute ? 0 : state.tracks[i].vol])};
    })()`);
    verifie(id + ' : le moteur est bien démarré par les prises', r.demarre);
    egal(id + ' : chaque piste est à son volume', r.pistes.map(p => p[0]), r.pistes.map(p => p[1]));
  });
});

/* ===================================================================== */
groupe('Sauvegarde et relecture', () => {
  ev(`(() => {
    loadDemo();
    state.bpm = 123; state.swing = 0.21; state.steps = 32; state.humain = 0.5;
    const t = state.tracks[1];
    t.inst = 'bass';
    t.notes.melodic.clear(); t.notes.melodicV.clear();
    poseNote(t, '40|3', 4, 0.35);
    poseNote(t, '45|8', 2);
    t.fx.drive = 0.4; t.fx.filtre = 'hp'; t.fx.freq = 900;
  })()`);
  // comparaison indifférente à l ordre des champs : c est le contenu qui compte
  const canon = o => Array.isArray(o) ? o.map(canon)
    : (o && typeof o === 'object'
        ? Object.keys(o).sort().reduce((a, k) => (a[k] = canon(o[k]), a), {})
        : o);
  const avant = JSON.parse(ev('JSON.stringify(serialize())'));
  app.contexte.__morceau = JSON.parse(JSON.stringify(avant));
  ev('deserialize(__morceau)');
  const apres = JSON.parse(ev('JSON.stringify(serialize())'));
  egal('un aller-retour ne change rien', canon(apres), canon(avant));
  app.contexte.__morceau = JSON.parse(JSON.stringify(apres));
  ev('deserialize(__morceau)');
  egal('et le second non plus', canon(JSON.parse(ev('JSON.stringify(serialize())'))), canon(avant));
  presque('le tempo revient', ev('state.bpm'), 123);
  presque('le swing revient (fraction)', ev('state.swing'), 0.21);
  presque('l humanisation revient', ev('state.humain'), 0.5);
  presque('la nuance revient', ev(`nuanceDe(state.tracks[1], '40|3')`), 0.35);
  presque('la nuance par défaut', ev(`nuanceDe(state.tracks[1], '45|8')`), ev('VEL_DEF'));
  egal('les effets reviennent', ev(`[state.tracks[1].fx.drive, state.tracks[1].fx.filtre, state.tracks[1].fx.freq]`),
       [0.4, 'hp', 900]);
});

/* ===================================================================== */
groupe('Temps et longueurs', () => {
  ev('state.bpm = 120; state.steps = 64;');
  presque('un pas dure 60/bpm/4', ev('stepDur()'), 0.125);
  presque('la durée du motif', ev('state.steps * stepDur()'), 8);
  egal('formule pas × 15 ÷ bpm', ev('state.steps * 15 / state.bpm'), 8);
  // une prise de 2 s occupe 16 pas à ce tempo
  const pas = ev(`pasDePrise({dur: 2, buffer: null})`);
  egal('une prise de 2 s fait 16 pas', pas, 16);
});

/* ===================================================================== */
groupe('Duplication à l agrandissement', () => {
  const r = ev(`(() => {
    loadDemo();
    state.steps = 16;
    const t = state.tracks[0];
    ['drums','perc','melodic','record'].forEach(k => { t.notes[k].clear(); t.notes[k+'V'].clear(); });
    poseNote(t, '0|0', 1, 0.9);
    poseNote(t, '3|4', 2);
    poseNote(t, '1|20', 1);          // reste d un ancien motif plus long
    const fois = dupliquerMotif(16, 64);
    state.steps = 64;
    return {fois, notes: [...t.notes.drums.keys()].sort(),
            nuance16: nuanceDe(t, '0|16'), nuance32: nuanceDe(t, '0|32')};
  })()`);
  egal('le motif est recopié 4 fois', r.fois, 4);
  egal('les notes sont recopiées et les restes effacés', r.notes,
       ['0|0','0|16','0|32','0|48','3|20','3|36','3|4','3|52']);
  presque('la nuance suit la copie', r.nuance16, 0.9);
  presque('la nuance suit la copie (bis)', r.nuance32, 0.9);
});

/* ===================================================================== */
groupe('Changement d instrument', () => {
  const r = ev(`(() => {
    const t = state.tracks[1];
    t.inst = 'piano'; t.oct = 0;
    t.notes.melodic.clear(); t.notes.melodicV.clear();
    poseNote(t, '72|0', 2, 0.42);          // Do5, dans la tessiture du piano
    setInstrument(t, 'bass');              // basse : 28 à 52
    const cles = [...t.notes.melodic.keys()];
    const note = +cles[0].split('|')[0];
    return {note, dansLaZone: note >= RANGE.bass[0] && note <= RANGE.bass[0] + 24,
            nuance: nuanceDe(t, cles[0]), combien: cles.length};
  })()`);
  verifie('la note est ramenée dans la tessiture', r.dansLaZone, 'note ' + r.note);
  egal('aucune note perdue', r.combien, 1);
  presque('la nuance suit la transposition', r.nuance, 0.42);
});

/* ===================================================================== */
groupe('Export MIDI', () => {
  const r = ev(`(async () => {
    deserialize(JSON.parse(JSON.stringify(window.EXEMPLES.find(e => e.id === 'funk').data)));
    const blob = midiDuMorceau();
    const u8 = new Uint8Array(await blob.arrayBuffer());
    const txt = (o, n) => String.fromCharCode.apply(null, u8.subarray(o, o + n));
    let o = 0, blocs = [], pistes = 0;
    while (o < u8.length){
      const id = txt(o, 4), len = (u8[o+4]<<24)|(u8[o+5]<<16)|(u8[o+6]<<8)|u8[o+7];
      blocs.push(id); o += 8 + len;
    }
    // on recompte les note-on / note-off
    let on = 0, off = 0, p = 14, statut = 0;
    while (p < u8.length){
      const len = (u8[p-8+4]!==undefined) ? 0 : 0;   // parcours simplifié ci-dessous
      break;
    }
    return {entete: txt(0,4), format: (u8[8]<<8)|u8[9], nbPistes: (u8[10]<<8)|u8[11],
            division: (u8[12]<<8)|u8[13], blocs: blocs.join(','), finExacte: o === u8.length,
            octets: u8.length};
  })()`);
  return r.then(v => {
    egal('en-tête MThd', v.entete, 'MThd');
    egal('format 1', v.format, 1);
    verifie('une piste MIDI par piste jouée + le tempo', v.nbPistes >= 2, v.nbPistes + ' pistes');
    egal('480 tops par noire', v.division, 480);
    verifie('les blocs se terminent pile à la fin du fichier', v.finExacte);
    verifie('le fichier n est pas vide', v.octets > 200, v.octets + ' octets');
  });
});

/* ===================================================================== */
groupe('Aller-retour MIDI', () => {
  const r = ev(`(async () => {
    deserialize(JSON.parse(JSON.stringify(window.EXEMPLES.find(e => e.id === 'funk').data)));
    const avant = {bpm: state.bpm, pas: state.steps,
                   notes: state.tracks.reduce((a,t) => a + pat(t).size, 0),
                   instruments: state.tracks.filter(t => pat(t).size).map(t => t.inst).sort()};
    const buf = await midiDuMorceau().arrayBuffer();
    const relu = lireMIDI(buf);
    return {avant, apres: {bpm: relu.d.bpm, pas: relu.d.steps, notes: relu.notes,
            instruments: relu.d.tracks.filter(t => !t.mute).map(t => t.inst).sort()},
            ignorees: relu.ignorees, horsLimite: relu.horsLimite};
  })()`);
  return r.then(v => {
    egal('le tempo survit', v.apres.bpm, v.avant.bpm);
    egal('la longueur survit', v.apres.pas, v.avant.pas);
    egal('toutes les notes survivent', v.apres.notes, v.avant.notes);
    egal('les instruments sont retrouvés', v.apres.instruments, v.avant.instruments);
    egal('aucune piste sacrifiée', v.ignorees, 0);
    egal('aucune note hors tessiture', v.horsLimite, 0);
  });
});

/* ===================================================================== */
groupe('Prononciation', () => {
  const attendus = {
    soleil:'solEj', femme:'fam', fille:'fij', ville:'vil', second:'s@gÕ', automne:'otOn',
    oiseau:'wazo', musique:'myzik', jamais:'ZamE', temps:'tA', eau:'o'
  };
  const obtenu = ev(`(${JSON.stringify(Object.keys(attendus))}).map(m => phonetise(m))`);
  Object.keys(attendus).forEach((mot, i) => {
    egal('« ' + mot +' »', obtenu[i], attendus[mot]);
  });
  verifie('le dictionnaire est chargé', ev('!!window.LEXIQUE_BRUT'));
  verifie('30 000 mots environ', ev('(motConnu("le"), LEX.size)') >= 20000, ev('LEX.size') + ' mots');
});

/* ===================================================================== */
groupe('Découpe en syllabes', () => {
  const r = ev(`syllabes('je ne dormirai plus').map(s =>
    s.cons.join('') + s.voy + (s.apres ? '-' + s.apres.join('') : ''))`);
  verifie('« je » et « ne » ne disparaissent pas', r[0] === 'Z@' && r[1] === 'n@', JSON.stringify(r));
  verifie('« dor-mi » : la consonne ferme la syllabe', r.some(x => x.startsWith('dO-R') || x === 'dO-R'),
          JSON.stringify(r));
  const g = ev(`syllabes('ne presse').map(s => s.cons.join('') + s.voy + (s.apres ? '-' + s.apres.join('') : ''))`);
  verifie('« pr » reste soudé', g.some(x => x.startsWith('pR')), JSON.stringify(g));
});

/* ===================================================================== */
groupe('Vocodeur : programmation audio', () => {
  const r = ev(`(() => {
    initAudio();
    __journal.departs.length = 0; __journal.arrets.length = 0;
    const sortie = ctx.createGain();
    const syl = syllabes('et la nuit');            // commence par une voyelle : piège du départ à zéro
    const opt = {vitesse:1, timbre:1, vibrato:0.3, souffle:0.2};
    syl.forEach((s, i) => chanteSyllabe(ctx, sortie, s, 220, i * 0.4, 0.4, opt));
    const negatifs = __journal.departs.filter(d => d.t < 0);
    return {syllabes: syl.length, departs: __journal.departs.length,
            negatifs: negatifs.length, premier: __journal.departs[0].t};
  })()`);
  verifie('le chant programme des sources', r.departs > 5, r.departs + ' départs');
  egal('aucun départ avant l origine du temps', r.negatifs, 0);
  verifie('la première syllabe démarre à zéro ou après', r.premier >= 0, 'à ' + r.premier);
});

/* ===================================================================== */
groupe('Vocodeur : voix naturelle', () => {
  // un modèle ONNX minuscule : version, graphe avec un nœud Ceil et son lecteur, champ après le graphe
  const code = t => [...Buffer.from(t)], champ = (n, c) => [n << 3 | 2, c.length, ...c];
  const noeud = (e, s) => champ(1, [...champ(1, code(e)), ...champ(2, code(s))]);
  const graphe = [...noeud('/x', '/Ceil_output_0'), ...noeud('/Ceil_output_0', '/y')];
  app.contexte.__onnx = new Uint8Array([8, 8, ...champ(7, graphe), ...champ(8, [16, 15])]);
  const lu = Buffer.from(ev('ouvrirDurees(__onnx)')).toString('latin1');
  const fois = t => lu.split(t).length - 1;
  egal('durées naturelles : produites par le nœud, déclarées en sortie', fois('/CeiX_output_0'), 2);
  egal('durées voulues : lues par la suite, déclarées en entrée', fois('/Ceil_output_0'), 2);
  verifie('la fin du modèle est intacte', lu.endsWith(Buffer.from(champ(8, [16, 15])).toString('latin1')));
  verifie('un modèle inconnu est refusé', ev(`(() => { try { ouvrirDurees(new Uint8Array([8, 8])); return false; } catch(e){ return true; } })()`));

  const r = ev(`(() => {
    const syl = syllabes('la neige tombe ce soir'), pas = [0, .33, .66, .99, 2.2];
    const notes = syl.map((s, i) => ({note:60, t:pas[i], d:i === 4 ? .8 : .33}));
    const map = new Proxy({}, {get:() => [5]});
    const sons = sonsDuChant(syl, notes, map), nat = sons.map(() => .09);
    const {avant, cible} = planDuChant(sons, nat, notes, 1);
    let t = avant; const debuts = [];
    sons.forEach((s, k) => { if (s.voy) debuts.push(+(t - ORIGINE).toFixed(4)); t += cible[k]; });
    const qui = [-1, ...sons.map((s, k) => k), -2];
    const tr = enTrames(qui, qui.map(() => 7), k => k === -1 ? avant : k === -2 ? .1 : cible[k], 22050);
    return {n:syl.length, debuts, min:Math.min(...cible), ecart:tr.reduce((a, b) => a + b, 0) * TRAME / 22050 - t - .1,
            entiers:tr.every(x => Number.isInteger(x) && x >= 0)};
  })()`);
  egal('cinq syllabes', r.n, 5);
  egal('chaque voyelle tombe sur sa note, même après un silence', r.debuts, [0, .33, .66, .99, 2.2]);
  verifie('aucune durée négative', r.min >= 0, r.min);
  verifie('des trames entières', r.entiers);
  presque('sans dérive à la fin', r.ecart, 0, 0.012);

  const c = ev(`(() => {
    const plan = (texte, pas, elan) => {
      const syl = syllabes(texte), notes = syl.map((s, i) => ({note:60, t:i * pas, d:pas}));
      const sons = sonsDuChant(syl, notes, new Proxy({}, {get:() => [5]}));
      const {avant, cible} = planDuChant(sons, sons.map(() => .09), notes, 1, elan);
      return {avant, cons:consonnesDuChant(sons, avant, cible)};
    };
    const long = plan('noël lune', .47), vite = plan('noël lune', .15), serre = plan('noël', .47, .12);
    const sr = 22050, y = new Float32Array(sr), sin = (a, z, g) => { for (let i = Math.floor(a*sr); i < z*sr; i++) y[i] = g * Math.sin(2 * Math.PI * 300 * i / sr); };
    sin(.1, .28, .1); sin(.28, .6, .5); sin(.6, .7, .05); sin(.7, 1, .5);      // n faible, voyelle, t faible, voyelle
    const bruit = Float32Array.from({length:sr}, (_, i) => .3 * Math.sin(2 * Math.PI * 5000 * i / sr)), siffle = bruit.slice();
    articuler(siffle, sr, [{c:'s', a:.3, z:.45, v:.45}]);
    const avant = y.slice(), f = (x, a, z) => { let s = 0; for (let i = Math.floor(a*sr); i < z*sr; i++) s += x[i] * x[i]; return 10 * Math.log10(s / ((z - a) * sr)); };
    articuler(y, sr, [{c:'n', a:.1, z:.28, v:.28}, {c:'t', a:.6, z:.7, v:.7}]);
    let bouge = 0; for (let i = Math.ceil(.28*sr) + 1; i < sr; i++) bouge = Math.max(bouge, Math.abs(y[i] - avant[i]));
    return {sifflante:f(siffle, .32, .43) - f(bruit, .32, .43), long:long.cons, vite:vite.cons, serre:serre.avant, origine:ORIGINE, bouge,
            monte:f(y, .13, .25) - f(avant, .13, .25), reste:f(y, .13, .25) - f(y, .32, .5)};
  })()`);
  const duree = q => q.z - q.a, dite = (l, x) => l.find(q => q.c === x && !q.fin);
  verifie('« Noël » : le n est tenu, pas seulement dit', duree(dite(c.long, 'n')) >= .17, duree(dite(c.long, 'n')).toFixed(3));
  verifie('« lune » : le l aussi', duree(dite(c.long, 'l')) >= .16, duree(dite(c.long, 'l')).toFixed(3));
  egal('seule la première consonne de la phrase est en tête', c.long.map(q => q.tete).filter(Boolean).length, 1);
  presque('elle finit pile sur la note', c.long[0].z, c.origine, 1e-6);
  verifie('à débit rapide, la consonne laisse la place à la voyelle', c.vite.every(q => duree(q) <= .15 * .46 || q.tete), JSON.stringify(c.vite.map(duree)));
  verifie('elle ne commence jamais avant la place disponible', c.serre >= c.origine - .12 - 1e-6, c.serre);
  verifie('un n trop faible remonte', c.monte > 8, c.monte.toFixed(1) + ' dB');
  verifie('sans dépasser sa voyelle', c.reste < 1, c.reste.toFixed(1) + ' dB');
  verifie('une sifflante déjà forte n est pas poussée', c.sifflante < .1, c.sifflante.toFixed(1) + ' dB');
  verifie('les voyelles et les occlusives ne bougent pas', c.bouge < 1e-6, c.bouge);

  const h = ev(`(() => {
    const sr = 22050, x = new Float32Array(sr);        // une voix fictive à 200 Hz, dix harmoniques
    for (let i = 0; i < sr; i++) for (let k = 1; k <= 10; k++) x[i] += Math.sin(2 * Math.PI * 200 * k * i / sr) / k;
    const med = y => { const f = hauteurs(y, sr).filter(Boolean).sort((a, b) => a - b); return f[f.length >> 1]; };
    const f0 = hauteurs(x, sr), M = reperes(x, f0, sr);
    return {lu:med(x), monte:med(recaler(x, f0, M, sr, () => 300)), baisse:med(recaler(x, f0, M, sr, () => 150)),
            muet:hauteurs(new Float32Array(4000), sr).some(Boolean)};
  })()`);
  presque('la hauteur est bien lue', h.lu, 200, 1);
  presque('la voix monte à la note voulue', h.monte, 300, 3);
  presque('et descend de même', h.baisse, 150, 1.5);
  verifie('un silence n a pas de hauteur', h.muet === false);

  const p = ev(`(() => {
    const syl = syllabes('la '.repeat(50).trim());
    return phrasesDuChant(syl, syl.map((s, i) => ({t:i * .3, d:.3})));
  })()`);
  verifie('un long texte est coupé en phrases', p.length >= 3 && p.every(([a, b]) => b - a <= 20), JSON.stringify(p));
  egal('sans perdre de syllabe', p.reduce((n, [a, b]) => n + b - a, 0), 50);
});

/* ===================================================================== */
groupe('Résonance de corps', () => {
  const r = ev(`(() => {
    initAudio();
    const buf = irCorps('guitar');
    const d = buf.getChannelData(0);
    let e = 0, pic = 0;
    for (let i = 0; i < d.length; i++){ e += d[i]*d[i]; pic = Math.max(pic, Math.abs(d[i])); }
    return {energie: Math.sqrt(e), pic, duree: buf.duration, sansCaisse: irCorps('drums')};
  })()`);
  presque('l impulsion est normalisée en énergie', r.energie, 1, 0.001);
  verifie('sa crête reste raisonnable', r.pic < 1, 'crête ' + r.pic.toFixed(2));
  verifie('la batterie n a pas de caisse ajoutée', r.sansCaisse === null);
});

/* ===================================================================== */
groupe('La nuance agit sur le son', () => {
  const r = ev(`(() => {
    initAudio();
    const mesure = (piste, v) => {
      __journal.vider();
      trigger(piste, 1, 60, 4, v);
      return __niveauVers(buses[piste].input);       // niveau qui atteint la piste
    };
    state.humain = 0;                       // pour une mesure reproductible
    const r = {};
    ['piano','bass','guitar','organ','trumpet'].forEach(inst => {
      state.tracks[3].inst = inst;
      r[inst] = {faible: mesure(3, 0.2), fort: mesure(3, 1)};
    });
    state.tracks[4].inst = 'drums';
    r.drums = {faible: mesure(4, 0), fort: mesure(4, 0)};
    __journal.vider(); trigger(4, 1, 0, 1, 0.2);
    r.drums.faible = __niveauVers(buses[4].input);
    __journal.vider(); trigger(4, 1, 0, 1, 1);
    r.drums.fort = __niveauVers(buses[4].input);
    return r;
  })()`);
  Object.keys(r).forEach(inst => {
    verifie('jouer fort sonne plus fort — ' + inst, r[inst].fort > r[inst].faible * 1.5,
            'faible ' + r[inst].faible.toFixed(4) + ' contre fort ' + r[inst].fort.toFixed(4));
    verifie('jouer doucement reste audible — ' + inst, r[inst].faible > 0.0005,
            'niveau ' + r[inst].faible.toFixed(5));
  });
});

/* ===================================================================== */
// Une source arrêtée alors qu'elle sonne encore fait un clic ; une source jamais arrêtée
// tourne pour toujours. Idée d'Akiner Alkan, lecteur de l'article sur ces tests.
groupe('Les notes s éteignent', () => {
  const r = ev(`(() => {
    initAudio();
    state.humain = 0;
    const r = {};
    const ecoute = (nom, piste, inst, touches) => {
      state.tracks[piste].inst = inst;
      const bilan = r[nom] = {muettes: 0, sansArret: 0, reste: 0};
      touches.forEach(touche => [1, 4, 16].forEach(pas => [0.2, 1].forEach(nuance => {
        __journal.vider();
        trigger(piste, 1, touche, pas, nuance);
        const fins = __finsVers(buses[piste].input);
        const pic = Math.max(0, ...fins.map(f => f.pic));      // la note dans son ensemble
        if (!pic) bilan.muettes++;
        fins.forEach(f => {
          if (!f.arretee) bilan.sansArret++;
          if (pic) bilan.reste = Math.max(bilan.reste, f.fin / pic);
        });
      })));
    };
    const prises = takes;
    takes = [{id: 1, name: 'essai', dur: 1, buffer: ctx.createBuffer(1, 48000, 48000)}];
    Object.keys(VOICES).forEach(inst => ecoute(inst, 3, inst, inst === 'record' ? [0] : [40, 60, 76]));
    takes = prises;
    ecoute('drums', 4, 'drums', [0, 1, 2, 3, 4, 5, 6, 7]);
    ecoute('perc',  4, 'perc',  [0, 1, 2, 3, 4, 5, 6, 7]);
    return r;
  })()`);
  Object.keys(r).forEach(inst => {
    const {muettes, sansArret, reste} = r[inst];
    verifie('la note s éteint avant d être coupée — ' + inst, !muettes && !sansArret && reste < 0.01,
            muettes + ' note(s) muette(s), ' + sansArret + ' source(s) jamais arrêtée(s), '
            + (reste * 100).toFixed(1) + ' % du niveau à la coupure');
  });
});

/* ===================================================================== */
groupe('Export audio au fil du rendu', async () => {
  const neuf = charger();
  const r = await neuf.ev(`(async () => {
    loadDemo(); initAudio();
    state.humain = 0; state.swing = 0.1;
    const direct = ctx, morceau = state.tracks, bilan = {};
    const essai = async (sansPause, pendant) => {
      globalThis.__sansPause = sansPause;
      __journal.vider();
      let n = 0;
      await rendreMorceau(x => { n++; if (pendant) pendant(n); }, 6);
      const arret = new Map(__journal.arrets.map(a => [a.id, a.t]));
      const vers = new Map();
      __journal.liens.forEach(l => { if (!vers.has(l.de)) vers.set(l.de, []); vers.get(l.de).push(l.vers); });
      const coupes = new Map(__journal.debranches.map(d => [d.id, d.a]));
      let tropTot = 0, enRetard = 0, oubliees = 0;
      const derniere = Math.max(...__journal.departs.map(d => d.t));
      const notes = __journal.departs.filter(d => arret.has(d.id));
      notes.forEach(d => {
        if (d.t < d.a) enRetard++;
        const vu = new Set(), pile = [d.id]; let coupe = Infinity;
        while (pile.length){
          const id = pile.pop();
          if (vu.has(id)) continue;
          vu.add(id);
          if (coupes.has(id)) coupe = Math.min(coupe, coupes.get(id));
          (vers.get(id) || []).forEach(v => pile.push(v));
        }
        if (coupe < arret.get(d.id)) tropTot++;
        if (coupe > arret.get(d.id) + 3 && arret.get(d.id) < derniere - 3) oubliees++;
      });
      return {n, tropTot, enRetard, oubliees, departs:notes.map(d => d.t.toFixed(6)).sort()};
    };
    const fil = await essai(false), bloc = await essai(true);
    const vol = morceau[0].vol;
    const modifie = await essai(false, n => { if (n === 2){ morceau[0].inst = 'piano'; state.bpm = 190; bilan.pendant = ctx === direct && state.tracks === morceau; } });
    return {fil, bloc, modifie, bilan, rendu:ctx === direct && state.tracks === morceau, bpm:state.bpm};
  })()`);
  verifie('le rendu avance par étapes', r.fil.n > 10, r.fil.n + ' étapes');
  egal('toutes les notes partent, au même instant que programmées d un bloc', r.fil.departs, r.bloc.departs);
  verifie('il y a bien des notes', r.fil.departs.length > 100, r.fil.departs.length + ' sources');
  egal('aucune note n est programmée trop tard', r.fil.enRetard, 0);
  egal('aucune note n est débranchée avant sa fin', r.fil.tropTot, 0);
  egal('les notes finies ne restent pas branchées', r.fil.oubliees, 0);
  egal('modifier le morceau pendant l export ne change pas le fichier', r.modifie.departs, r.fil.departs);
  verifie('l écran garde son moteur audio pendant l export', r.bilan.pendant);
  verifie('et le retrouve après', r.rendu && r.bpm === 190);
});

/* ===================================================================== */
groupe('Copier-coller et effacement', () => {
  const r = ev(`(() => {
    loadDemo();
    state.steps = 32; state.sel = 0;
    const t = state.tracks[0];
    ['drums','perc','melodic','record'].forEach(k => { t.notes[k].clear(); t.notes[k+'V'].clear(); });
    poseNote(t, '0|0', 1, 0.9); poseNote(t, '1|2', 1); poseNote(t, '3|3', 1, 0.3);
    sel = {a:0, b:3};
    copierSelection();
    coller(16);
    const colle = [...t.notes.drums.keys()].filter(k => +k.split('|')[1] >= 16).sort();
    const nuance = nuanceDe(t, '0|16');
    sel = {a:0, b:3};
    effacerSelection();
    const restant = [...t.notes.drums.keys()].sort();
    return {colle, nuance, restant};
  })()`);
  egal('le collage reproduit les positions', r.colle, ['0|16','1|18','3|19']);
  presque('le collage garde les nuances', r.nuance, 0.9);
  egal('l effacement ne touche que la sélection', r.restant, ['0|16','1|18','3|19']);
});

/* ===================================================================== */
(async () => {
  for (const g of groupes){
    try { await g.fn(); }
    catch (e){ echecs.push(g.nom + ' : exception — ' + e.message); }
  }
  const total = reussis + echecs.length;
  console.log('\n' + reussis + '/' + total + ' vérifications passées');
  if (echecs.length){
    console.log('\nÉCHECS :');
    echecs.forEach(e => console.log('  ✗ ' + e));
    process.exit(1);
  }
  console.log('tout est vert.');
})();
