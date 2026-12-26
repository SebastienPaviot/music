# Seb Easy DAW — documentation technique

Séquenceur 8 pistes fonctionnant intégralement dans le navigateur : synthèse Web Audio, aucun
échantillon embarqué. Deux appels réseau seulement : le comptage anonyme des visites de la version en
ligne (GoatCounter, sans effet si le script ne se charge pas), et le téléchargement de la voix naturelle,
quand on s'en sert pour la première fois. Tout tient dans une page.

---

## 1. Fichiers

| Fichier | Rôle |
|---|---|
| `daw.html` | L'application entière : balisage, CSS et JavaScript dans un seul fichier. |
| `exemples.js` | `window.EXEMPLES` — 12 morceaux au format de sauvegarde. Généré, ne pas éditer à la main. |
| `exemple-noel.js` | Le 13ᵉ exemple, avec ses prises chantées (1,6 Mo). Généré. `daw.html` ne le charge que pour `?ex=noel`. |
| `exemples.html` | Galerie des exemples ; chaque carte ouvre `daw.html?ex=<id>`. |
| `aide.html` | Documentation utilisateur. |
| `lame.min.js` | Encodeur MP3 (lamejs 1.2.0, cdnjs). Facultatif : sans lui, l'entrée MP3 se désactive. |
| `lancer-daw.cmd` | Lance `serveur.py` et ouvre la page. |
| `serveur.py` | Serveur local ; règle les types MIME `.mjs` et `.wasm` sans lesquels la voix parlée ne charge pas. |
| `lexique.js` | Dictionnaire de prononciation, 30 000 mots (Lexique 3.83, CC BY-SA 4.0). Généré. |
| `tts/` | Copie locale de la voix Piper et d'ONNX Runtime Web, non versionnée. Facultative : sans elle, la page les télécharge. |
| `tests/harnais.js` | Charge `daw.html` dans Node avec un faux DOM et un faux Web Audio instrumenté. |
| `tests/tests.js` | La suite de tests (`node tests/tests.js`). |
| `tests/mutations.js` | Réintroduit des pannes connues et exige que la suite les attrape. |
| `tester.cmd` | Lance les deux. |
| `doc/technique.md` | Ce document. |

Ouvrir `daw.html` en `file://` fonctionne pour tout sauf **l'enregistrement micro** (`getUserMedia`
exige un contexte sécurisé) ; **la voix naturelle** n'y a pas été vérifiée. Aucune logique ne s'exécute côté serveur : `serveur.py` ne fait que poser les fichiers
du dossier à disposition du navigateur, avec les bons types MIME.

---

## 2. Modèle de données

### 2.1 État global

```js
state = {
  bpm, swing,        // swing : fraction 0…0.5 (pas un pourcentage)
  steps,             // 8 | 16 | 32 | 64 | 512 | 2048
  master,            // 0…1
  root, scale,       // tonique 0…11 et nom de gamme (grisage hors gamme)
  sel,               // index de la piste éditée
  tracks: [ …8 pistes… ]
}
```

### 2.2 Une piste

```js
{
  name, inst,                        // clé d'instrument, cf. INSTS
  vol, mute, solo, oct,              // oct : décalage d'octave de la fenêtre affichée
  fx: { rev, echo, div, fb },        // départs d'effets ; div = durée du délai en pas
  notes: { drums, perc, melodic, record }   // quatre Map indépendantes
}
```

Chaque `Map` a pour clé `"<touche>|<pas>"` et pour valeur la **longueur en pas**.
Une carte parallèle par famille (`drumsV`, `percV`, `melodicV`, `recordV`) porte la **nuance**
(0…1) des notes qui s'écartent de `VEL_DEF` (0,8) ; absente = valeur par défaut. Les helpers
`poseNote`, `oteNote` et `deplaceNote` gardent les deux cartes synchronisées : toute manipulation
de notes doit passer par eux.
Le sens de `<touche>` dépend de la famille :

| Famille (`kindOf`) | Instruments | `<touche>` |
|---|---|---|
| `drums` | Batterie | index de ligne 0–7 dans `DRUMS` |
| `perc` | Percussions | index de ligne 0–7 dans `PERCS` |
| `record` | Record | index de la prise dans `takes` |
| `melodic` | tous les autres | numéro de note MIDI |

Conséquence : changer l'instrument d'une piste ne détruit rien, chaque famille garde sa grille.
Le copier-coller refuse de traverser les familles pour la même raison.

### 2.3 Prises audio

`takes[]` : `{ id, name, dur, mime, b64, blob, url, buffer }`.
Stockées séparément du morceau dans `localStorage['seb-easy-daw-takes-v1']`, encodées en base64.
`buffer` est décodé au démarrage (`decoder()`), c'est lui que joue l'instrument Record.

### 2.4 Sauvegarde

- Morceau : `localStorage['mini-daw-v1']` (clé historique, conservée pour ne pas perdre les morceaux existants).
- Écriture différée de 250 ms après chaque modification ; en cas de quota dépassé, un message
  s'affiche et invite à exporter en JSON.
- Le format JSON exporté est celui de `serialize(true)` : identique à la sauvegarde locale, plus un
  tableau `takes` contenant les prises en base64. À l'import, les prises sont fusionnées avec celles
  déjà présentes (dédoublonnées par `id`) et les lignes des grilles `record` sont recalées sur la
  liste fusionnée. La sauvegarde locale, elle, appelle `serialize()` sans les prises : elles ont
  déjà leur propre clé, inutile de les stocker deux fois.

---

## 3. Chaîne audio

Un seul `AudioContext`, créé au premier geste utilisateur (`initAudio`). `construireGraphe()`
monte le graphe sur le contexte courant, ce qui permet de le remonter à l'identique dans un
`OfflineAudioContext` pour le rendu.

```
voix ─► bus.input ─► filtre ─► saturation ─► trémolo ─► panoramique ─► bus.lvl ─┬──────► master ─► limiteur ─► sortie
                                                (LFO)                          ├─► bus.rev ─► convolveur ─►
                                                                               └─► bus.echo ► delay ─┬────►
                                                                                              ▲      └► lowpass 3,2 kHz ► fb ┐
                                                                                              └────────────────────────────────┘
```

Les quatre insertions existent toujours et restent transparentes au repos (passe-bas à 20 kHz,
courbe de saturation nulle, profondeur de trémolo nulle, panoramique au centre) : aucun montage
ou démontage de graphe à l'exécution. Leurs réglages vivent dans `track.fx`
(`pan, filtre, freq, q, drive, trem, tremHz`) et sont appliqués par `refreshGains()`.

- **Résonance de corps** : un `ConvolverNode` en parallèle du son direct, à l'entrée de la piste.
  L'impulsion est **synthétisée** (`irCorps`) comme une somme de sinusoïdes amorties propres à
  l'instrument, normalisée **en énergie** — une normalisation en crête multipliait le niveau par sept.
- **Humanisation** (`state.humain`) : trois grains de sable appliqués dans `trigger()` — placement
  (±4 ms), niveau (±6 %), justesse (±0,3 %) — plus un point de départ variable dans le buffer de bruit,
  pour que deux charleys ne soient jamais identiques. À 0, le moteur redevient déterministe.
- **master** : gain global, suivi d'un `DynamicsCompressor` (seuil −8 dB, ratio 6) qui sert de limiteur.
- **Réverbe** : `ConvolverNode` avec une impulsion générée au démarrage (bruit à décroissance ~1,7 s).
- **Écho** : un `DelayNode` par piste, réinjecté à travers un passe-bas ; sa durée suit le tempo
  (`fx.div × durée d'un pas`) et se recale à chaque changement de BPM.
- `refreshGains()` applique volume, mute, solo, départs et durée de délai. À appeler après toute
  modification de piste.

### 3.1 Les voix

Une fonction par instrument, signature `(t0, note, durée, bus, piste, nuance)`, enregistrée dans
`VOICES`. La nuance agit sur le niveau **et sur le timbre** : ouverture du filtre (basse, nappe,
trompette), poids des partiels (piano), indice de FM (Rhodes, marimba), mordant du médiator
(guitares), tension de peau (batterie).
Les kits (batterie, percussions) passent par `playDrum(row, t0, bus)` / `playPerc(row, t0, bus)`.

| Instrument | Technique |
|---|---|
| Piano | additive : 5 partiels sinusoïdaux à décroissances distinctes + bruit de marteau |
| Orgue | 8 tirettes sinus + LFO 5,4 Hz sur un `StereoPanner` (Leslie) |
| Rhodes | FM 2 opérateurs, rapport 1, indice décroissant en 0,35 s, trémolo |
| Basse | scie + sub + carré, passe-bas résonant enveloppé |
| Guitare | Karplus-Strong calculé à la main dans un buffer (`ksBuffer`, mis en cache par note) |
| Guitare saturée | même buffer + `WaveShaper` tanh suréchantillonné + baffle passe-bas |
| Clavinet | même buffer, fort amortissement, passe-bande médium, note écourtée |
| Nappe | 3 scies désaccordées + sub, passe-bas qui s'ouvre lentement |
| Marimba | FM rapport 4, indice qui s'effondre en 90 ms, bruit de maillet |
| Mélodica | scie + carré dans un passe-bande, vibrato retardé, souffle d'attaque |
| Trompette | 2 scies, glissando d'attaque, filtre enveloppé, formant 1,2 kHz |
| Chœur | 2 scies dans 3 formants de « a » (700 / 1220 / 2600 Hz) |
| Record | `AudioBufferSourceNode` sur la prise, coupé à la fin de la note |
| Batterie / Percussions | oscillateurs à chute de hauteur et bruit filtré |

`ksBuffer` dépend de la fréquence d'échantillonnage : le rendu hors ligne réutilise celle du
contexte direct, ce qui rend le cache valable dans les deux contextes.

---

## 4. Séquenceur

Ordonnancement classique à double horloge :

- `setInterval(tick, 25)` regarde 120 ms devant lui et programme les notes avec `trigger()`
  aux dates exactes de l'`AudioContext` — le tempo ne dépend donc pas de la charge de la page.
- La durée d'un pas est `60 / bpm / 4` ; le swing allonge les pas pairs de `(1 + swing)` et
  raccourcit les impairs de `(1 - swing)`, le total restant constant.
- Chaque pas programmé est empilé dans `queue` ; `draw()` (rAF) y lit la position pour la tête
  de lecture, la surbrillance de la règle et le défilement automatique. La file est bornée pour
  le cas d'un onglet en arrière-plan, où rAF ne tourne pas.

---

## 5. Interface

- **Grille** : lignes en `div` absolus, lignes verticales en dégradés CSS, notes en `div` positionnés.
  Seules les notes existent en DOM ; à 2048 pas la grille fait 20 480 px et défile.
- **Largeur d'un pas** (`SW`) recalculée à chaque rendu pour occuper la largeur disponible,
  avec un minimum décroissant selon la longueur du motif (26 → 10 px).
- **Règle** : graduations en position absolue (`left = pas × SW`), donc alignées par construction ;
  la densité des numéros s'adapte pour rester calée sur les temps.
- **Aperçus** de piste plafonnés à 64 cases, calculés en une passe sur les notes.
- **Gestes** : `pointerdown` sur la grille distingue création, suppression, déplacement
  (glisser une note) et gomme (`Maj`). Le clic droit ouvre le menu de collage.
- **Annulation** : pile de photos JSON complètes, 60 étapes et ~12 Mo maximum ; un point est posé
  au début de chaque geste et avant chaque action destructive.

---

## 6. Vocodeur

Trois étages, tous dans `daw.html` :

1. **Phonétisation** (`phonetise`) — un **dictionnaire** d'abord (`lexique.js`, 30 000 mots issus de
   Lexique 3.83, format compact `mot:prononciation`, chargé paresseusement à la première demande),
   puis, pour les mots absents, des règles ordonnées sur l'écriture française : digrammes
   (`eau`, `oi`, `ch`, `gn`, `ill`…), nasales et leur dénasalisation devant voyelle (« une » → `yn`),
   `s` entre voyelles → `z`, consonnes finales muettes, `e` muet final sauf s'il est la seule voyelle.
2. **Syllabation** (`syllabes`) — les consonnes s'accrochent à la voyelle suivante ; sur deux
   consonnes, la première ferme la syllabe précédente (`dor-mi`, pas `do-rmi`). Les codas sont
   chantées en fin de syllabe.
3. **Chant** (`chanteSyllabe`) — porteuse (dent de scie + carré désaccordé, vibrato, souffle)
   filtrée par trois passe-bande aux formants de la voyelle ; les consonnes sont des bouffées de
   bruit filtré, avec voisement pour les sonores et les nasales.

`chante(contexte, sortie, t0)` programme tout : il accepte aussi bien le contexte direct
(bouton Écouter) qu'un `OfflineAudioContext` (bouton Créer une prise), qui produit un MP3 versé
dans `takes` — donc jouable par l'instrument Record et exportable.

La mélodie vient des notes d'une piste (hauteur, durée, ordre) ou d'une note fixe.

### 6.1 Voix naturelle (modèle neuronal)

Les deux modes « voix naturelle » du vocodeur, chanté et parlé, font tourner **Piper** (VITS, voix `fr_FR-siwis-medium`) dans le
navigateur via **ONNX Runtime Web**, en WebAssembly mono-thread. `lieuPiper` choisit la source : `tts/` sur
`localhost` s'il existe, sinon Hugging Face pour le modèle (63 Mo) et jsDelivr pour le moteur (11 Mo).
La version est figée (`v1.0.0`, empreinte vérifiée pour `ort.min.js`) : la branche `main` a changé depuis.
Le modèle est ensuite gardé par l'API Cache (`seb-easy-daw-voix-v1`).

Le point clé : **pas besoin d'espeak-ng**. Le dictionnaire fournit déjà les phonèmes ; on les
convertit en API (alphabet phonétique international) puis en identifiants via le `phoneme_id_map`
du modèle, au format Piper `[BOS, pad, p1, pad, p2, …, EOS]`. Les nasales sont composées
(voyelle + U+0303), et la ponctuation garde ses propres identifiants pour la prosodie.

`length_scale` règle le débit ; la transposition est un simple ré-échantillonnage (la vitesse
suit, comme une bande magnétique). Le résultat est normalisé puis versé dans `takes`.

Deux contraintes de service : les fichiers `.mjs` et `.wasm` doivent être servis avec les bons
types MIME — c'est la raison d'être de `serveur.py` — et une seule synthèse peut tourner à la fois.

#### Faire chanter un modèle qui parle

1. **Durées imposées** (`ouvrirDurees`). Le modèle calcule la durée de chaque son dans un nœud, `/Ceil`. Au
   chargement, on renomme sa sortie et on déclare une entrée à l'ancien nom : le modèle rend alors ses durées
   naturelles et accepte les nôtres. Il tient donc lui-même les voyelles, sans étirement après coup.
2. **Plan** (`planDuChant`). Chaque voyelle commence sur sa note et la tient ; les consonnes d'attaque la
   précèdent, celles de fin se logent au bout. `enTrames` arrondit en trames de 256 échantillons sans dérive.
3. **Hauteur** (`hauteurs`, `reperes`, `recaler`). YIN lit la hauteur, un repère est posé à chaque période, et
   TD-PSOLA réespace ces périodes selon la mélodie : le timbre et la durée ne bougent pas.
4. **Diction** (`DICTION`, `consonnesDuChant`, `articuler`). Le modèle parle : son « n » dure environ 115 ms, trop
   peu devant une voyelle chantée, et l'accompagnement le couvre (« Noël » s'entendait « oël »). Le plan donne aux
   consonnes tenables une durée minimale (180 ms pour un « n »), prise sur le son précédent. `articuler` les remonte
   ensuite au niveau de leur voyelle, surtout au-dessus de 1200 Hz. Les occlusives (p, t, k…) ne changent pas.
5. **Phrases** (`phrasesDuChant`). Un long texte est chanté par morceaux d'une vingtaine de syllabes au plus,
   coupés aux fins de mots.

`chanterPiper(texte, notes, {vibrato, vitesse, harmonie})` fait tout et renvoie un `AudioBuffer`.

> `speechSynthesis` n'est pas utilisable ici : Chrome n'expose ni `MediaStream` ni `AudioNode`
> pour sa sortie, donc sa voix ne peut être ni filtrée ni enregistrée.

---

## 7. Rendu et exports

| Format | Chemin |
|---|---|
| WAV | `rendreMorceau(progression, boucles)` → `wavStereo()` |
| MP3 | `rendreMorceau(progression, boucles)` → `mp3De()` (lamejs, 192 kb/s, encodage par paquets) |
| MIDI | `midiDuMorceau()` — SMF format 1, 480 tops/noire, 120 tops/pas |
| JSON | `serialize(true)` — prises audio comprises, en base64 |
| MIDI (lecture) | `lireMIDI()` — SMF 0/1, statut courant géré, canal 10 vers les deux kits, instrument deviné d'après le programme GM |

`rendreMorceau()` prend un nombre de boucles (1 à 64, demandé dans la fenêtre d'export) et
répète le motif d'autant. Elle sauvegarde les globales audio, monte le même graphe dans un
`OfflineAudioContext` de même fréquence d'échantillonnage, et ne les prête au rendu que le temps
de programmer des notes : l'écran garde son moteur audio pendant l'export.

Le rendu se met en pause toutes les demi-secondes (`suspend()`). À chaque pause, on programme les
notes qui arrivent et on **débranche celles qui sont finies**, piste par piste. C'est ce qui rend
l'export rapide : un nœud terminé mais encore branché est parcouru par le navigateur à chaque bloc
de 128 échantillons, jusqu'à la fin. Tout programmer d'un coup donne le même son, mais « La nuit
s'allume » (4 242 notes) n'était pas finie après 9 minutes ; il en faut moins d'une aujourd'hui.
Un navigateur sans `OfflineAudioContext.suspend` (Firefox) garde l'ancienne méthode, lente.

L'encodage MP3 rend la main entre les paquets via un `MessageChannel` — et non `setTimeout`,
qui est bridé à une exécution par seconde dans un onglet en arrière-plan.

Le MIDI mappe les instruments sur des programmes General MIDI, les kits sur le canal 10 avec les
notes de percussion GM, et intègre le swing dans les dates. Les pistes Record sont ignorées.

---

## 8. Ajouter un instrument

1. Une entrée dans `INSTS` (libellé) et dans `INST_GROUPS` (famille du menu).
2. Une tessiture dans `RANGE` : `[note la plus grave, note la plus aiguë]`, 25 demi-tons affichés.
3. Une fonction `playX(t0, note, durée, bus)` qui branche sa sortie sur `bus.input`.
4. L'enregistrer dans `VOICES`.
5. Un programme General MIDI dans `GM_PROG` pour l'export MIDI.

Pour un kit à lignes : ajouter le tableau des noms dans `KITS`, une `Map` du même nom dans
`notes`, et le brancher dans `trigger()` — le reste (grille, copier-coller, sauvegarde) suit tout seul.

---

## 8.5 Tests

`tests/harnais.js` extrait le `<script>` de `daw.html` et l'exécute dans un contexte `vm` muni du
strict nécessaire : un DOM factice (tout `getElementById` renvoie un élément inerte mémorisé) et un
faux Web Audio qui, au lieu de produire du son, **note tout** — nœuds créés, branchements, valeurs
et rampes de chaque `AudioParam`, départs et arrêts de sources.

Deux conséquences utiles :

- Les `const` et `let` du script vivent dans l'environnement lexical du contexte, pas sur l'objet
  global. Le harnais rend donc la main sous la forme `{contexte, ev, journal}` : `ev('state.bpm')`
  évalue du code dans ce contexte, exactement comme la console du navigateur.
- `__niveauVers(noeud)` remonte le graphe enregistré depuis chaque source démarrée, multiplie les
  gains rencontrés et renvoie le niveau le plus fort qui atteint ce nœud. C'est l'oreille des
  tests : elle mesure l'effet d'une nuance sur cinq instruments sans rien rendre.

`charger({mutations: [[cherche, remplace]]})` — ou la variable d'environnement `DAW_MUTATIONS` —
modifie le code avant exécution. `tests/mutations.js` s'en sert pour vérifier que chaque panne déjà
vécue serait de nouveau attrapée.

Hors de portée du harnais : le rendu sonore, l'interface, le micro, Piper, la lecture temps réel.

---

## 9. Limites connues

- Toutes les notes sortent au même niveau : il n'y a pas encore de nuance par note.
- Une seule sauvegarde locale ; ouvrir un exemple puis modifier écrase le morceau précédent.
- `localStorage` plafonne autour de 5 Mo, prises comprises.
- L'export audio demande environ un quart à un tiers de la durée du morceau, encodage MP3 compris
  (mesuré sur un PC à 16 cœurs logiques) ; bien plus dans Firefox, qui ne sait pas suspendre un rendu.
- L'enregistrement micro exige `http://localhost` (ou HTTPS) ; en `file://` Chrome refuse souvent.
