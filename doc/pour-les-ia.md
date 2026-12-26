# Seb Easy DAW — guide pour un agent IA

Ce document s'adresse à une IA qui doit **modifier le séquenceur ou composer avec**.
Il complète `doc/technique.md` (architecture) : ici, ce sont les gestes, les recettes et les pièges,
écrits après une série de sessions de développement et de composition.

Règle d'or : **tu ne peux pas entendre le résultat.** Tout ce qui suit découle de là — tu composes
par règles, tu vérifies par mesures.

---

## 1. Deux façons de fabriquer un morceau

### 1.1 Générateur hors ligne — la bonne méthode pour ce qui doit durer

Un script Node produit le format de sauvegarde, l'écrit dans `exemples.js`, la page le charge.
C'est reproductible, versionné, relisible. Les onze exemples sont faits comme ça.

```js
const t = { name:'Piste 1', inst:'drums', vol:0.9, mute:false, solo:false, oct:0,
            fx:{rev:.12, echo:.1, div:3, fb:.3},
            drums:[['0|0',1], ['1|4',1]], perc:[], melodic:[], record:[] };
```

Le morceau complet est l'objet rendu par `serialize()` : `{v, bpm, swing, steps, master, root, scale, sel, tracks[8]}`.
`serialize(true)` — utilisé par l'export JSON — ajoute `takes[]`, les prises audio en base64, pour
que le fichier soit autonome ; à l'import elles sont fusionnées et les lignes `record` recalées.

### 1.2 Console du navigateur — pour composer dans l'instant

Piloter la page avec Claude in Chrome et parler à l'appli *avec son propre code* :

```js
$('bpm').value = 78; $('bpm').dispatchEvent(new Event('input'));   // passe par le vrai contrôle
$('stepsSel').value = '512'; $('stepsSel').dispatchEvent(new Event('change'));
state.tracks[1].inst = 'bass';
state.tracks[1].notes.melodic.set('33|2', 2);                       // touche 33, pas 2, longueur 2
renderTracks(); renderEditor(); refreshGains(); save();
```

Avantage : immédiat, on peut mesurer dans la foulée. Inconvénient : **rien n'est versionné** — le
morceau ne vit que dans `localStorage`, et il disparaît dès que l'utilisateur charge un exemple.
Ne l'utilise que pour l'éphémère ou l'exploration.

### 1.3 Ce qu'il ne faut pas faire

Dessiner les notes en cliquant dans la grille. Un morceau de 5 700 notes représenterait plus d'un
jour d'aller-retours d'automatisation, pour un résultat identique.

---

## 2. Le format, sans se tromper d'unité

| Champ | Unité | Piège |
|---|---|---|
| `bpm` | 50 à 200 | — |
| `swing` | **fraction 0…0.5** | l'interface affiche des %, le fichier stocke 0.11 pour 11 % |
| `steps` | 8, 16, 32, 64, 512, 2048 | 16 pas = 1 mesure ; 1 pas = une double-croche |
| `master`, `vol` | 0…1 | — |
| `fx.rev`, `fx.echo` | 0…1 | départs vers réverbe et écho |
| `fx.div` | **en pas** | 3 = croche pointée, 2 = croche, 4 = noire |
| `fx.fb` | 0…0.85 | réinjection de l'écho |
| `root` | 0…11 | 0 = Do, 9 = La |
| `scale` | `chromatique`, `majeur`, `mineur naturel`, `penta mineure`, `blues` | |

Durée du morceau en secondes : `steps × 15 ÷ bpm`. Le swing ne change pas le total.

**Attention** : changer `steps` depuis l'interface n'est pas neutre — en allongeant, le motif
existant est recopié pour remplir la nouvelle longueur (un point d'annulation est posé avant).
Un générateur qui écrit `steps` directement dans le JSON n'est pas concerné.

**Nuance** : une carte parallèle par famille (`drumsV`, `percV`, `melodicV`, `recordV`), même clé,
valeur 0…1 ; absente = 0,8. Dans un générateur, remplis-la via `nuances:{drums:[…], …}`.
N'ajoute et n'enlève jamais une note à la main : passe par `poseNote` / `oteNote` / `deplaceNote`,
sinon tu laisses des nuances orphelines.

**Clé d'une note** : `"<touche>|<pas>"`, valeur = **longueur en pas**.
Le sens de `<touche>` dépend de la famille de l'instrument :

- `melodic` → numéro de note MIDI (60 = Do4) ;
- `drums` / `perc` → index de ligne 0–7 ;
- `record` → index de la prise dans `takes`.

Les quatre grilles (`notes.drums`, `notes.perc`, `notes.melodic`, `notes.record`) coexistent :
changer d'instrument ne détruit rien.

### 2.1 Tessitures — à respecter sous peine de notes invisibles

25 demi-tons affichés à partir de la note grave. Une note hors zone **joue quand même** mais
n'apparaît pas dans la grille : c'est un bug silencieux, mets un garde-fou dans ton générateur.

| Instrument | Zone | Instrument | Zone |
|---|---|---|---|
| `bass` | 28–52 | `piano` `organ` `rhodes` `voice` `record` | 48–72 |
| `guitar` `eguitar` `clav` | 40–64 | `pad` | 43–67 |
| `marimba` `melodica` | 55–79 | `trumpet` | 58–82 |

```js
if (key < RANGE[inst][0] || key > RANGE[inst][0] + 24) throw new Error('hors tessiture');
```

### 2.2 Lignes des kits

`drums` : 0 Kick · 1 Snare · 2 Clap · 3 HH fermé · 4 HH ouvert · 5 Tom bas · 6 Tom haut · 7 Crash
`perc` : 0 Conga haute · 1 Conga basse · 2 Bongo · 3 Shaker · 4 Tambourin · 5 Cowbell · 6 Timbale · 7 Clave

---

## 3. Composer par règles

Une table d'accords par mesure, des gabarits rythmiques, une boucle sur les mesures. Le morceau
se décrit par sa grammaire.

```js
const B = bar => bar * 16;                       // premier pas d'une mesure
const accord = (t, notes, pas, len) => notes.forEach(n => put(t, n, pas, len));
```

### 3.1 Gabarits qui fonctionnent

| Genre | Batterie | Basse | Harmonie |
|---|---|---|---|
| Reggae one drop | rien sur le 1 ; kick **et** snare sur le pas 8 ; charley en croches | syncopée, troue le 1 | skank sec sur 2, 6, 10, 14 ; bubble d'orgue sur 2,3,6,7,10,11,14,15 |
| Rock | kick 0, 6, 8 ; snare 4, 12 | croches sur la fondamentale | power chords (fondamentale + quinte) |
| Électro | kick 0,4,8,12 ; clap 4,12 ; charley ouvert sur les contretemps | croches ou doubles sur les contretemps | nappe tenue 16 pas |
| Hip-hop | kick 0 et 10, snare 4 et 12, swing 20 % | rare, longue | Rhodes en accords tenus |
| Funk | kick 0, 7, 10 ; charley en doubles | doubles-croches syncopées | clavinet sur 2,3,6,10,11,14 |
| Jazz | ride sur toutes les croches, swing 42 % | walking : une note par temps (pas 0,4,8,12) | comping décalé sur 2, 6, 11 |
| Bossa | clave sur 0,3,6,10,12 ; shaker en croches | fondamentale–quinte | accords doux sur 0,3,6,8,11,14 |
| Disco | kick 0,4,8,12 ; charley ouvert 2,6,10,14 | octaves alternées toutes les 2 pas | chank sur les contretemps |

### 3.2 Nuances

Un motif dont toutes les notes sortent à la même force sonne mécanique. Deux gestes suffisent :
accentuer le premier temps et les caisses claires (0,95), et laisser respirer le reste
(0,45 à 0,8, un peu au hasard). Le réglage **Humain** ajoute par-dessus les irrégularités de
placement et de justesse — laisse-le vers 0,35 sauf pour de l'électro volontairement rigide.

### 3.3 Arrangement

Ce qui fait qu'un long morceau tient : **des sections qui n'ont pas les mêmes pistes actives**.
Une intro sans batterie, un pont sans grosse caisse, une cassure sans harmonie. Mesure le RMS
section par section : si l'intro et le refrain sortent au même niveau, l'arrangement est plat.

Les effets font le style autant que les notes : écho en croche pointée (`div:3`) avec retour 0.45
sur la guitare, c'est le reggae ; réverbe 0.5 sur une nappe, c'est l'ambient.

---

## 4. Vérifier sans oreilles

### 4.0 D'abord : la suite de tests

`node tests/tests.js` (ou `tester.cmd`) lance l'application entière dans Node avec un faux
navigateur, et vérifie en une seconde ce qui demandait autrefois dix minutes de mesures manuelles :
réglages d'effets complets, données des treize exemples, aller-retour JSON et MIDI, calculs de pas,
duplication du motif, transposition au changement d'instrument, prononciation, syllabation,
programmation du chant, résonance de corps, effet de la nuance sur le niveau, copier-coller.

Trois règles :

1. **Les tests n'inventent rien.** `tests/harnais.js` charge le `<script>` de `daw.html` tel quel
   dans un `vm` Node ; aucun test ne recopie une formule de l'application. Si un test doit
   dupliquer de la logique pour vérifier quelque chose, c'est le signe qu'il faut exposer une
   fonction, pas la réécrire.
2. **Le faux Web Audio est un instrument de mesure.** Il note tous les branchements, les gains et
   les départs de sources. `__niveauVers(noeud)` remonte le graphe et donne le niveau qui arrive
   à un nœud : c'est ainsi qu'on teste « jouer fort sonne plus fort » sans écouter.
   `__finsVers(noeud)` donne, pour chaque source, le niveau qui lui reste quand on l'arrête : une
   note coupée avant d'être éteinte claque.
3. **Un test qui n'attrape rien ne sert à rien.** `node tests/mutations.js` réintroduit seize pannes,
   dont quinze réellement vécues (démo sans effets, chant démarrant avant l'origine, impulsion normalisée en
   crête, duplication perdant les nuances…) et exige que la suite les repère. Après avoir ajouté
   un test, ajoute la panne correspondante.

Ce qui reste hors de portée : le rendu sonore lui-même, l'interface, le micro, Piper, la
lecture temps réel. Pour ceux-là, les mesures ci-dessous dans le navigateur restent la méthode.

### 4.1 Niveau d'une piste ou d'une section

```js
const an = ctx.createAnalyser(); an.fftSize = 2048; master.connect(an);
const buf = new Float32Array(an.fftSize);
async function mesure(ms){ let sum=0, n=0, pk=0; const t0 = performance.now();
  while (performance.now() - t0 < ms){
    await new Promise(r => setTimeout(r, 25));
    an.getFloatTimeDomainData(buf);
    let s = 0; for (let i = 0; i < buf.length; i++){ s += buf[i]*buf[i]; pk = Math.max(pk, Math.abs(buf[i])); }
    sum += Math.sqrt(s / buf.length); n++;
  }
  return {rms:+(sum/n).toFixed(3), pic:+pk.toFixed(2)};
}
```

Repères observés sur ce moteur : **un instrument seul se situe entre 0,02 et 0,04 de RMS**,
un morceau complet entre 0,12 et 0,17, et la crête mesurée sur `master` doit rester **sous 1,0**
(au-delà, le limiteur travaille et le son s'écrase). C'est ainsi qu'on a rattrapé une trompette
3× trop forte et un clavinet 4× trop faible.

Pour isoler : `state.tracks.forEach((t,k) => t.solo = (k === i)); refreshGains();`

### 4.2 Vérifier qu'une ligne déclenche le bon son

Enregistre des prises à des fréquences différentes, puis compare le pic spectral
(`getFloatFrequencyData`, chercher l'indice du maximum, `f = i × sampleRate / fftSize`).
Initialise le maximum à `-Infinity` : les valeurs sont en dB, donc négatives.

### 4.3 Vérifier un export

- **WAV** : les 4 premiers octets valent `RIFF`, la taille vaut `44 + échantillons × 4`.
- **MP3** : premier octet `0xFF`, second `& 0xE0 === 0xE0` (synchronisation de trame).
- **MIDI** : parcourir les blocs `MThd`/`MTrk`, vérifier que la somme tombe pile sur la fin du
  fichier, que chaque piste a **autant de note-on que de note-off** et que les dates sont croissantes.
- **Rendu audio** : crête < 1,0 et canaux gauche/droit différents (les panoramiques du Leslie et
  du Rhodes le garantissent).

### 4.4 Enregistrement micro sans micro

Ne demande jamais la permission micro à la place de l'utilisateur. Fabrique un flux :

```js
const dest = ctx.createMediaStreamDestination();
const o = ctx.createOscillator(); o.connect(dest); o.start();
await demarrerEnr(dest.stream);      // le studio accepte un flux injecté
```

---

## 4.5 Vocodeur

Le chant se programme comme le reste : `chante(contexte, sortie, t0)` accepte un
`OfflineAudioContext`, donc tu peux le rendre et le mesurer sans écouter. Pour vérifier qu'une
voyelle est bien formée, mesure l'amplitude aux formants attendus (Goertzel) : `i` et `ou` ont
beaucoup d'énergie vers 300 Hz, `a` presque pas.

N'essaie pas d'utiliser `speechSynthesis` : sa sortie n'est ni capturable ni filtrable.

Trois voix coexistent : formants (chante, robotique), Piper chanté (`chanterPiper`) et Piper parlé. Pour juger
un chant sans l'écouter : `hauteurs` donne la justesse note par note, et une transcription automatique
dit si les paroles se comprennent.
Une consonne se perd surtout en début de phrase : laisse un silence d'environ 200 ms à l'orgue, à la guitare et
aux toms juste avant le premier mot, et garde l'écho du chant sous 0,1.
`phonetise` consulte d'abord `lexique.js` (30 000 mots) avant ses règles — pour tester les
règles seules, vide `window.LEXIQUE_BRUT` et remets `LEX = null`.

## 5. Pièges rencontrés — vérifiés, pas théoriques

1. **`setTimeout` est bridé à 1 exécution par seconde dans un onglet en arrière-plan.** Un encodage
   MP3 découpé avec `setTimeout(0)` est passé de 45 s à 2,7 s en basculant sur `MessageChannel`.
2. **`requestAnimationFrame` ne tourne pas dans un onglet caché** — la tête de lecture se fige et
   la file d'affichage gonfle. Elle est bornée ; ne conclus pas à un bug si l'onglet n'est pas visible.
3. **Un onglet caché fausse tes mesures** : le contexte audio peut rester suspendu. Vérifie
   `ctx.state === 'running'` et `document.visibilityState` avant de conclure quoi que ce soit.
4. **La lecture exige un vrai geste** : `ctx.resume()` sans clic laisse le contexte suspendu.
   Un clic réel sur ▶ via l'automatisation débloque.
5. **Les cases flex grandissent sous leur texte** (`min-width:auto`) : c'est ce qui décalait la
   règle de 256 px à 512 pas. Les graduations sont maintenant en position absolue.
6. **`file://` interdit le micro** et bloquerait les modules ES — d'où le serveur `lancer-daw.cmd`
   et les scripts classiques.
7. **Une seule sauvegarde locale.** Charger un exemple puis modifier écrase le morceau précédent.
   Préviens l'utilisateur avant, propose l'export JSON.
8. **Méta-texte MIDI** : encoder en UTF-8 (`TextEncoder`), pas avec `charCodeAt` — sinon les
   accents deviennent des octets parasites.
9. **Les coordonnées de l'automatisation** sont celles de la capture d'écran, pas celles de la page.
   Facteur = largeur de capture ÷ `innerWidth`.

---

## 6. Modifier le code

- Un seul fichier applicatif, `daw.html` (~1 850 lignes de JS). Sections balisées par des
  commentaires en bannière ; fonctions courtes.
- **Modifie par remplacement de chaînes exactes**, avec une assertion « le motif apparaît une seule
  fois ». C'est la méthode la plus sûre sur un fichier de cette taille et ça détecte les dérives.
- **Commentaires et interface en français**, code en anglais pour les noms techniques déjà en place.
- Après chaque modification : extraire le `<script>` et lancer `node --check`, puis
  **`node tests/tests.js`**. Puis vérifier dans le navigateur, console d'erreurs comprise.
- Pour ajouter un instrument : `INSTS`, `INST_GROUPS`, `RANGE`, une fonction `playX`, `VOICES`,
  et un programme dans `GM_PROG` pour l'export MIDI. Un kit à lignes demande en plus une entrée
  dans `KITS`, une `Map` dans `notes` et un aiguillage dans `trigger()`.
- **Équilibre le niveau d'un nouvel instrument** avant de le livrer : mesure-le en solo et compare
  à la batterie (~0,02 RMS avec le motif de référence).

---

## 7. Avant de dire « c'est fait »

- [ ] `node --check` passe sur le script extrait.
- [ ] `node tests/tests.js` est vert (et `node tests/mutations.js` si la suite a changé).
- [ ] Toute correction de bogue a laissé derrière elle un test qui l'aurait attrapée.
- [ ] La page se recharge sans erreur console.
- [ ] La fonctionnalité est vérifiée par une mesure ou une lecture de l'état, pas par déduction.
- [ ] Les niveaux audio touchés ont été mesurés.
- [ ] Le stockage de test a été nettoyé (`localStorage.clear()` sur l'origine de test, jamais sur
      celle de l'utilisateur).
- [ ] Les serveurs de test lancés ont été arrêtés.
- [ ] L'utilisateur retrouve son morceau et son onglet dans l'état où il les avait laissés.
