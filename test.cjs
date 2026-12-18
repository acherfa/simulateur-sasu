// Le moteur est un script UMD : on l'évalue avec un objet module local (compatible "type": "module").
const E = (() => { const m = { exports: {} }; new Function('module', 'exports', require('fs').readFileSync(__dirname + '/src/engine.js', 'utf8'))(m, m.exports); return m.exports; })();
let ok = 0, ko = 0;
function eq(name, got, exp, tol) {
  tol = tol === undefined ? 0.01 : tol;
  const pass = Math.abs(got - exp) <= tol;
  if (pass) ok++; else { ko++; console.log('ÉCHEC', name, 'obtenu', got, 'attendu', exp); }
}
function truthy(name, c) { if (c) ok++; else { ko++; console.log('ÉCHEC', name); } }
const R25 = E.getRules(2025), R26 = E.getRules(2026);

const DEF = { year: 2026, tjm: 620, jours: 218, charges: 12000, parts: 1, situation: 'seul', autresRevenus: 0, includeAutres: true,
  taxePerso: false, taxePersoTaux: 9, psMode: 'patrimoine', psPerso: 0,
  irAge: 1, irExercices: 0, irEffectif: 0, irActiviteOK: true, irAssocieUnique: true, irForcer: false,
  isReduit: true, distMode: 'all', distPct: 100, distMontant: 0, pertes: 0, reserveLegaleOn: false, capital: 1000, reserveExistante: 0, reservesDistribuables: 0,
  salaireMensuelBrut: 3000, primeJour: 100, salaireMode: 'detail', ratioNet: 81, tauxPatronalSimple: 40, congesParMois: 2, icpActive: false,
  fraisReelsOn: false, fraisReels: 0, primeConventionnelle: false, atmp: 1, fnal: 0.10, formation: 0.55, reduits: false };
const P = (o) => Object.assign({}, DEF, o);

/* --- CA --- */
eq('CA 620x218', E.calculateAnnualRevenue(DEF), 135160);
eq('CA 0 jour', E.calculateAnnualRevenue(P({ jours: 0 })), 0);

/* --- IS --- */
eq('IS 100k réduit', E.calculateCorporateTax(100000, true).is, 6375 + 0.25 * 57500);
eq('IS 100k normal', E.calculateCorporateTax(100000, false).is, 25000);
eq('IS 30k réduit', E.calculateCorporateTax(30000, true).is, 4500);
eq('IS négatif', E.calculateCorporateTax(-5000, true).is, 0);

/* --- IR : barème 2025 (revenus 2025) calculs manuels --- */
const ir = (rev, parts, sit, rules) => E.calculatePersonalIncomeTax({ revenu: rev, parts: parts, situation: sit || 'seul' }, rules || R25);
eq('IR 32000 célibataire (sans décote)', ir(32000, 1).impot, (29579 - 11600) * 0.11 + (32000 - 29579) * 0.30);
// 25 000 : brut 1474 ; décote = 897 - 0.4525*1474 = 230,0 -> 1244,0
eq('IR 25000 avec décote', ir(25000, 1).impot, 1474 - (897 - 0.4525 * 1474), 0.02);
// Référence presse : couple, impôt brut 1386 -> décote 856 (1483 - 0.4525*1386)
eq('décote couple (vérif. presse, arrondie à l\'euro)', 1483 - 0.4525 * 1386, 856, 0.5);
eq('IR 11000 = 0', ir(11000, 1).impot, 0);
// 3 parts couple 100 000 : plafonnement
const pl = ir(100000, 3, 'couple');
eq('plafonnement QF couple 3 parts', pl.impot, 2 * ((29579 - 11600) * 0.11 + (50000 - 29579) * 0.30) - 2 * 1807, 0.05);
truthy('plafonnement actif', pl.plafonnement > 0);
// CEHR
eq('CEHR célibataire 300k', E.calculatePersonalIncomeTax({ revenu: 300000, parts: 1, situation: 'seul' }, R25).cehr, 1500);
eq('CEHR célibataire 600k', E.calculatePersonalIncomeTax({ revenu: 600000, parts: 1, situation: 'seul' }, R25).cehr, 7500 + 4000);
eq('CEHR couple 400k = 0', E.calculatePersonalIncomeTax({ revenu: 400000, parts: 2, situation: 'couple' }, R25).cehr, 0);

/* --- dividendes --- */
const ft = E.calculateFlatTax(10000, { parts: 1, situation: 'seul', autresRevenus: 0, includeAutres: true }, R26);
eq('flat tax 2026 10000 = 3140', ft.total, 3140); eq('flat net', ft.net, 6860);
const ft25 = E.calculateFlatTax(10000, { parts: 1, situation: 'seul', autresRevenus: 0, includeAutres: true }, R25);
eq('flat tax 2025 = 3000', ft25.total, 3000);
const dv = E.calculateDividendTax(10000, { parts: 1, situation: 'seul', autresRevenus: 0, includeAutres: true }, R26);
eq('abattement 40 %', dv.abattement, 4000); eq('base 60 %', dv.baseImposable, 6000);
eq('PS sur le brut 18,6 %', dv.ps, 1860); eq('CSG déductible', dv.csgDeductible, 680);
eq('ajout revenu = 6000-680', dv.ajoutRevenu, 5320);
eq('IR sup (sous seuil 0 %)', dv.irSupp, 0);
// dividendes avec autres revenus 40 000 (TMI 30 %)
const dv2 = E.calculateDividendTax(10000, { parts: 1, situation: 'seul', autresRevenus: 40000, includeAutres: true }, R26);
eq('IR sup avec autres revenus (30 % sur 5320)', dv2.irSupp, 5320 * 0.30, 0.05);
// toggle "sans autres revenus"
const dv3 = E.calculateDividendTax(10000, { parts: 1, situation: 'seul', autresRevenus: 40000, includeAutres: false }, R26);
eq('sans autres revenus', dv3.irSupp, 0);

/* --- distribution --- */
eq('distrib 100 %', E.calculateDistribution(50000, P({})).dividende, 50000);
eq('distrib 40 %', E.calculateDistribution(50000, P({ distMode: 'pct', distPct: 40 })).dividende, 20000);
eq('distrib montant > distribuable plafonné', E.calculateDistribution(50000, P({ distMode: 'amount', distMontant: 80000 })).dividende, 50000);
eq('distrib avec pertes', E.calculateDistribution(50000, P({ pertes: 10000 })).dividende, 40000);
eq('réserve légale 5 %', E.calculateDistribution(50000, P({ reserveLegaleOn: true, capital: 100000 })).dividende, 47500);
eq('réserve légale plafonnée à 10 % du capital', E.calculateDistribution(50000, P({ reserveLegaleOn: true, capital: 1000 })).dividende, 49900);
eq('résultat négatif => 0', E.calculateDistribution(-3000, P({})).dividende, 0);

/* --- cotisations --- */
const c = E.calculateEmployerContributions(36000, R26, {});
const bySal = c.lines.reduce((a, l) => a + l.sal, 0);
eq('cotisations salariales 36000 (6,9+0,4+4,01+0,024 APEC)% du brut', bySal, 36000 * (0.0690 + 0.0040 + 0.0401 + 0.00024), 0.02);
eq('CSG déductible 6,8 % de 98,25 %', c.csgDeductible, 36000 * 0.9825 * 0.068, 0.02);
truthy('net avant impôt entre 76 % et 82 % du brut', c.netAvantImpot / 36000 > 0.76 && c.netAvantImpot / 36000 < 0.82);
truthy('taux patronal entre 35 et 45 %', c.cotisationsPatronales / 36000 > 0.35 && c.cotisationsPatronales / 36000 < 0.45);
console.log('   (info) brut 36 000 : net avant IR =', (c.netAvantImpot / 36000 * 100).toFixed(1), '% ; patronal =', (c.cotisationsPatronales / 36000 * 100).toFixed(1), '%');
const c0 = E.calculateEmployerContributions(0, R26, {});
eq('cotisations brut 0', c0.salarialTotal + c0.patronalTotal, 0);
const cred = E.calculateEmployerContributions(36000, R26, { reduits: true });
truthy('taux réduits => patronal plus faible', cred.cotisationsPatronales < c.cotisationsPatronales);

/* --- congés --- */
const lv = E.calculatePaidLeave(P({}), 36000);
eq('jours congés annuels = 24', lv.joursAnnuels, 24); eq('ouvrables légaux = 30', lv.legalOuvrables, 30);

/* --- comparaison complète + identité comptable --- */
function checkIdentity(label, p) {
  const c = E.compareScenarios(p);
  c.sims.forEach(s => {
    eq(label + ' identité ' + s.id, s.identiteEcart, 0, 0.05);
    truthy(label + ' ' + s.id + ' taxes >= 0', s.is >= -0.001 && s.ir >= -0.001 && s.ps >= -0.001 && s.cotisations >= -0.001);
    truthy(label + ' ' + s.id + ' net fini', isFinite(s.revenuNet));
  });
  return c;
}
const scenariosCA = [[40000, 'CA<50k'], [100000, '100k'], [130000, '130k'], [150000, '150k'], [200000, '200k']];
scenariosCA.forEach(([ca, n]) => {
  [1, 2, 3].forEach(parts => checkIdentity(n + ' parts' + parts, P({ caOverride: ca, parts: parts, situation: parts >= 2 ? 'couple' : 'seul' })));
});
[2025, 2026].forEach(y => checkIdentity('année ' + y, P({ year: y })));
checkIdentity('charges nulles', P({ charges: 0 }));
checkIdentity('charges importantes', P({ charges: 120000 }));
checkIdentity('prélèvement perso 9 %', P({ taxePerso: true, taxePersoTaux: 9 }));
checkIdentity('prélèvement perso 18 %', P({ taxePerso: true, taxePersoTaux: 18 }));
checkIdentity('distribution partielle', P({ distMode: 'pct', distPct: 30 }));
checkIdentity('non éligible IS réduit', P({ isReduit: false }));
checkIdentity('0 jour', P({ jours: 0 }));
checkIdentity('mode simplifié', P({ salaireMode: 'simple' }));
checkIdentity('mode conventionnel', P({ primeConventionnelle: true }));
checkIdentity('frais réels', P({ fraisReelsOn: true, fraisReels: 5000 }));
checkIdentity('autres revenus', P({ autresRevenus: 30000 }));

// Résultat négatif
const neg = checkIdentity('résultat négatif', P({ charges: 200000 }));
neg.sims.slice(0, 3).forEach(s => { eq('négatif ' + s.id + ' net', s.revenuNet, 0); eq('négatif ' + s.id + ' impôts', s.totalTaxes, 0); });
truthy('négatif : avertissement IR', neg.sims[0].warnings.length > 0);
// 0 jour : plus de CA, aucune distribution
const zero = E.compareScenarios(P({ jours: 0 }));
eq('0 jour dividendes', zero.sims[1].brutVerse, 0);

// Aucune distribution au-delà du distribuable
const big = E.compareScenarios(P({ distMode: 'amount', distMontant: 9999999 }));
truthy('dividendes <= résultat après IS', big.sims[1].brutVerse <= big.sims[1].beneficeAvantImpot - big.sims[1].is + 0.01);

// Cas manuel : CA 135 160, charges 12 000, flat tax
const m = E.compareScenarios(P({}));
const benef = 135160 - 12000;
const is = 6375 + 0.25 * (benef - 42500);
eq('manuel : IS', m.sims[2].is, is);
eq('manuel : dividendes bruts', m.sims[2].brutVerse, benef - is);
eq('manuel : net flat tax', m.sims[2].revenuNet, (benef - is) * (1 - 0.314), 0.05);
eq('manuel : trésorerie flat tax (100 %)', m.sims[2].tresorerie, 0);
// Distribution 50 % : trésorerie = moitié
const half = E.compareScenarios(P({ distMode: 'pct', distPct: 50 }));
eq('manuel : trésorerie à 50 %', half.sims[2].tresorerie, (benef - is) / 2, 0.02);
// IR : conforme vs formule initiale
const irs = m.sims[0];
eq('IR : PS 18,6 % sur le résultat', irs.ps, benef * 0.186, 0.02);
eq('IR : net = résultat - IR - PS', irs.revenuNet, benef - irs.ir - irs.ps - irs.autres, 0.02);
truthy('IR : variante formule initiale > conforme', irs.alt.revenuNet > irs.revenuNet);
// IR non éligible -> exclu du classement
const ne = E.compareScenarios(P({ irAge: 6 }));
truthy('IR non éligible exclu', ne.sims[0].included === false && ne.sims[0].rank === null);
truthy('IR non éligible : alerte', ne.sims[0].eligibleIssues.length > 0);
const nf = E.compareScenarios(P({ irAge: 6, irForcer: true }));
truthy('IR forcé inclus', nf.sims[0].included === true);

// Classement : le meilleur a le net maximal ; change quand les paramètres changent
const a = E.compareScenarios(P({ salaireMensuelBrut: 3000, primeJour: 100 }));
const b = E.compareScenarios(P({ salaireMensuelBrut: 9000, primeJour: 400, charges: 0 }));
truthy('classement trié', a.ordered.every((s, i, arr) => i === 0 || arr[i - 1].revenuNet >= s.revenuNet));
truthy('rang 1 = max', a.best.revenuNet === Math.max(...a.ordered.map(s => s.revenuNet)));
console.log('   (info) défaut : meilleur =', a.best.id, '; salaire énorme : meilleur =', b.best.id);
const tiers = a.ordered.map(s => s.tier).join(',');
truthy('tiers cohérents (best en 1er, worst en dernier)', a.ordered[0].tier === 'best' && a.ordered[a.ordered.length - 1].tier === 'worst');

// Sensibilité & seuils
const sd = E.sensitivityDays(P({}), [180, 200, 218, 225, 230]);
truthy('sensibilité monotone (flat tax)', sd.every((x, i, arr) => i === 0 || arr[i - 1].nets[2].net <= x.nets[2].net + 0.01));
const th = E.findThresholds(P({}), { from: 10000, to: 300000, step: 5000 });
truthy('seuils calculés', th.segments.length >= 1);
console.log('   (info) segments meilleur choix par CA :', JSON.stringify(th.segments));
console.log('   (info) croisements :', JSON.stringify(th.crossings.filter(x => x.points.length).map(x => [x.a, x.b, x.points.map(p => p.ca)])));
const sp = E.sensitivityParam(P({}), 'tjm', [0.8, 1, 1.2]);
truthy('sensibilité TJM', sp.length === 3 && sp[2].ca > sp[0].ca);

// Affichage de contrôle
console.log('--- Résultats par défaut (2026, 1 part, CA 135 160 €, charges 12 000 €) ---');
m.sims.forEach(s => console.log(s.short.padEnd(18), 'net', String(Math.round(s.revenuNet)).padStart(7), '| taxes', String(Math.round(s.totalTaxes)).padStart(7), '| tréso', String(Math.round(s.tresorerie)).padStart(7), '| taux', s.tauxPrelevement + ' %', '| rang', s.rank, s.tier));
console.log(E.buildInsights(m, P({})).slice(0, 3));
console.log(ok + ' tests réussis, ' + ko + ' échec(s)');
process.exit(ko ? 1 : 0);
