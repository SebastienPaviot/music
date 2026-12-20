# Seb Easy DAW

### ▶ [Ouvrir l'application](https://sebastienpaviot.github.io/music/)

[![Essayer en ligne](https://img.shields.io/badge/essayer_en_ligne-%E2%96%B6-f0a92b?style=for-the-badge)](https://sebastienpaviot.github.io/music/)
[![Sans dépendance](https://img.shields.io/badge/100%25-navigateur-22c8b5?style=for-the-badge)](#)

[![Seb Easy DAW en pleine lecture : huit pistes de couleur et la grille de la batterie](doc/seb-easy-daw.webp)](https://sebastienpaviot.github.io/music/)

Séquenceur 8 pistes qui tient dans une page web. Tous les instruments sont **synthétisés à la
volée** par l'API Web Audio : pas un seul échantillon audio, pas une bibliothèque de son.

Tout s'exécute **dans le navigateur**. Vos morceaux, vos prises au micro et vos
réglages ne partent nulle part. La version en ligne compte seulement les visites, de façon anonyme, avec
[GoatCounter](https://www.goatcounter.com/) : ni cookie ni donnée personnelle. Chez vous, rien n'est compté.

## Essayer en ligne

→ **https://sebastienpaviot.github.io/music/**

Rien à installer : tout tourne dans votre onglet. Le micro fonctionne (le site est en HTTPS).
Seule la voix parlée est absente, faute du dossier `tts/` — voir plus bas.

## Démarrer chez soi

Double-cliquez sur `daw.html`, et c'est parti.

Pour l'enregistrement au micro et la voix parlée, il faut passer par `http://localhost` — deux
exigences de Chrome, pas du code :

```
lancer-daw.cmd
```

Le script lance `serveur.py` sur le port 8123 et ouvre la page. `serveur.py` est un serveur de
fichiers statiques de 26 lignes : il ne fait que poser les fichiers du dossier à disposition du
navigateur, avec les bons types MIME. **Il n'exécute aucune logique de l'application.**

## Ce qu'on peut faire

- **8 pistes** indépendantes, de 8 à 2048 pas, avec sourdine, solo, volume et octave.
- **14 instruments** : batterie, percussions, basse, guitare, guitare saturée, piano, orgue,
  Rhodes, clavinet, marimba, mélodica, trompette, nappe, chœur — plus une piste
  **Enregistrement** pour vos propres prises au micro.
- **Effets par piste** : réverbération, écho, panoramique, filtre, saturation, trémolo, et une
  résonance de corps qui donne sa caisse à la guitare ou au piano.
- **Nuances et humanisation** : la force de frappe change le timbre autant que le niveau.
- **Vocodeur** : on tape des paroles, elles sont chantées sur la mélodie d'une piste. Un
  dictionnaire de 30 000 mots français assure la prononciation.
- **Sélection, copier-coller à la colonne, annulation** (Ctrl+Z).
- **Import / export** : JSON (le morceau entier, prises vocales comprises), MIDI, WAV, MP3.
- **12 exemples** prêts à écouter : reggae, rock, électro, hip-hop, funk, jazz, bossa, metal,
  ambient, disco, et deux morceaux chantés.

## Tests

```
tester.cmd            # ou : node tests/tests.js
```

`tests/harnais.js` charge le `<script>` de `daw.html` dans Node avec un DOM factice et un faux
Web Audio qui, au lieu de produire du son, **note tout** : nœuds, branchements, gains, rampes,
départs de sources. Les tests inspectent ces relevés — aucun ne recopie une formule de
l'application.

`node tests/mutations.js` réintroduit une à une des pannes réellement vécues et exige que la
suite les repère. Un test qui n'attrape rien ne sert à rien.

## Voix parlée (facultatif)

Le dossier `tts/` n'est pas versionné : 92 Mo de binaires n'ont pas leur place dans un dépôt git.
Sans lui, tout fonctionne — seule la voix *parlée* est désactivée, la voix *chantée* du vocodeur
reste disponible.

Pour l'activer, créez `tts/` et déposez-y :

| Fichier | Source |
|---|---|
| `fr_FR-siwis-medium.onnx` et `.onnx.json` | [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices), sous `fr/fr_FR/siwis/medium/` |
| `ort.min.js`, `ort-wasm-simd-threaded.{wasm,mjs}`, `ort-wasm-simd-threaded.jsep.{wasm,mjs}` | paquet npm `onnxruntime-web` 1.19.2, dossier `dist/` |

Le modèle est piloté directement par les identifiants de phonèmes issus du dictionnaire : espeak
n'est pas nécessaire.

## Documentation

- `aide.html` — mode d'emploi, à ouvrir dans le navigateur.
- `doc/technique.md` — architecture : fichiers, modèle de données, graphe audio, exports, tests.
- `doc/pour-les-ia.md` — guide pour un agent IA : composer par règles, vérifier sans écouter,
  pièges rencontrés.

## Un retour, une idée ?

Un problème, ou une évolution qui te ferait plaisir ? [Ouvre un ticket](https://github.com/SebastienPaviot/music/issues/new/choose). Il faut un compte GitHub gratuit, et les tickets sont publics.

## Crédits

- **Lexique 3.83** — New B., Pallier C., Ferrand L., Matos R. (2001), [lexique.org](http://www.lexique.org),
  licence CC BY-SA 4.0. Sert à `lexique.js` (prononciation de 30 000 mots).
- **lamejs 1.2.0** — encodeur MP3, licence LGPL.
- **Piper** et **ONNX Runtime Web** — voix parlée facultative, non redistribués ici.

## Licence

Le code de Seb Easy DAW est sous [licence MIT](LICENSE) © Sébastien Paviot. Les composants tiers gardent leur
propre licence : `lexique.js` (données dérivées de Lexique 3.83, CC BY-SA 4.0) et `lame.min.js` (lamejs, LGPL).
