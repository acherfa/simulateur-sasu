# Simulateur fiscal SASU

Comparateur de quatre stratégies de rémunération sur une année civile : SASU à l'IR, SASU à l'IS + dividendes au barème progressif, SASU à l'IS + flat tax, salaire + prime journalière. Classement selon le revenu net personnel après cotisations, impôts et prélèvements.

## Structure (projet Vite + React)
- `src/engine.js` : moteur de calcul (règles par année dans `RULES`, fonctions indépendantes, aucune dépendance).
- `src/app.js` : interface React, aucun calcul fiscal. `src/main.tsx` et `src/globals.ts` démarrent l'application.
- `src/styles.css` : styles (thèmes clair et sombre).
- `test.cjs` : 415 vérifications du moteur (`npm test`).
- `artifact/` : version statique autonome d'origine (`sh artifact/build.sh` la régénère).

## Commandes
`npm install`, `npm run dev`, `npm run build`, `npm test`.

## Hypothèses à connaître
- Barème 2026 (impôt 2027) **provisoire** : loi de finances 2027 non promulguée au 18/12/2026.
- Taux de cotisations du président de SASU issus de sources secondaires : à confirmer sur mon-entreprise.urssaf.fr.
- Prélèvements sociaux sur le bénéfice d'une SASU à l'IR : réponse ministérielle n° 12673 (02/06/2026), taux 2026 à confirmer.
- Règles vérifiées le 18/12/2026. Ne remplace pas l'avis d'un expert-comptable.

## Mise à jour des règles
Modifier `RULES` / `COMMON` dans `src/engine.js`, puis lancer `npm test`.

## Lovable
Importer ce dépôt depuis Lovable (GitHub, puis importer un dépôt) pour obtenir un projet du même nom synchronisé avec `main`. Développer dans GitHub, utiliser Lovable pour la synchronisation, l'aperçu et le déploiement.
