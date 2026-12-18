/* ============================================================================
 * Moteur de calcul fiscal et social — comparateur SASU / salaire
 * Aucune dépendance. Toutes les règles sont dans RULES (données), séparées des
 * fonctions de calcul. Montants arrondis à 2 décimales à chaque étape.
 * Dernière vérification des sources : 18/12/2026.
 * ========================================================================== */
(function (root) {
  'use strict';

  /* ---------- utilitaires ---------- */
  var round2 = function (x) { return Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 100) / 100; };
  var pos = function (x) { return x > 0 ? x : 0; };
  var num = function (x, d) { var v = typeof x === 'string' ? parseFloat(x.replace(',', '.')) : Number(x); return isFinite(v) ? v : (d || 0); };
  var clamp = function (x, a, b) { return Math.min(Math.max(x, a), b); };
  var sum = function (arr) { return arr.reduce(function (a, b) { return a + b; }, 0); };

  /* ---------- règles par année (données actualisables) ---------- */
  var VERIF = '18/12/2026';
  var RULES = {
    2025: {
      year: 2025, provisional: false,
      label: '2025 · barème 2026',
      bareme: [[11600, 0], [29579, 0.11], [84577, 0.30], [181917, 0.41], [Infinity, 0.45]],
      plafondDemiPart: 1807,
      decote: { seul: 897, couple: 1483 }, decoteCoef: 0.4525,
      abattement10: { min: 509, max: 14555 },
      psCapital: 0.172, pass: 47100, smicMensuel: 1801.80,
      note: 'Barème de la loi de finances pour 2026 (+0,9 %). Prélèvements sociaux sur dividendes versés en 2025 : 17,2 %.'
    },
    2026: {
      year: 2026, provisional: true,
      label: '2026 · barème 2027 provisoire',
      bareme: [[11855, 0], [30230, 0.11], [86438, 0.30], [185919, 0.41], [Infinity, 0.45]],
      plafondDemiPart: 1847,
      decote: { seul: 915, couple: 1513 }, decoteCoef: 0.4525,
      abattement10: { min: 520, max: 14875 },
      psCapital: 0.186, pass: 48060, smicMensuel: 1823.03,
      note: 'Barème 2027 (revenus 2026) PROVISOIRE : texte de loi de finances 2027 soumis au 49.3, vote définitif non confirmé au 18/12/2026 (+2,2 %). Plafonnement du quotient familial, décote et abattement 10 % : valeurs revalorisées, à confirmer après promulgation.'
    }
  };
  var COMMON = {
    isReduit: { taux: 0.15, plafond: 42500 }, isNormal: 0.25,
    pfuIR: 0.128, abattDividendes: 0.40, csgDeductible: 0.068,
    cehr: { seul: [250000, 500000], couple: [500000, 1000000] },
    primeCsgNonDed: 0.029 // CSG non déductible 2,4 % + CRDS 0,5 %
  };
  var SOCIAL_DEFAULTS = { atmp: 1.0, fnal: 0.10, formation: 0.55, reduits: false };

  function getRules(year) {
    var y = Math.round(num(year, 2026));
    return RULES[y] || RULES[2026];
  }

  /* ---------- 1. chiffre d'affaires ---------- */
  function calculateAnnualRevenue(p) {
    if (p.caOverride !== undefined && p.caOverride !== null) return round2(pos(num(p.caOverride)));
    return round2(pos(num(p.tjm)) * pos(num(p.jours)));
  }

  /* ---------- 2. impôt sur les sociétés ---------- */
  function calculateCorporateTax(benefice, eligibleReduit) {
    var base = pos(num(benefice));
    var plafond = COMMON.isReduit.plafond;
    var tranches = [];
    var is = 0;
    if (eligibleReduit) {
      var b1 = Math.min(base, plafond);
      var b2 = pos(base - plafond);
      var m1 = round2(b1 * COMMON.isReduit.taux), m2 = round2(b2 * COMMON.isNormal);
      tranches.push({ base: round2(b1), taux: COMMON.isReduit.taux, montant: m1 });
      tranches.push({ base: round2(b2), taux: COMMON.isNormal, montant: m2 });
      is = m1 + m2;
    } else {
      is = round2(base * COMMON.isNormal);
      tranches.push({ base: round2(base), taux: COMMON.isNormal, montant: is });
    }
    return { base: round2(base), is: round2(is), tranches: tranches };
  }

  /* ---------- 3. impôt sur le revenu du foyer ---------- */
  function baremeTax(qf, bareme) {
    var prev = 0, t = 0;
    for (var i = 0; i < bareme.length; i++) {
      var up = bareme[i][0], rate = bareme[i][1];
      if (qf > prev) t += (Math.min(qf, up) - prev) * rate;
      prev = up;
      if (qf <= up) break;
    }
    return t;
  }
  function marginalRate(qf, bareme) {
    for (var i = 0; i < bareme.length; i++) if (qf <= bareme[i][0]) return bareme[i][1];
    return bareme[bareme.length - 1][1];
  }
  function cehrAmount(rfr, situation) {
    var th = situation === 'couple' ? COMMON.cehr.couple : COMMON.cehr.seul;
    var a = pos(Math.min(rfr, th[1]) - th[0]) * 0.03;
    var b = pos(rfr - th[1]) * 0.04;
    return round2(a + b);
  }

  /** Impôt total d'un foyer pour un revenu net imposable donné (barème, QF, plafonnement, décote, CEHR). */
  function calculatePersonalIncomeTax(input, rules) {
    var revenu = pos(num(input.revenu));
    var parts = Math.max(1, num(input.parts, 1));
    var couple = input.situation === 'couple';
    var baseParts = couple ? 2 : 1;
    var rfr = input.rfr !== undefined && input.rfr !== null ? pos(num(input.rfr)) : revenu;
    var qf = revenu / parts;
    var brutParts = parts * baremeTax(qf, rules.bareme);
    var impotPlaf = brutParts, plafonnement = 0;
    var extraHalf = pos((parts - baseParts) * 2);
    if (extraHalf > 0) {
      var baseTax = baseParts * baremeTax(revenu / baseParts, rules.bareme);
      var avantage = baseTax - brutParts;
      var plafond = extraHalf * rules.plafondDemiPart;
      if (avantage > plafond) { impotPlaf = baseTax - plafond; plafonnement = impotPlaf - brutParts; }
    }
    var montant = couple ? rules.decote.couple : rules.decote.seul;
    var seuil = montant / rules.decoteCoef;
    var decote = 0;
    if (impotPlaf < seuil) decote = Math.min(impotPlaf, montant - rules.decoteCoef * impotPlaf);
    var impot = pos(impotPlaf - decote);
    var cehr = cehrAmount(rfr, input.situation);
    return {
      revenu: round2(revenu), parts: parts, quotient: round2(qf), tmi: marginalRate(qf, rules.bareme),
      impotBareme: round2(brutParts), plafonnement: round2(plafonnement), decote: round2(decote),
      impot: round2(impot), cehr: cehr, total: round2(impot + cehr)
    };
  }

  /** Impôt supplémentaire généré par un revenu additionnel (foyer avec – foyer sans). */
  function marginalIncomeTax(foyer, rules, extraTaxable, extraRfr) {
    var other = foyer.includeAutres ? pos(num(foyer.autresRevenus)) : 0;
    var ex = pos(num(extraTaxable));
    var exR = extraRfr === undefined || extraRfr === null ? ex : pos(num(extraRfr));
    var fy = { parts: foyer.parts, situation: foyer.situation };
    var t0 = calculatePersonalIncomeTax({ revenu: other, rfr: other, parts: fy.parts, situation: fy.situation }, rules);
    var t1 = calculatePersonalIncomeTax({ revenu: other + ex, rfr: other + exR, parts: fy.parts, situation: fy.situation }, rules);
    return {
      without: t0, with: t1,
      ir: round2(t1.impot - t0.impot), cehr: round2(t1.cehr - t0.cehr),
      total: round2(t1.total - t0.total)
    };
  }

  /* ---------- 4. dividendes ---------- */
  /** Dividendes soumis au barème progressif (option globale 2OP). */
  function calculateDividendTax(divBrut, foyer, rules) {
    var d = pos(num(divBrut));
    var abattement = round2(d * COMMON.abattDividendes);
    var baseImposable = round2(d - abattement);
    var csgDed = round2(d * COMMON.csgDeductible);
    var ajoutRevenu = round2(pos(baseImposable - csgDed));
    var m = marginalIncomeTax(foyer, rules, ajoutRevenu, ajoutRevenu);
    var ps = round2(d * rules.psCapital);
    var total = round2(m.total + ps);
    return { brut: round2(d), abattement: abattement, baseImposable: baseImposable, csgDeductible: csgDed,
      ajoutRevenu: ajoutRevenu, irSupp: m.ir, cehrSupp: m.cehr, ps: ps, total: total, net: round2(d - total), marginal: m };
  }
  /** Dividendes soumis au PFU (flat tax). */
  function calculateFlatTax(divBrut, foyer, rules) {
    var d = pos(num(divBrut));
    var ir = round2(d * COMMON.pfuIR);
    var ps = round2(d * rules.psCapital);
    // La CEHR s'apprécie sur le RFR, qui inclut les dividendes soumis au PFU (montant brut).
    var m = marginalIncomeTax(foyer, rules, 0, d);
    var total = round2(ir + ps + m.cehr);
    return { brut: round2(d), ir: ir, ps: ps, cehrSupp: m.cehr, tauxGlobal: round2(COMMON.pfuIR + rules.psCapital), total: total, net: round2(d - total) };
  }

  /** Montant distribuable (pertes antérieures, réserve légale éventuelle) et dividende retenu. */
  function calculateDistribution(resultApresIS, p) {
    var res = num(resultApresIS);
    var pertes = pos(num(p.pertes));
    var base = pos(res - pertes);
    var reserve = 0;
    if (p.reserveLegaleOn) {
      reserve = Math.min(base * 0.05, pos(0.10 * pos(num(p.capital)) - pos(num(p.reserveExistante))));
    }
    var distribuable = round2(pos(base - reserve) + pos(num(p.reservesDistribuables)));
    var dividende = 0;
    var mode = p.distMode || 'all';
    if (mode === 'pct') dividende = distribuable * clamp(num(p.distPct), 0, 100) / 100;
    else if (mode === 'amount') dividende = Math.min(pos(num(p.distMontant)), distribuable);
    else dividende = distribuable;
    return { pertes: round2(Math.min(pertes, pos(res))), reserveLegale: round2(reserve), distribuable: distribuable, dividende: round2(dividende),
      capped: mode === 'amount' && pos(num(p.distMontant)) > distribuable + 0.005 };
  }

  /* ---------- 5. cotisations du président de SASU (assimilé salarié) ---------- */
  function calculateEmployerContributions(brutAnnuel, rules, social) {
    var brut = pos(num(brutAnnuel));
    var s = {}; var k;
    for (k in SOCIAL_DEFAULTS) s[k] = SOCIAL_DEFAULTS[k];
    if (social) for (k in social) if (social[k] !== undefined) s[k] = social[k];
    var pass = rules.pass;
    var smicAn = 12 * rules.smicMensuel;
    var bases = { total: brut, plaf: Math.min(brut, pass), t2: Math.min(pos(brut - pass), 7 * pass), apec4: Math.min(brut, 4 * pass) };
    var maladie = (s.reduits && brut <= 2.5 * smicAn) ? 7 : 13;
    var af = (s.reduits && brut <= 3.5 * smicAn) ? 3.45 : 5.25;
    var defs = [
      ['maladie', 'Maladie-maternité', 'total', 0, maladie],
      ['vieil_plaf', 'Vieillesse plafonnée', 'plaf', 6.90, 8.55],
      ['vieil_deplaf', 'Vieillesse déplafonnée', 'total', 0.40, 2.11],
      ['af', 'Allocations familiales', 'total', 0, af],
      ['agirc1', 'Retraite complémentaire T1 (CEG incluse)', 'plaf', 4.01, 6.01],
      ['agirc2', 'Retraite complémentaire T2 (CEG/CET incluses)', 't2', 9.86, 14.78],
      ['apec', 'APEC (cadres)', 'apec4', 0.024, 0.036],
      ['atmp', 'Accidents du travail / maladies pro.', 'total', 0, num(s.atmp)],
      ['fnal', 'FNAL', 'plaf', 0, num(s.fnal)],
      ['csa', 'Contribution solidarité autonomie', 'total', 0, 0.30],
      ['formation', 'Formation professionnelle', 'total', 0, num(s.formation)]
    ];
    var lines = defs.map(function (d) {
      var b = bases[d[2]];
      return { id: d[0], label: d[1], base: round2(b), tauxSal: d[3], tauxEmp: d[4], sal: round2(b * d[3] / 100), emp: round2(b * d[4] / 100) };
    });
    var csgBase = 0.9825 * Math.min(brut, 4 * pass) + pos(brut - 4 * pass);
    var csgDed = round2(csgBase * 0.068), csgNon = round2(csgBase * 0.024), crds = round2(csgBase * 0.005);
    var cotSal = round2(sum(lines.map(function (l) { return l.sal; })));
    var cotEmp = round2(sum(lines.map(function (l) { return l.emp; })));
    var salarialTotal = round2(cotSal + csgDed + csgNon + crds);
    return {
      mode: 'detail', brut: round2(brut), lines: lines, csgBase: round2(csgBase),
      csgDeductible: csgDed, csgNonDeductible: csgNon, crds: crds, csgCrds: round2(csgDed + csgNon + crds),
      cotisationsSalariales: cotSal, cotisationsPatronales: cotEmp,
      salarialTotal: salarialTotal, patronalTotal: cotEmp,
      deductibles: round2(cotSal + csgDed),
      netAvantImpot: round2(brut - salarialTotal), coutEmployeur: round2(brut + cotEmp)
    };
  }
  /** Mode simplifié : ratio brut/net et taux patronal globaux saisis par l'utilisateur (approximation). */
  function simpleContributions(brut, p) {
    var b = pos(num(brut));
    var ratio = clamp(num(p.ratioNet, 81), 0, 100) / 100;
    var salarial = round2(b * (1 - ratio));
    var csgCrds = round2(b * 0.9825 * 0.097);
    var csgNon = round2(b * 0.9825 * COMMON.primeCsgNonDed);
    var csgDed = round2(csgCrds - csgNon);
    var patronal = round2(b * clamp(num(p.tauxPatronalSimple, 40), 0, 200) / 100);
    return {
      mode: 'simple', brut: round2(b), lines: [], csgBase: round2(b * 0.9825),
      csgDeductible: csgDed, csgNonDeductible: csgNon, crds: 0, csgCrds: csgCrds,
      cotisationsSalariales: round2(pos(salarial - csgCrds)), cotisationsPatronales: patronal,
      salarialTotal: salarial, patronalTotal: patronal,
      deductibles: round2(salarial - csgNon),
      netAvantImpot: round2(b - salarial), coutEmployeur: round2(b + patronal)
    };
  }

  /* ---------- 6. congés payés ---------- */
  function calculatePaidLeave(p, fixeAnnuel) {
    var parMois = pos(num(p.congesParMois, 2));
    var jours = round2(parMois * 12);
    var legalOuvrables = 2.5 * 12;
    var joursTravailles = pos(num(p.jours));
    var valeur = (joursTravailles + jours) > 0 ? round2(fixeAnnuel * jours / (joursTravailles + jours)) : 0;
    return { parMois: parMois, joursAnnuels: jours, legalOuvrables: legalOuvrables, valeurIncluse: valeur };
  }

  /* ---------- 7. salaire + prime ---------- */
  function calculateSalary(p, rules) {
    var simple = p.salaireMode === 'simple';
    var contrib = function (b) { return simple ? simpleContributions(b, p) : calculateEmployerContributions(b, rules, socialOf(p)); };
    var fixeAnnuel = round2(pos(num(p.salaireMensuelBrut)) * 12);
    var leave = calculatePaidLeave(p, fixeAnnuel);
    var icp = p.icpActive ? round2(fixeAnnuel * 0.10) : 0;
    var brutFixe = round2(fixeAnnuel + icp);
    var prime = round2(pos(num(p.primeJour)) * pos(num(p.jours)));
    var brutTotal = round2(brutFixe + prime);
    var cTotal = contrib(brutTotal), cFixe = contrib(brutFixe);
    return {
      mode: simple ? 'simple' : 'detail', fixeAnnuel: fixeAnnuel, icp: icp, brutFixe: brutFixe, prime: prime, brutTotal: brutTotal,
      leave: leave, contribTotal: cTotal, contribFixe: cFixe,
      netMensuelEstime: round2(cFixe.netAvantImpot / 12), netAnnuelFixe: cFixe.netAvantImpot,
      coutEmployeur: cTotal.coutEmployeur
    };
  }
  function calculateEmployerCost(sal) { return sal.coutEmployeur; }

  function salaryTaxBase(brut, contrib, p, rules) {
    var avant = pos(brut - contrib.deductibles);
    var abatt;
    if (p.fraisReelsOn) abatt = Math.min(avant, pos(num(p.fraisReels)));
    else abatt = Math.min(avant, clamp(avant * 0.10, rules.abattement10.min, rules.abattement10.max));
    return { avant: round2(avant), abattement: round2(abatt), net: round2(pos(avant - abatt)), fraisReels: !!p.fraisReelsOn };
  }

  /** Revenu net disponible = revenu brut perçu – prélèvements personnels. */
  function calculateNetAvailableIncome(o) {
    return round2(num(o.brut) - num(o.cotisationsSalariales) - num(o.prelevementsSociaux) - num(o.impotRevenu) - num(o.autres));
  }

  function socialOf(p) {
    return { atmp: num(p.atmp, SOCIAL_DEFAULTS.atmp), fnal: num(p.fnal, SOCIAL_DEFAULTS.fnal),
      formation: num(p.formation, SOCIAL_DEFAULTS.formation), reduits: !!p.reduits };
  }
  function foyerOf(p) {
    return { parts: Math.max(1, num(p.parts, 1)), situation: p.situation === 'couple' ? 'couple' : 'seul',
      autresRevenus: pos(num(p.autresRevenus)), includeAutres: p.includeAutres !== false };
  }

  /* ---------- 8. éligibilité à l'option IR (art. 239 bis AB CGI) ---------- */
  function checkIREligibility(p, ca) {
    var issues = [];
    if (num(p.irAge) >= 5) issues.push('La société doit avoir moins de 5 ans d’existence au moment de l’option.');
    if (num(p.irExercices) >= 5) issues.push('L’option dure 5 exercices au maximum et n’est pas renouvelable : durée épuisée.');
    if (num(p.irEffectif) >= 50) issues.push('L’effectif doit être inférieur à 50 salariés.');
    if (ca >= 10000000) issues.push('Le chiffre d’affaires (ou le total de bilan) doit rester inférieur à 10 M€.');
    if (!p.irActiviteOK) issues.push('L’activité doit être commerciale, artisanale, libérale, agricole ou industrielle (hors gestion de patrimoine).');
    if (!p.irAssocieUnique) issues.push('Le capital doit être détenu à au moins 50 % par des personnes physiques et à 34 % au moins par des dirigeants.');
    return { ok: issues.length === 0, issues: issues };
  }

  /* ---------- constructeurs de lignes d'affichage ---------- */
  function R(label, value, o) { o = o || {}; return { label: label, value: value, fmt: o.fmt || 'eur', kind: o.kind || '', tag: o.tag || '', tip: o.tip || '', strong: !!o.strong }; }

  function baseResult(id, name, short, ca, charges) {
    var benef = round2(ca - charges);
    return { id: id, name: name, short: short, eligible: true, eligibleIssues: [], warnings: [], notes: [], steps: [],
      ca: ca, charges: round2(charges), beneficeAvantImpot: benef, cotisations: 0, is: 0, ir: 0, ps: 0, autres: 0,
      brutVerse: 0, revenuNet: 0, tresorerie: 0 };
  }
  function finalize(r) {
    r.totalTaxes = round2(r.cotisations + r.is + r.ir + r.ps + r.autres);
    r.tauxPrelevement = r.beneficeAvantImpot > 0 ? round2(r.totalTaxes / r.beneficeAvantImpot * 100) : 0;
    r.rendementCA = r.ca > 0 ? round2(r.revenuNet / r.ca * 100) : 0;
    r.revenuMensuel = round2(r.revenuNet / 12);
    r.patrimoineTotal = round2(r.revenuNet + r.tresorerie);
    r.identiteEcart = round2(r.beneficeAvantImpot - r.totalTaxes - r.revenuNet - r.tresorerie);
    return r;
  }

  /* ---------- scénario 1 : SASU à l'IR ---------- */
  function simulateIR(p, rules, ca, foyer) {
    var charges = pos(num(p.charges));
    var r = baseResult('ir', 'SASU – Impôt sur le revenu (IR)', 'SASU à l’IR', ca, charges);
    var resultat = r.beneficeAvantImpot;
    var elig = checkIREligibility(p, ca);
    r.eligible = elig.ok; r.eligibleIssues = elig.issues;
    var taxeRate = p.taxePerso ? clamp(num(p.taxePersoTaux, 9), 0, 100) / 100 : 0;
    var taxe = round2(pos(resultat) * taxeRate);
    var aDeclarer = round2(resultat - taxe);
    var psRate = p.psMode === 'perso' ? clamp(num(p.psPerso), 0, 100) / 100 : rules.psCapital;
    var irm = marginalIncomeTax(foyer, rules, pos(aDeclarer), pos(aDeclarer));
    var ps = round2(pos(aDeclarer) * psRate);
    var net = pos(aDeclarer) > 0 ? round2(aDeclarer - irm.ir - irm.cehr - ps) : 0;
    var netInitial = pos(aDeclarer) > 0 ? round2(aDeclarer - irm.ir - irm.cehr) : 0;

    r.is = 0; r.ir = irm.ir; r.ps = ps; r.autres = round2(taxe + irm.cehr);
    r.brutVerse = round2(pos(aDeclarer)); r.revenuNet = net;
    r.tresorerie = resultat > 0 ? 0 : resultat;
    r.alt = { label: 'Variante « formule initiale » (sans prélèvements sociaux)', revenuNet: netInitial };
    if (resultat <= 0) r.warnings.push('Résultat négatif ou nul : aucun impôt n’est calculé. Le déficit éventuel n’est pas imputé sur les autres revenus du foyer (non couvert).');
    if (!elig.ok) r.warnings.push('Option IR non accessible dans la configuration saisie : ' + elig.issues.join(' '));
    if (p.psMode === 'perso') r.warnings.push('Taux de prélèvements sociaux personnalisé : hypothèse de l’utilisateur, non conforme à la position administrative par défaut.');
    r.notes.push('Hypothèse : le président n’est pas rémunéré et retire la totalité du résultat. Une rémunération du mandat modifierait le régime social applicable (non couvert).');
    r.steps = [
      { title: '1. Résultat de la société', rows: [
        R('Chiffre d’affaires annuel', ca), R('Charges annuelles', -charges, { kind: 'neg' }),
        R('Résultat net avant impôt', resultat, { strong: true, tag: 'legal', tip: 'CA annuel – charges annuelles. À l’IR, la totalité du résultat est imposée chez l’associé, distribuée ou non.' })] },
      { title: '2. Prélèvement personnalisé (hypothèse)', rows: [
        R('Taxe personnalisée (' + (p.taxePerso ? (taxeRate * 100) + ' %' : 'désactivée') + ')', -taxe, { kind: 'neg', tag: 'hyp', tip: 'Hypothèse de simulation fournie par l’utilisateur. Ce n’est pas une taxe BNC légalement obligatoire ni un taux réglementaire applicable à une SASU.' }),
        R('Résultat à déclarer à l’impôt', aDeclarer, { strong: true })] },
      { title: '3. Impôt sur le revenu du foyer', rows: [
        R('Revenu imposable du foyer avec ce résultat', irm.with.revenu, { tag: 'legal' }),
        R('Quotient familial (revenu ÷ parts)', irm.with.quotient, { tag: 'legal' }),
        R('Impôt du foyer sans ce résultat', irm.without.total, { tag: 'legal' }),
        R('Impôt du foyer avec ce résultat', irm.with.total, { tag: 'legal', tip: 'Barème progressif par tranches, quotient familial, plafonnement, décote, CEHR le cas échéant.' }),
        R('Décote appliquée (foyer avec)', irm.with.decote, { tag: 'legal' }),
        R('Impôt supplémentaire sur le revenu', irm.ir, { kind: 'neg', strong: true, tag: 'legal', tip: 'Impôt du foyer avec – impôt du foyer sans. Seul l’impôt réellement généré par l’activité est retenu.' })] },
      { title: '4. Prélèvements sociaux sur le bénéfice', rows: [
        R('Taux (' + (p.psMode === 'perso' ? 'personnalisé' : 'revenus du patrimoine') + ')', psRate * 100, { fmt: 'pct', tag: p.psMode === 'perso' ? 'hyp' : 'approx', tip: 'Réponse ministérielle n° 12673 (JOAN 02/06/2026) : le bénéfice d’une SASU à l’IR dont le président n’est pas rémunéré relève des prélèvements sur les revenus du patrimoine. Taux 2026 de 18,6 % repris de commentaires de praticiens : à confirmer.' }),
        R('Prélèvements sociaux', -ps, { kind: 'neg', strong: true })] },
      { title: '5. Résultat final', rows: [
        R('Revenu net disponible', net, { strong: true, kind: 'pos', tip: 'Résultat à déclarer – impôt supplémentaire – prélèvements sociaux.' }),
        R('Variante sans prélèvements sociaux (formule initiale)', netInitial, { tag: 'hyp', tip: 'Conservée à titre de comparaison : Résultat à déclarer – impôt supplémentaire.' }),
        R('Trésorerie conservée en société', r.tresorerie)] }
    ];
    return finalize(r);
  }

  /* ---------- scénarios 2 et 3 : SASU à l'IS + dividendes ---------- */
  function isSteps(r, p, ca, charges, benef, isc, apres, dist) {
    return [
      { title: '1. Résultat de l’entreprise', rows: [
        R('Chiffre d’affaires annuel', ca), R('Charges annuelles', -charges, { kind: 'neg' }),
        R('Bénéfice avant IS', benef, { strong: true, tag: 'legal' })] },
      { title: '2. Impôt sur les sociétés', rows: isc.tranches.map(function (t) {
          return R('IS à ' + (t.taux * 100) + ' % sur ' + t.base.toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' €', -t.montant, { kind: 'neg', tag: 'legal' });
        }).concat([R('Impôt sur les sociétés', -isc.is, { kind: 'neg', strong: true, tag: 'legal', tip: p.isReduit ? '15 % jusqu’à 42 500 € de bénéfice si les conditions du taux réduit sont remplies, 25 % au-delà (art. 219 CGI).' : '25 % sur la totalité du bénéfice (conditions du taux réduit non remplies).' })]) },
      { title: '3. Résultat après IS et dividendes', rows: [
        R('Résultat après IS (base théorique)', apres, { strong: true, tag: 'legal', tip: 'Montant maximal théorique avant pertes antérieures, réserves et autres contraintes de distribution.' }),
        R('Pertes antérieures imputées', -dist.pertes, { kind: 'neg', tag: 'hyp' }),
        R('Dotation à la réserve légale', -dist.reserveLegale, { kind: 'neg', tag: 'hyp', tip: 'Non obligatoire pour une SAS sauf clause des statuts : désactivée par défaut.' }),
        R('Montant distribuable', dist.distribuable, { tag: 'legal' }),
        R('Dividendes bruts distribués', dist.dividende, { strong: true, tag: 'hyp' })] }
    ];
  }
  function simulateIS(p, rules, ca, foyer, flat) {
    var charges = pos(num(p.charges));
    var r = flat
      ? baseResult('flat', 'SASU – IS + dividendes avec flat tax', 'IS + flat tax', ca, charges)
      : baseResult('bareme', 'SASU – IS + dividendes au barème progressif IR', 'IS + barème IR', ca, charges);
    var benef = r.beneficeAvantImpot;
    var isc = calculateCorporateTax(benef, p.isReduit);
    var apres = round2(benef - isc.is);
    var dist = calculateDistribution(apres, p);
    var steps = isSteps(r, p, ca, charges, benef, isc, apres, dist);
    if (benef <= 0) r.warnings.push('Résultat négatif ou nul : aucun IS et aucune distribution possible.');
    if (dist.capped) r.warnings.push('Le montant saisi dépasse le montant distribuable : il a été plafonné à ' + dist.distribuable.toLocaleString('fr-FR') + ' €.');
    r.notes.push('Hypothèse : le président ne perçoit aucune rémunération, uniquement des dividendes (aucune cotisation sociale sur les dividendes d’un associé unique).');
    r.is = isc.is; r.brutVerse = dist.dividende;
    if (flat) {
      var ft = calculateFlatTax(dist.dividende, foyer, rules);
      r.ir = ft.ir; r.ps = ft.ps; r.autres = ft.cehrSupp; r.revenuNet = ft.net;
      steps.push({ title: '4. Flat tax (PFU)', rows: [
        R('Taux global PFU', ft.tauxGlobal * 100, { fmt: 'pct', tag: 'legal', tip: 'PFU = 12,8 % d’impôt sur le revenu + prélèvements sociaux (18,6 % en 2026, 17,2 % en 2025).' }),
        R('Impôt sur le revenu forfaitaire (12,8 %)', -ft.ir, { kind: 'neg', tag: 'legal' }),
        R('Prélèvements sociaux (' + (rules.psCapital * 100).toFixed(1).replace('.', ',') + ' %)', -ft.ps, { kind: 'neg', tag: 'legal' }),
        R('Flat tax totale', -(ft.ir + ft.ps), { kind: 'neg', strong: true }),
        R('Contribution hauts revenus (si applicable)', -ft.cehrSupp, { kind: 'neg', tag: 'legal' })] });
      r.notes.push('Le PFU est le régime par défaut. L’option pour le barème progressif (case 2OP) peut être plus intéressante selon le foyer : voir le scénario « barème IR ».');
    } else {
      var dt = calculateDividendTax(dist.dividende, foyer, rules);
      r.ir = dt.irSupp; r.ps = dt.ps; r.autres = dt.cehrSupp; r.revenuNet = dt.net;
      steps.push({ title: '4. Imposition au barème progressif', rows: [
        R('Dividendes bruts', dt.brut),
        R('Abattement de 40 %', -dt.abattement, { tag: 'legal', tip: 'Abattement de 40 % sur les dividendes éligibles (art. 158-3-2° CGI). Les prélèvements sociaux ne bénéficient pas de cet abattement.' }),
        R('Base imposable des dividendes (60 %)', dt.baseImposable, { tag: 'legal' }),
        R('CSG déductible (6,8 % du brut)', -dt.csgDeductible, { tag: 'legal', tip: 'La part de CSG de 1,4 point ajoutée en 2026 n’est pas déductible.' }),
        R('Revenu ajouté au foyer', dt.ajoutRevenu, { tag: 'legal' }),
        R('Impôt sur le revenu du foyer sans dividendes', dt.marginal.without.total),
        R('Impôt sur le revenu du foyer avec dividendes', dt.marginal.with.total),
        R('Impôt supplémentaire sur le revenu', -dt.irSupp, { kind: 'neg', strong: true, tag: 'legal' }),
        R('Prélèvements sociaux (' + (rules.psCapital * 100).toFixed(1).replace('.', ',') + ' % du brut)', -dt.ps, { kind: 'neg', tag: 'legal' }),
        R('Contribution hauts revenus (si applicable)', -dt.cehrSupp, { kind: 'neg', tag: 'legal' })] });
      r.notes.push('Option globale pour le barème progressif (case 2OP) : elle s’applique à l’ensemble des revenus mobiliers du foyer ; seuls les dividendes de la société sont simulés ici.');
    }
    r.tresorerie = round2(apres - dist.dividende);
    steps.push({ title: '5. Résultat final', rows: [
      R('Dividendes nets disponibles personnellement', r.revenuNet, { strong: true, kind: 'pos' }),
      R('Trésorerie conservée dans la société', r.tresorerie, { tip: 'Résultat après IS non distribué. Elle appartient à la société, pas à vous, jusqu’à distribution.' }),
      R('Écart : résultat de la société – revenu personnel', round2(apres - r.revenuNet), { tip: 'Différence entre le résultat après IS (société) et ce que vous percevez réellement.' })] });
    r.steps = steps;
    return finalize(r);
  }

  /* ---------- scénario 4 : salaire + prime ---------- */
  function simulateSalary(p, rules, ca, foyer) {
    var charges = pos(num(p.charges));
    var r = baseResult('salaire', 'Rémunération salariale – Salaire fixe + prime journalière', 'Salaire + prime', ca, charges);
    var sal = calculateSalary(p, rules);
    var ct = sal.contribTotal, cf = sal.contribFixe;
    var conv = !!p.primeConventionnelle;
    var tb = conv ? salaryTaxBase(sal.brutFixe, cf, p, rules) : salaryTaxBase(sal.brutTotal, ct, p, rules);
    var irm = marginalIncomeTax(foyer, rules, tb.net, tb.net);
    var primeNetteSociale = round2(sal.prime - (ct.salarialTotal - cf.salarialTotal));
    var net = calculateNetAvailableIncome({ brut: sal.brutTotal, cotisationsSalariales: ct.cotisationsSalariales, prelevementsSociaux: ct.csgCrds, impotRevenu: irm.ir, autres: irm.cehr });
    var benefApresSalaire = round2(ca - charges - sal.coutEmployeur);
    var isc = calculateCorporateTax(benefApresSalaire, p.isReduit);
    r.cotisations = round2(ct.cotisationsPatronales + ct.cotisationsSalariales);
    r.ps = ct.csgCrds; r.ir = irm.ir; r.autres = irm.cehr; r.is = isc.is;
    r.brutVerse = sal.brutTotal; r.revenuNet = net;
    r.tresorerie = round2(benefApresSalaire - isc.is);
    if (benefApresSalaire < 0) r.warnings.push('La rémunération (coût employeur complet) dépasse la capacité de l’entreprise : le résultat de la société est négatif.');
    if (conv) r.warnings.push('Mode conventionnel actif : la prime est ajoutée après impôt. Ce n’est pas le traitement fiscal réel (la prime est imposable). Le calcul conforme est affiché en variante.');
    if (sal.mode === 'simple') r.warnings.push('Mode simplifié : le ratio brut/net et le taux patronal sont des approximations saisies, pas un calcul réglementaire.');
    r.notes.push('Hypothèse : le résultat restant après IS reste dans la société (aucune distribution complémentaire). Le président de SASU ne cotise pas à l’assurance chômage et ne bénéficie pas de la réduction générale.');
    // variante conforme si mode conventionnel
    var legalNet = net;
    if (conv) {
      var tbL = salaryTaxBase(sal.brutTotal, ct, p, rules);
      var irL = marginalIncomeTax(foyer, rules, tbL.net, tbL.net);
      legalNet = calculateNetAvailableIncome({ brut: sal.brutTotal, cotisationsSalariales: ct.cotisationsSalariales, prelevementsSociaux: ct.csgCrds, impotRevenu: irL.ir, autres: irL.cehr });
      r.alt = { label: 'Variante conforme au droit (prime imposée)', revenuNet: legalNet };
    }
    var cl = sal.leave;
    r.contribLines = ct.lines;
    r.steps = [
      { title: '1. Salaire annuel', rows: [
        R('Salaire mensuel brut', num(p.salaireMensuelBrut)),
        R('Salaire annuel brut (× 12)', sal.fixeAnnuel, { strong: true }),
        R('Salaire mensuel net estimé (avant impôt)', sal.netMensuelEstime, { tag: sal.mode === 'simple' ? 'approx' : 'approx', tip: sal.mode === 'simple' ? 'Brut × ratio indicatif saisi (81 % par défaut). Approximation, pas une règle universelle.' : 'Calculé ligne par ligne avec les taux du régime général (assimilé salarié). Les taux restent à confirmer sur mon-entreprise.urssaf.fr.' }),
        R('Salaire annuel net estimé (avant impôt)', sal.netAnnuelFixe, { tag: 'approx' }),
        R('Indemnité compensatrice de congés (option)', sal.icp, { tag: 'hyp' })] },
      { title: '2. Congés payés', rows: [
        R('Jours de congés acquis par mois', cl.parMois, { fmt: 'num' }),
        R('Jours de congés annuels', cl.joursAnnuels, { fmt: 'num' }),
        R('Droit légal de référence (jours ouvrables)', cl.legalOuvrables, { fmt: 'num', tag: 'legal', tip: '2,5 jours ouvrables par mois travaillé, soit 30 jours ouvrables par an (art. L3141-3 du Code du travail).' }),
        R('Part du salaire fixe correspondant aux congés', cl.valeurIncluse, { tag: 'approx', tip: 'Information seulement : un salarié mensualisé perçoit son salaire pendant ses congés. Cette valeur est DÉJÀ comprise dans les 12 mensualités et n’est jamais ajoutée au coût.' })] },
      { title: '3. Prime journalière', rows: [
        R('Prime journalière brute', num(p.primeJour)), R('Jours travaillés', num(p.jours), { fmt: 'num' }),
        R('Prime annuelle brute', sal.prime, { strong: true, tag: 'legal', tip: 'La prime est un revenu salarial imposable et soumis aux cotisations sociales.' })] },
      { title: '4. Cotisations et coût employeur', rows: [
        R('Rémunération brute totale (fixe + prime)', sal.brutTotal, { strong: true }),
        R('Cotisations salariales', -ct.cotisationsSalariales, { kind: 'neg', tag: 'approx' }),
        R('CSG / CRDS', -ct.csgCrds, { kind: 'neg', tag: 'legal' }),
        R('Cotisations patronales', -ct.cotisationsPatronales, { kind: 'neg', tag: 'approx', tip: 'Taux du régime général applicables à un président de SASU (hors assurance chômage). AT/MP, FNAL et formation sont modifiables.' }),
        R('Coût employeur annuel', sal.coutEmployeur, { strong: true })] },
      { title: '5. Impôt sur le revenu', rows: [
        R('Rémunération brute imposée', conv ? sal.brutFixe : sal.brutTotal),
        R('Cotisations déductibles (dont CSG 6,8 %)', -(conv ? cf.deductibles : ct.deductibles), { kind: 'neg', tag: 'legal' }),
        R(tb.fraisReels ? 'Frais réels' : 'Abattement forfaitaire de 10 %', -tb.abattement, { kind: 'neg', tag: 'legal', tip: 'Abattement de 10 % (minimum ' + rules.abattement10.min + ' €, maximum ' + rules.abattement10.max + ' €) ou frais réels si l’option est activée.' }),
        R('Revenu net imposable', tb.net, { tag: 'legal' }),
        R('Impôt supplémentaire sur le revenu', -irm.ir, { kind: 'neg', strong: true, tag: conv ? 'hyp' : 'legal' })] },
      { title: '6. Résultat final', rows: [
        R('Revenu net après impôt', net, { strong: true, kind: 'pos', tip: 'Brut – cotisations salariales – CSG/CRDS – impôt supplémentaire' + (conv ? ' (mode conventionnel : prime ajoutée après impôt)' : '') + '.' }),
        R('Bénéfice avant IS après coût employeur complet', benefApresSalaire, { tag: 'legal' }),
        R('Impôt sur les sociétés', -isc.is, { kind: 'neg', tag: 'legal' }),
        R('Trésorerie restante dans l’entreprise', r.tresorerie)] }
    ];
    r.salaire = sal; r.primeNetteSociale = primeNetteSociale;
    return finalize(r);
  }

  /* ---------- classement ---------- */
  function rankScenarios(sims, opts) {
    opts = opts || {};
    var out = sims.map(function (s) { return Object.assign({}, s, { included: s.eligible || !!opts.forceIneligible }); });
    var inc = out.filter(function (s) { return s.included; });
    inc.sort(function (a, b) { return b.revenuNet - a.revenuNet; });
    var best = inc.length ? inc[0].revenuNet : 0, worst = inc.length ? inc[inc.length - 1].revenuNet : 0;
    var range = best - worst;
    inc.forEach(function (s, i) {
      s.rank = i + 1;
      var rel = range > 0.005 ? (s.revenuNet - worst) / range : 1;
      s.tier = i === 0 ? 'best' : rel >= 0.66 ? 'vgood' : rel >= 0.40 ? 'mid' : rel >= 0.15 ? 'low' : 'worst';
      if (i === inc.length - 1 && inc.length > 1 && range > 0.005) s.tier = 'worst';
      s.medal = i === 0 ? '🏆' : i === 1 ? '🥈' : i === 2 ? '🥉' : '';
      s.warnBadge = (i === inc.length - 1 && inc.length > 1 && range > 0.005);
      s.ecartVsBest = round2(s.revenuNet - best);
    });
    out.forEach(function (s) {
      if (!s.included) { s.rank = null; s.tier = 'excluded'; s.medal = ''; s.warnBadge = false; s.ecartVsBest = round2(s.revenuNet - best); }
    });
    return out;
  }

  /* ---------- comparaison ---------- */
  function compareScenarios(p) {
    var rules = getRules(p.year);
    var foyer = foyerOf(p);
    var ca = calculateAnnualRevenue(p);
    var sims = [simulateIR(p, rules, ca, foyer), simulateIS(p, rules, ca, foyer, false), simulateIS(p, rules, ca, foyer, true), simulateSalary(p, rules, ca, foyer)];
    var ranked = rankScenarios(sims, { forceIneligible: !!p.irForcer });
    var inc = ranked.filter(function (s) { return s.included; }).sort(function (a, b) { return a.rank - b.rank; });
    return { rules: rules, ca: ca, foyer: foyer, sims: ranked, ordered: inc, best: inc[0] || null, worst: inc.length ? inc[inc.length - 1] : null };
  }

  /* ---------- analyses de sensibilité ---------- */
  function withParams(p, over) { return Object.assign({}, p, over); }
  function netsFor(p) { var c = compareScenarios(p); return c.sims.map(function (s) { return { id: s.id, net: s.revenuNet, included: s.included, tier: s.tier, rank: s.rank }; }); }

  function sensitivityDays(p, daysList) {
    return daysList.map(function (d) {
      var c = compareScenarios(withParams(p, { jours: d }));
      return { jours: d, ca: c.ca, nets: c.sims.map(function (s) { return { id: s.id, net: s.revenuNet, tier: s.tier, rank: s.rank, included: s.included }; }), bestId: c.best ? c.best.id : null };
    });
  }
  /** Fait varier un paramètre (tjm, jours, charges, salaireMensuelBrut, primeJour) par facteurs multiplicatifs. */
  function sensitivityParam(p, key, factors) {
    return factors.map(function (f) {
      var v = round2(num(p[key]) * f);
      var c = compareScenarios(withParams(p, (function () { var o = {}; o[key] = v; return o; })()));
      return { factor: f, value: v, ca: c.ca, nets: c.sims.map(function (s) { return { id: s.id, net: s.revenuNet, tier: s.tier, rank: s.rank, included: s.included }; }), bestId: c.best ? c.best.id : null };
    });
  }
  /** Seuils de rentabilité fiscale : meilleure option et croisements selon le chiffre d'affaires (charges fixes). */
  function findThresholds(p, o) {
    o = o || {};
    var from = o.from || 10000, to = o.to || 300000, step = o.step || 2000;
    var pts = [];
    for (var ca = from; ca <= to; ca += step) {
      var c = compareScenarios(withParams(p, { caOverride: ca }));
      pts.push({ ca: ca, nets: c.sims.map(function (s) { return s.revenuNet; }), inc: c.sims.map(function (s) { return s.included; }), bestId: c.best ? c.best.id : null });
    }
    var ids = ['ir', 'bareme', 'flat', 'salaire'];
    var segments = [];
    pts.forEach(function (pt) {
      var last = segments[segments.length - 1];
      if (last && last.id === pt.bestId) last.to = pt.ca; else segments.push({ id: pt.bestId, from: pt.ca, to: pt.ca });
    });
    var crossings = [];
    for (var i = 0; i < 4; i++) for (var j = i + 1; j < 4; j++) {
      var list = [];
      for (var k = 1; k < pts.length; k++) {
        if (!pts[k].inc[i] || !pts[k].inc[j] || !pts[k - 1].inc[i] || !pts[k - 1].inc[j]) continue;
        var d0 = pts[k - 1].nets[i] - pts[k - 1].nets[j], d1 = pts[k].nets[i] - pts[k].nets[j];
        if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) {
          var t = d0 / (d0 - d1);
          list.push({ ca: Math.round(pts[k - 1].ca + t * (pts[k].ca - pts[k - 1].ca)), aboveWinner: d1 > 0 ? ids[i] : ids[j], belowWinner: d1 > 0 ? ids[j] : ids[i] });
        }
      }
      crossings.push({ a: ids[i], b: ids[j], points: list });
    }
    return { points: pts, segments: segments, crossings: crossings };
  }

  /* ---------- analyse et recommandations (texte) ---------- */
  function buildInsights(cmp, p) {
    var out = [], eur = function (x) { return Math.round(x).toLocaleString('fr-FR') + ' €'; };
    var best = cmp.best;
    if (!best) return ['Aucune option comparable avec les paramètres actuels.'];
    var ord = cmp.ordered;
    ord.slice(1).forEach(function (s) {
      var diff = best.revenuNet - s.revenuNet;
      out.push(best.name.replace(/^SASU – /, 'La SASU – ').replace(/^Rémunération salariale – /, 'La rémunération salariale – ') + ' permet de conserver ' + eur(diff) + ' de plus par an (revenu net personnel) que « ' + s.short + ' ».');
    });
    if (ord.length > 1 && best.revenuNet > 0) {
      var gap = (best.revenuNet - ord[1].revenuNet) / best.revenuNet;
      if (gap < 0.03) out.push('L’écart entre les deux premières solutions est inférieur à 3 % : le choix dépend davantage de la protection sociale, de la trésorerie conservée et de la stabilité des règles que du revenu net.');
    }
    cmp.sims.forEach(function (s) {
      if (s.included && s.id !== best.id && s.tresorerie > best.tresorerie + 1000 && s.tresorerie > 0)
        out.push('« ' + s.short + ' » laisse ' + eur(s.tresorerie) + ' en société, contre ' + eur(Math.max(0, best.tresorerie)) + ' pour la meilleure option sur le revenu net : à prendre en compte si la trésorerie sera réinvestie.');
    });
    var ir = cmp.sims[0];
    if (!ir.eligible) out.push('L’option IR de la SASU est exclue du classement : ' + ir.eligibleIssues.join(' ') + ' Cochez « Inclure malgré tout » pour la comparer à titre indicatif.');
    if (ir.eligible && best.id === 'ir') out.push('La SASU à l’IR est limitée à 5 exercices et irréversible une fois abandonnée : vérifiez la situation après cette période.');
    if (cmp.rules.provisional) out.push('Le barème utilisé pour 2026 est provisoire (loi de finances 2027 en cours d’adoption). Les résultats seront à recalculer après promulgation.');
    var sal = cmp.sims[3];
    if (sal.warnings.length) out.push('Scénario salaire : ' + sal.warnings[0]);
    out.push('Protection sociale : seul le salaire ouvre des droits à retraite et à prestations. Les dividendes et le bénéfice de la SASU à l’IR n’en ouvrent pas ou très peu : ce critère n’est pas chiffré dans le classement.');
    return out;
  }

  /* ---------- export ---------- */
  var api = {
    VERIF: VERIF, RULES: RULES, COMMON: COMMON, SOCIAL_DEFAULTS: SOCIAL_DEFAULTS, round2: round2, num: num,
    getRules: getRules, calculateAnnualRevenue: calculateAnnualRevenue, calculateCorporateTax: calculateCorporateTax,
    calculatePersonalIncomeTax: calculatePersonalIncomeTax, marginalIncomeTax: marginalIncomeTax,
    calculateDividendTax: calculateDividendTax, calculateFlatTax: calculateFlatTax, calculateDistribution: calculateDistribution,
    calculateSalary: calculateSalary, calculateEmployerContributions: calculateEmployerContributions,
    calculateEmployerCost: calculateEmployerCost, calculatePaidLeave: calculatePaidLeave,
    calculateNetAvailableIncome: calculateNetAvailableIncome, checkIREligibility: checkIREligibility,
    compareScenarios: compareScenarios, rankScenarios: rankScenarios, sensitivityDays: sensitivityDays,
    sensitivityParam: sensitivityParam, findThresholds: findThresholds, buildInsights: buildInsights
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FiscalEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
