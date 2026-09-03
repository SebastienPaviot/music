# Seb Easy DAW

Séquenceur 8 pistes entièrement synthétisé, dans le navigateur, sans dépendance à l'exécution.

## À lire avant de travailler ici

- **`doc/pour-les-ia.md`** — guide destiné aux agents : format des morceaux, composition par règles,
  méthodes de vérification sans écoute, pièges vérifiés, checklist de fin. À lire en premier.
- **`doc/technique.md`** — architecture : fichiers, modèle de données, graphe audio, exports.
- **`aide.html`** — documentation utilisateur (utile pour connaître le comportement attendu).

## Repères rapides

- L'application tient dans `daw.html` (balisage + CSS + JS). `exemples.js` est **généré**, ne pas
  l'éditer à la main.
- Interface, commentaires et messages **en français**.
- Modifier par remplacement de chaînes exactes, une occurrence unique vérifiée, puis `node --check`
  sur le `<script>` extrait, puis vérification dans le navigateur.
- Lancer l'application : `lancer-daw.cmd` (sert `http://localhost:8123`, indispensable au micro).
- **Lancer les tests avant et après chaque modification : `tester.cmd`** (ou `node tests/tests.js`).
  Ils exécutent le vrai code de `daw.html` dans Node avec un faux navigateur ; ils ne dupliquent
  jamais la logique de l'application. `node tests/mutations.js` vérifie qu'ils attrapent encore
  les pannes déjà vécues.
- Ne jamais toucher au `localStorage` de l'utilisateur pour tester : servir le dossier sur un autre
  port et travailler sur cette origine-là.
