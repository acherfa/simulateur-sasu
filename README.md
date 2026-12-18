# Simulateur fiscal SASU

Comparateur de quatre stratégies de rémunération sur une année civile : SASU à l'IR, SASU à l'IS + dividendes au barème progressif, SASU à l'IS + flat tax, salaire + prime journalière. Classement selon le revenu net personnel après cotisations, impôts et prélèvements.

## Fichiers
- `engine.js` : moteur de calcul (règles par année dans `RULES`, fonctions indépendantes, aucune dépendance).
- `app.js` : interface React (sans JSX), aucun calcul fiscal.
- `template.html` : page et styles. `index.html` est la page assemblée (`sh build.sh`).
- `test.js` : tests du moteur (`node test.js`).

## Hypothèses à connaître
- Barème 2026 (impôt 2027) **provisoire** : loi de finances 2027 non promulguée au 18/12/2026.
- Taux de cotisations du président de SASU issus de sources secondaires : à confirmer sur mon-entreprise.urssaf.fr.
- Prélèvements sociaux sur le bénéfice d'une SASU à l'IR : réponse ministérielle n° 12673 (02/06/2026), taux 2026 à confirmer.
- Règles vérifiées le 18/12/2026. Ne remplace pas l'avis d'un expert-comptable.

## Mise à jour des règles
Modifier `RULES` / `COMMON` dans `engine.js`, lancer `node test.js`, puis `sh build.sh`.

## Lovable
Page statique chargeant React depuis cdnjs. Une conversion en projet Vite/React/TypeScript reste à faire pour une édition native dans Lovable.
