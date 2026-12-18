// @ts-nocheck
/* Interface React (sans JSX). Aucun calcul fiscal ici : tout vient de window.FiscalEngine. */
(function () {
  'use strict';
  var E = window.FiscalEngine;
  var h = React.createElement, useState = React.useState, useMemo = React.useMemo, useEffect = React.useEffect, useRef = React.useRef;

  var DEFAULTS = {
    year: '2026', tjm: 620, jours: 218, charges: 12000,
    parts: 1, situation: 'seul', autresRevenus: 0, includeAutres: true,
    taxePerso: false, taxePersoTaux: '9', psMode: 'patrimoine', psPerso: 0,
    irAge: 1, irExercices: 0, irEffectif: 0, irActiviteOK: true, irAssocieUnique: true, irForcer: false,
    isReduit: true, distMode: 'all', distPct: 100, distMontant: 0, pertes: 0,
    reserveLegaleOn: false, capital: 1000, reserveExistante: 0, reservesDistribuables: 0,
    salaireMensuelBrut: 3000, primeJour: 100, salaireMode: 'detail', ratioNet: 81, tauxPatronalSimple: 40,
    congesParMois: 2, icpActive: false, fraisReelsOn: false, fraisReels: 0, primeConventionnelle: false,
    atmp: 1, fnal: 0.10, formation: 0.55, reduits: false
  };
  var STORE = 'simulateur-sasu-v1';
  function loadState() {
    try { var s = window.localStorage.getItem(STORE); if (s) return Object.assign({}, DEFAULTS, JSON.parse(s)); } catch (e) {}
    return Object.assign({}, DEFAULTS);
  }
  function saveState(p) { try { window.localStorage.setItem(STORE, JSON.stringify(p)); } catch (e) {} }

  /* ---------- formats ---------- */
  var f0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  var f2 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function eur(x, d) { x = Number(x) || 0; if (Math.abs(x) < 0.005) x = 0; return (d === 2 ? f2 : f0).format(x); }
  function pct(x) { return (Math.round((Number(x) || 0) * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %'; }
  function fmtRow(r) {
    if (r.fmt === 'pct') return pct(r.value);
    if (r.fmt === 'num') return (Number(r.value) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
    return eur(r.value, 2);
  }
  var TAGS = { legal: ['Règle légale', 'Règle légale'], hyp: ['Hypothèse', 'Hypothèse personnelle ou paramètre choisi'], approx: ['Approx.', 'Approximation ou taux à confirmer'], nc: ['Non couvert', 'Non couvert par les données disponibles'] };
  var NAMES = { ir: 'SASU à l’IR', bareme: 'IS + dividendes au barème IR', flat: 'IS + flat tax', salaire: 'Salaire + prime' };
  var ORDER = ['ir', 'bareme', 'flat', 'salaire'];

  /* ---------- briques ---------- */
  function Tip(props) {
    var st = useState(false), open = st[0], setOpen = st[1];
    return h('span', { className: 'tip' + (open ? ' open' : '') },
      h('button', { type: 'button', className: 'tipbtn', 'aria-label': 'Afficher l’explication', onClick: function (ev) { ev.preventDefault(); setOpen(!open); }, onBlur: function () { setOpen(false); } }, 'i'),
      h('span', { className: 'tipbox', role: 'tooltip' }, props.text));
  }
  function Field(o) {
    var id = 'f-' + o.k, v = o.p[o.k], control;
    if (o.type === 'select') {
      control = h('select', { id: id, value: v, onChange: function (e) { o.set(o.k, e.target.value); } },
        o.options.map(function (op) { return h('option', { key: op[0], value: op[0] }, op[1]); }));
    } else if (o.type === 'bool') {
      control = h('select', { id: id, value: v ? '1' : '0', onChange: function (e) { o.set(o.k, e.target.value === '1'); } },
        h('option', { value: '1' }, o.yes || 'Oui'), h('option', { value: '0' }, o.no || 'Non'));
    } else {
      control = h('div', { className: 'inwrap' },
        h('input', { id: id, type: 'number', inputMode: 'decimal', step: o.step || 'any', min: o.min, value: v, onChange: function (e) { o.set(o.k, e.target.value); } }),
        o.unit ? h('span', { className: 'unit' }, o.unit) : null);
    }
    return h('div', { className: 'field' }, h('div', { className: 'lblrow' }, h('label', { htmlFor: id }, o.label), o.tip ? h(Tip, { text: o.tip }) : null), control);
  }
  function Check(o) {
    var id = 'c-' + o.k;
    return h('div', { className: 'check' },
      h('input', { id: id, type: 'checkbox', checked: !!o.p[o.k], onChange: function (e) { o.set(o.k, e.target.checked); } }),
      h('label', { htmlFor: id }, o.label), o.tip ? h(Tip, { text: o.tip }) : null);
  }
  function Row(r, i) {
    return h('div', { key: i, className: 'row' + (r.strong ? ' strong' : '') },
      h('span', { className: 'rl' }, r.label,
        r.tag ? h('span', { className: 'tag tag-' + r.tag, title: TAGS[r.tag][1] }, TAGS[r.tag][0]) : null,
        r.tip ? h(Tip, { text: r.tip }) : null),
      h('span', { className: 'rv ' + (r.kind || '') }, fmtRow(r)));
  }
  function Section(o) {
    return h('section', { id: o.id, className: 'sec' },
      h('div', { className: 'sechead' }, h('h2', null, o.title), o.lead ? h('p', { className: 'lead' }, o.lead) : null), o.children);
  }
  function Alert(o) { return h('div', { className: 'alert alert-' + (o.kind || 'warn'), role: o.kind === 'info' ? 'note' : 'alert' }, o.children); }
  function useWidth() {
    var ref = useRef(null), st = useState(640), w = st[0], setW = st[1];
    useEffect(function () {
      var el = ref.current; if (!el) return;
      var upd = function () { setW(Math.max(260, el.clientWidth)); }; upd();
      var ro = null;
      if (window.ResizeObserver) { ro = new ResizeObserver(upd); ro.observe(el); } else window.addEventListener('resize', upd);
      return function () { if (ro) ro.disconnect(); else window.removeEventListener('resize', upd); };
    }, []);
    return [ref, w];
  }

  /* ---------- cartes de simulation ---------- */
  function Badges(s) {
    return h('div', { className: 'badges' },
      s.medal ? h('span', { className: 'medal', title: 'Rang ' + s.rank }, s.medal) : null,
      s.rank === 1 ? h('span', { className: 'badge badge-best' }, 'MEILLEURE OPTION') : null,
      s.warnBadge ? h('span', { className: 'badge badge-worst' }, '⚠️ La moins avantageuse') : null,
      !s.included ? h('span', { className: 'badge badge-out' }, s.eligible ? 'Exclue' : 'Option non accessible') : null);
  }
  function ContribTable(s) {
    if (!s.contribLines || !s.contribLines.length) return null;
    var ct = s.salaire.contribTotal;
    return h('details', { className: 'detail' },
      h('summary', null, 'Détail des cotisations du président (brut total ' + eur(ct.brut, 2) + ')'),
      h('div', { className: 'tablewrap' }, h('table', { className: 'mini' },
        h('thead', null, h('tr', null, ['Cotisation', 'Assiette', 'Salarié', 'Employeur', '€ salarié', '€ employeur'].map(function (t, i) { return h('th', { key: i, className: i ? 'num' : '' }, t); }))),
        h('tbody', null,
          s.contribLines.map(function (l) {
            return h('tr', { key: l.id }, h('td', null, l.label), h('td', { className: 'num' }, eur(l.base, 0)),
              h('td', { className: 'num' }, l.tauxSal ? l.tauxSal.toLocaleString('fr-FR') + ' %' : '–'), h('td', { className: 'num' }, l.tauxEmp ? l.tauxEmp.toLocaleString('fr-FR') + ' %' : '–'),
              h('td', { className: 'num' }, eur(l.sal, 2)), h('td', { className: 'num' }, eur(l.emp, 2)));
          }),
          h('tr', { key: 'csg' }, h('td', null, 'CSG déductible 6,8 % + non déductible 2,4 % + CRDS 0,5 %'), h('td', { className: 'num' }, eur(ct.csgBase, 0)), h('td', { className: 'num' }, '9,7 %'), h('td', { className: 'num' }, '–'), h('td', { className: 'num' }, eur(ct.csgCrds, 2)), h('td', { className: 'num' }, '–')),
          h('tr', { key: 'tot', className: 'tot' }, h('td', null, 'Total'), h('td', null), h('td', null), h('td', null), h('td', { className: 'num' }, eur(ct.salarialTotal, 2)), h('td', { className: 'num' }, eur(ct.patronalTotal, 2)))))),
      h('p', { className: 'small' }, 'Taux du régime général pour un président assimilé salarié, sans assurance chômage ni réduction générale. Prévoyance, mutuelle, versement mobilité et taxe d’apprentissage ne sont pas inclus. Vérifiez sur mon-entreprise.urssaf.fr.'));
  }
  function ScenarioCard(o) {
    var s = o.s;
    return h('article', { className: 'card sim tier-' + s.tier, id: 'sim-' + s.id },
      h('header', { className: 'simhead' }, h('h3', null, s.name), Badges(s)),
      o.params ? h('div', { className: 'simparams' }, o.params) : null,
      s.warnings.map(function (w, i) { return h(Alert, { key: 'w' + i, kind: 'warn' }, w); }),
      s.steps.map(function (st, i) {
        return h('div', { className: 'step', key: i }, h('h4', null, st.title), h('div', { className: 'rows' }, st.rows.map(Row)));
      }),
      s.alt ? h('div', { className: 'alt' }, h('span', null, s.alt.label), h('strong', null, eur(s.alt.revenuNet, 2))) : null,
      ContribTable(s),
      s.notes.map(function (n, i) { return h('p', { className: 'note', key: 'n' + i }, n); }));
  }

  /* ---------- tableau comparatif ---------- */
  function compareRows(c) {
    var g = function (k) { return function (s) { return s[k]; }; };
    return [
      ['Chiffre d’affaires annuel', g('ca')], ['Charges annuelles', g('charges')], ['Bénéfice avant impôt', g('beneficeAvantImpot')],
      ['Cotisations sociales', g('cotisations')], ['Impôt sur les sociétés', g('is')], ['Impôt sur le revenu', g('ir')],
      ['Prélèvements sociaux (CSG, CRDS, PS)', g('ps')], ['Autres prélèvements', g('autres')], ['Total des taxes et impôts', g('totalTaxes'), 'total'],
      ['Dividendes ou rémunérations bruts', g('brutVerse')], ['Revenu personnel net', g('revenuNet'), 'net'],
      ['Revenu personnel net mensuel moyen', g('revenuMensuel')],
      ['Trésorerie restante en société', g('tresorerie')], ['Revenu net + trésorerie société (information)', g('patrimoineTotal'), 'info'],
      ['Taux de prélèvement global (% du bénéfice avant impôt)', g('tauxPrelevement'), 'pct'], ['Rendement net (% du CA)', g('rendementCA'), 'pct']
    ];
  }
  function CompareTable(o) {
    var c = o.cmp, rows = compareRows(c);
    return h('div', { className: 'tablewrap' }, h('table', { className: 'cmp' },
      h('thead', null, h('tr', null, h('th', null, 'Indicateur'),
        c.sims.map(function (s) {
          return h('th', { key: s.id, className: 'num tier-' + s.tier + ' colhead' }, h('span', { className: 'ch-medal' }, s.medal || (s.warnBadge ? '⚠️' : '')), h('span', null, NAMES[s.id]),
            s.rank === 1 ? h('span', { className: 'badge badge-best small' }, 'MEILLEURE OPTION') : null,
            !s.included ? h('span', { className: 'badge badge-out small' }, 'Non accessible') : null);
        }))),
      h('tbody', null, rows.map(function (r, i) {
        return h('tr', { key: i, className: r[2] || '' }, h('th', { scope: 'row' }, r[0]),
          c.sims.map(function (s) {
            var v = r[1](s), cls = 'num' + (r[2] === 'net' ? ' tier-' + s.tier + ' netcell' : '') + (v < -0.004 ? ' negv' : '');
            return h('td', { key: s.id, className: cls }, r[2] === 'pct' ? pct(v) : eur(v, 2));
          }));
      }))));
  }

  /* ---------- synthèse ---------- */
  function SummaryCards(o) {
    var c = o.cmp, best = c.best;
    return h('div', { className: 'grid4' }, c.sims.map(function (s) {
      var diff = best ? s.revenuNet - best.revenuNet : 0;
      var line = !s.included ? 'Exclue du classement.' : (s.rank === 1 ? 'Meilleure option sur le revenu net.' :
        'Perte de ' + eur(-diff, 0) + ' par an par rapport à la meilleure option.');
      return h('div', { key: s.id, className: 'card kpi tier-' + s.tier },
        h('div', { className: 'kpihead' }, h('span', { className: 'kname' }, NAMES[s.id]), Badges(s)),
        h('div', { className: 'kbig' }, eur(s.revenuNet, 0), h('span', null, ' net par an')),
        h('dl', { className: 'kdl' },
          h('dt', null, 'Revenu net mensuel moyen'), h('dd', null, eur(s.revenuMensuel, 0)),
          h('dt', null, 'Total impôts et prélèvements'), h('dd', null, eur(s.totalTaxes, 0)),
          h('dt', null, 'Conservé sur le chiffre d’affaires'), h('dd', null, pct(s.rendementCA)),
          h('dt', null, 'Écart avec la meilleure option'), h('dd', { className: diff < -0.5 ? 'negv' : 'posv' }, diff < -0.5 ? eur(diff, 0) : '—'),
          h('dt', null, 'Trésorerie en société'), h('dd', null, eur(s.tresorerie, 0))),
        h('p', { className: 'kline' }, line));
    }));
  }

  /* ---------- graphiques ---------- */
  var SEG = [['charges', 'Charges', 'seg-charges'], ['cot', 'Cotisations sociales', 'seg-cot'], ['tax', 'Impôts (IS, IR, autres)', 'seg-tax'], ['ps', 'Prélèvements sociaux', 'seg-ps'], ['net', 'Revenu personnel net', 'seg-net'], ['tre', 'Trésorerie en société', 'seg-tre']];
  function Legend() { return h('ul', { className: 'legend' }, SEG.map(function (g) { return h('li', { key: g[0] }, h('i', { className: g[2] }), g[1]); })); }
  function StackedChart(o) {
    var sims = o.cmp.sims;
    var rows = sims.map(function (s) {
      var v = [s.charges, s.cotisations, s.is + s.ir + s.autres, s.ps, s.revenuNet, s.tresorerie].map(function (x) { return x > 0 ? x : 0; });
      return { s: s, v: v, tot: v.reduce(function (a, b) { return a + b; }, 0) };
    });
    var den = Math.max.apply(null, [o.cmp.ca].concat(rows.map(function (r) { return r.tot; })));
    if (!(den > 0)) return h('p', { className: 'small' }, 'Aucun chiffre d’affaires : saisissez un TJM et un nombre de jours.');
    return h('div', null, h(Legend), rows.map(function (r) {
      return h('div', { className: 'brow', key: r.s.id },
        h('div', { className: 'blabel' }, NAMES[r.s.id]),
        h('div', { className: 'bar', role: 'img', 'aria-label': NAMES[r.s.id] + ' : revenu net ' + eur(r.s.revenuNet, 0) + ' sur ' + eur(o.cmp.ca, 0) + ' de chiffre d’affaires' },
          r.v.map(function (x, i) { return x > 0 ? h('span', { key: i, className: SEG[i][2], style: { width: (x / den * 100) + '%' }, title: SEG[i][1] + ' : ' + eur(x, 0) }) : null; })),
        h('div', { className: 'bsub' }, 'Net ' + eur(r.s.revenuNet, 0) + ' · Trésorerie ' + eur(r.s.tresorerie, 0) + ' · Prélevé ' + eur(r.s.totalTaxes, 0)));
    }));
  }
  function RankBars(o) {
    var vals = o.cmp.sims.map(function (s) { return o.get(s); });
    var max = Math.max.apply(null, vals.concat([1]));
    return h('div', null, o.cmp.sims.map(function (s, i) {
      var v = vals[i];
      return h('div', { className: 'brow', key: s.id },
        h('div', { className: 'blabel' }, NAMES[s.id], s.medal ? ' ' + s.medal : ''),
        h('div', { className: 'bar single' }, h('span', { className: 'fill tier-' + s.tier, style: { width: (Math.max(0, v) / max * 100) + '%' } })),
        h('div', { className: 'bsub strongv' }, o.fmt(v)));
    }));
  }
  function LineChart(o) {
    var m = useWidth(), ref = m[0], W = m[1], H = W < 480 ? 240 : 300;
    var L = 52, Rm = 14, T = 12, B = 30, iw = W - L - Rm, ih = H - T - B;
    var all = []; o.series.forEach(function (s) { s.ys.forEach(function (y) { all.push(y); }); });
    var lo = Math.min.apply(null, all.concat([0])), hi = Math.max.apply(null, all.concat([1]));
    var step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 4 || 1))); var nice = [1, 2, 2.5, 5, 10].map(function (k) { return k * step; }).filter(function (k) { return (hi - lo) / k <= 6; })[0] || step * 10;
    var y0 = Math.floor(lo / nice) * nice, y1 = Math.ceil(hi / nice) * nice;
    var xmin = o.xs[0], xmax = o.xs[o.xs.length - 1];
    var X = function (x) { return L + (x - xmin) / (xmax - xmin) * iw; }, Y = function (y) { return T + (1 - (y - y0) / (y1 - y0)) * ih; };
    var yt = []; for (var t = y0; t <= y1 + 1e-6; t += nice) yt.push(t);
    var xt = o.xs.filter(function (x) { return x % 50 === 0; });
    return h('div', { ref: ref, className: 'linewrap' },
      h('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.label },
        yt.map(function (t, i) { return h('g', { key: 'y' + i }, h('line', { x1: L, x2: W - Rm, y1: Y(t), y2: Y(t), className: 'grid' }), h('text', { x: L - 6, y: Y(t) + 4, textAnchor: 'end', className: 'axt' }, Math.round(t / 1000) + ' k€')); }),
        xt.map(function (x, i) { return h('text', { key: 'x' + i, x: X(x), y: H - 10, textAnchor: 'middle', className: 'axt' }, x); }),
        o.marker !== undefined ? h('g', null, h('line', { x1: X(o.marker), x2: X(o.marker), y1: T, y2: T + ih, className: 'marker' }), h('text', { x: Math.min(X(o.marker) + 4, W - 70), y: T + 12, className: 'axt' }, o.marker + ' j')) : null,
        o.series.map(function (s) {
          var d = s.ys.map(function (y, i) { return (i ? 'L' : 'M') + X(o.xs[i]).toFixed(1) + ' ' + Y(y).toFixed(1); }).join(' ');
          return h('path', { key: s.id, d: d, className: 'ln ln-' + s.id, fill: 'none' });
        })),
      h('ul', { className: 'legend' }, o.series.map(function (s) { return h('li', { key: s.id }, h('i', { className: 'ls ln-' + s.id }), NAMES[s.id]); })),
      h('p', { className: 'small' }, o.caption));
  }

  /* ---------- sensibilité ---------- */
  var PARAMS = [['tjm', 'TJM'], ['jours', 'Jours travaillés'], ['charges', 'Charges annuelles'], ['salaireMensuelBrut', 'Salaire mensuel brut'], ['primeJour', 'Prime journalière']];
  function SensTable(o) {
    return h('div', { className: 'tablewrap' }, h('table', { className: 'cmp' },
      h('thead', null, h('tr', null, h('th', null, 'Revenu net annuel'), o.cols.map(function (c, i) {
        return h('th', { key: i, className: 'num' }, c.label, h('br'), h('span', { className: 'small' }, 'CA ' + eur(c.ca, 0)), o.apply ? h('div', null, h('button', { type: 'button', className: 'btn mini', onClick: function () { o.apply(c); } }, 'Appliquer')) : null);
      }))),
      h('tbody', null, ORDER.map(function (id) {
        return h('tr', { key: id }, h('th', { scope: 'row' }, NAMES[id]), o.cols.map(function (c, i) {
          var n = c.nets.filter(function (x) { return x.id === id; })[0];
          return h('td', { key: i, className: 'num' + (c.bestId === id ? ' tier-best netcell' : '') + (!n.included ? ' dim' : '') }, eur(n.net, 0), c.bestId === id ? ' 🏆' : '');
        }));
      }))));
  }
  function Sensitivity(o) {
    var p = o.p, cmp = o.cmp;
    var st = useState('tjm'), key = st[0], setKey = st[1];
    var rng = useState({ from: 20000, to: 250000, step: 5000 }), range = rng[0], setRange = rng[1];
    var presets = useMemo(function () { return E.sensitivityDays(p, [180, 200, 218, 225, 230]); }, [p]);
    var factors = [0.8, 0.9, 1, 1.1, 1.2];
    var param = useMemo(function () { return E.sensitivityParam(p, key, factors); }, [p, key]);
    var xs = []; for (var d = 0; d <= 260; d += 10) xs.push(d);
    var curve = useMemo(function () { return E.sensitivityDays(p, xs); }, [p]);
    var th = useMemo(function () { return E.findThresholds(p, { from: Math.max(1000, +range.from || 20000), to: Math.max(+range.from + 5000, +range.to || 250000), step: Math.max(500, +range.step || 5000) }); }, [p, range]);
    var series = ORDER.map(function (id) { return { id: id, ys: curve.map(function (c) { return c.nets.filter(function (n) { return n.id === id; })[0].net; }) }; });
    var salaryAt = (E.num(p.charges) + cmp.sims[3].salaire.coutEmployeur);
    var segs = th.segments;
    return h('div', null,
      h('div', { className: 'card' }, h('h3', null, 'Scénarios prédéfinis : jours travaillés'),
        h(SensTable, { cols: presets.map(function (c) { return { label: c.jours + ' jours', ca: c.ca, nets: c.nets, bestId: c.bestId, jours: c.jours }; }), apply: function (c) { o.set('jours', c.jours); } })),
      h('div', { className: 'card' }, h('h3', null, 'Faire varier un paramètre'),
        h('div', { className: 'inline' }, h(Field, { k: 'sk', label: 'Paramètre à faire varier', type: 'select', options: PARAMS, p: { sk: key }, set: function (k, v) { setKey(v); } })),
        h(SensTable, { cols: param.map(function (c) { return { label: (c.factor === 1 ? 'Valeur actuelle' : (c.factor > 1 ? '+' : '') + Math.round((c.factor - 1) * 100) + ' %') + ' (' + c.value.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ')', ca: c.ca, nets: c.nets, bestId: c.bestId }; }) })),
      h('div', { className: 'card' }, h('h3', null, 'Revenu net annuel selon le nombre de jours travaillés'),
        h(LineChart, { xs: xs, series: series, marker: Math.round(E.num(p.jours)), label: 'Revenu net annuel selon le nombre de jours travaillés', caption: 'Le salaire fixe et la prime journalière saisis restent identiques sur toute la courbe.' })),
      h('div', { className: 'card' }, h('h3', null, 'Seuils de rentabilité fiscale selon le chiffre d’affaires'),
        h('div', { className: 'grid3' },
          h(Field, { k: 'from', label: 'CA minimum', unit: '€', p: range, set: function (k, v) { setRange(Object.assign({}, range, { from: v })); } }),
          h(Field, { k: 'to', label: 'CA maximum', unit: '€', p: range, set: function (k, v) { setRange(Object.assign({}, range, { to: v })); } }),
          h(Field, { k: 'step', label: 'Pas', unit: '€', p: range, set: function (k, v) { setRange(Object.assign({}, range, { step: v })); } })),
        h('div', { className: 'tablewrap' }, h('table', { className: 'mini' },
          h('thead', null, h('tr', null, h('th', null, 'Chiffre d’affaires'), h('th', null, 'Meilleure option (revenu net)'))),
          h('tbody', null, segs.map(function (sg, i) {
            var next = segs[i + 1], lab = next ? 'de ' + eur(sg.from, 0) + ' à moins de ' + eur(next.from, 0) : (i === 0 ? 'sur toute la plage (' + eur(sg.from, 0) + ' à ' + eur(sg.to, 0) + ')' : 'à partir de ' + eur(sg.from, 0));
            return h('tr', { key: i }, h('td', null, lab), h('td', null, sg.id ? NAMES[sg.id] : '—'));
          })))),
        h('ul', { className: 'plain' }, th.crossings.filter(function (c) { return c.points.length; }).map(function (c, i) {
          return h('li', { key: i }, NAMES[c.a] + ' et ' + NAMES[c.b] + ' : ' + c.points.map(function (pt) { return 'à environ ' + eur(pt.ca, 0) + ' de CA, « ' + NAMES[pt.aboveWinner] + ' » passe devant au-dessus'; }).join(' ; ') + '.');
        })),
        h(Alert, { kind: 'info' }, 'Le salaire (' + eur(p.salaireMensuelBrut, 0) + ' brut par mois) et la prime saisis sont maintenus quel que soit le CA. Avec vos charges, la société ne peut les financer qu’à partir d’environ ' + eur(salaryAt, 0) + ' de chiffre d’affaires : en dessous, le scénario salaire est favorisé artificiellement et la société est en déficit.')));
  }

  /* ---------- références ---------- */
  function references(rules, p) {
    var bar = rules.bareme.map(function (b, i) { return (i ? 'puis ' : '') + (b[1] * 100) + ' % ' + (isFinite(b[0]) ? 'jusqu’à ' + b[0].toLocaleString('fr-FR') + ' €' : 'au-delà'); }).join(', ');
    var V = E.VERIF, ps = (rules.psCapital * 100).toFixed(1).replace('.', ',') + ' %';
    var prov = rules.provisional ? ' PROVISOIRE (loi de finances 2027 en cours d’adoption au ' + V + ').' : '';
    return [
      ['Barème de l’impôt sur le revenu', bar + prov, 'Revenu net imposable ÷ nombre de parts', 'CGI art. 197', rules.provisional ? 'approx' : 'legal', 'https://www.service-public.gouv.fr/particuliers/actualites/A18045?lang=fr', 'service-public.gouv.fr'],
      ['Plafonnement du quotient familial', eur(rules.plafondDemiPart, 0) + ' par demi-part supplémentaire' + (rules.provisional ? ' (valeur 2027 : sources divergentes)' : ''), 'Avantage procuré par les demi-parts au-delà de 1 ou 2 parts', 'CGI art. 197 I-2', rules.provisional ? 'approx' : 'legal', 'https://www.economie.gouv.fr/particuliers/impots-et-fiscalite/gerer-mon-impot-sur-le-revenu/comment-calculer-votre-impot-dapres-le-bareme-de-limpot-sur-le-revenu', 'economie.gouv.fr'],
      ['Décote', eur(rules.decote.seul, 0) + ' (seul) / ' + eur(rules.decote.couple, 0) + ' (couple) – 45,25 % × impôt brut', 'Impôt brut inférieur à ' + eur(rules.decote.seul / rules.decoteCoef, 0) + ' (seul) ou ' + eur(rules.decote.couple / rules.decoteCoef, 0) + ' (couple)', 'CGI art. 197 I-4', rules.provisional ? 'approx' : 'legal', 'https://www.toutsurmesfinances.com/impots/?p=56674', 'toutsurmesfinances.com (source secondaire)'],
      ['Abattement de 10 % sur les salaires', 'Minimum ' + eur(rules.abattement10.min, 0) + ', maximum ' + eur(rules.abattement10.max, 0) + (rules.provisional ? ' (estimé : +2,2 %)' : ''), 'Salaire après cotisations déductibles ; frais réels en option', 'CGI art. 83 3°', rules.provisional ? 'approx' : 'legal', 'https://www.impots.gouv.fr/', 'impots.gouv.fr'],
      ['Impôt sur les sociétés', '15 % jusqu’à 42 500 € si éligible, 25 % au-delà', 'Bénéfice avant IS (jamais négatif)', 'CGI art. 219', 'legal', 'https://www.legifrance.gouv.fr/', 'legifrance.gouv.fr (taux confirmés par sources secondaires, à recontrôler)'],
      ['Prélèvement forfaitaire unique', '12,8 % d’impôt + ' + ps + ' de prélèvements sociaux = ' + ((E.COMMON.pfuIR + rules.psCapital) * 100).toFixed(1).replace('.', ',') + ' %', 'Dividendes bruts', 'CGI art. 200 A ; LFSS 2026', 'legal', 'https://entreprendre.service-public.gouv.fr/actualites/A18796?lang=en', 'entreprendre.service-public.gouv.fr'],
      ['Dividendes au barème progressif', 'Abattement de 40 % ; prélèvements sociaux ' + ps + ' sur le brut ; CSG déductible 6,8 %', 'Dividendes bruts (option globale, case 2OP)', 'CGI art. 158-3-2°, 200 A', 'legal', 'https://www.service-public.gouv.fr/particuliers/vosdroits/F34913/1_7?lang=en', 'service-public.gouv.fr'],
      ['Option IR de la SASU', '5 exercices maximum, société de moins de 5 ans, moins de 50 salariés, CA ou bilan inférieur à 10 M€, activité non patrimoniale', 'Conditions cumulatives, accord de tous les associés', 'CGI art. 239 bis AB', 'legal', 'https://bofip.impots.gouv.fr/bofip/3600-PGP.html', 'bofip.impots.gouv.fr'],
      ['Prélèvements sociaux sur le bénéfice d’une SASU à l’IR', ps + ' (revenus du patrimoine, président non rémunéré)', 'Quote-part de bénéfice', 'CSS art. L136-6 ; rép. min. n° 12673 (JOAN 02/06/2026)', 'approx', 'https://questions.assemblee-nationale.fr/dyn/17/questions/QANR5L17QE12673.pdf', 'questions.assemblee-nationale.fr (taux 2026 : à confirmer)'],
      ['Cotisations du président de SASU', 'Taux du régime général par branche (voir le détail dans la carte « Salaire + prime »), plafond annuel de la Sécurité sociale ' + eur(rules.pass, 0), 'Rémunération brute, par tranches du plafond', 'CSS art. L311-3 23°', 'approx', 'https://mon-entreprise.urssaf.fr/', 'mon-entreprise.urssaf.fr (taux repris de sources secondaires)'],
      ['Contribution exceptionnelle sur les hauts revenus', '3 % puis 4 % au-delà de 250 000 € / 500 000 € (seul) ou 500 000 € / 1 M€ (couple)', 'Revenu fiscal de référence', 'CGI art. 223 sexies', 'legal', 'https://www.service-public.gouv.fr/particuliers/vosdroits/F31130?lang=fr', 'service-public.gouv.fr'],
      ['Contribution différentielle (CDHR), parent isolé, crédits et réductions d’impôt, prélèvement à la source, taxe d’apprentissage, prévoyance, versement mobilité', 'Non calculés', '—', '—', 'nc', 'https://www.impots.gouv.fr/', 'impots.gouv.fr'],
      ['Congés payés', '2,5 jours ouvrables par mois, soit 30 par an', 'Mensualisation : congés déjà inclus dans les 12 mois', 'Code du travail art. L3141-3', 'legal', 'https://www.legifrance.gouv.fr/', 'legifrance.gouv.fr']
    ].map(function (r) { return { item: r[0], taux: r[1], base: r[2], regle: r[3], nature: r[4], url: r[5], src: r[6], date: V }; });
  }
  function Refs(o) {
    var rows = references(o.cmp.rules, o.p);
    return h('div', null,
      o.cmp.rules.provisional ? h(Alert, { kind: 'warn' }, o.cmp.rules.note) : h(Alert, { kind: 'info' }, o.cmp.rules.note),
      h('div', { className: 'tablewrap' }, h('table', { className: 'mini refs' },
        h('thead', null, h('tr', null, ['Élément', 'Taux appliqué', 'Base de calcul', 'Règle juridique', 'Nature', 'Vérifié le', 'Source'].map(function (t, i) { return h('th', { key: i }, t); }))),
        h('tbody', null, rows.map(function (r, i) {
          return h('tr', { key: i }, h('td', null, r.item), h('td', null, r.taux), h('td', null, r.base), h('td', null, r.regle),
            h('td', null, h('span', { className: 'tag tag-' + r.nature }, TAGS[r.nature][0])), h('td', null, r.date),
            h('td', null, h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.src)));
        })))),
      h('p', { className: 'small' }, 'Légende : « Règle légale » = texte vérifié. « Hypothèse » = paramètre que vous choisissez. « Approx. » = taux ou position à confirmer sur la source officielle. « Non couvert » = calcul absent.'));
  }

  /* ---------- exports (copie : les téléchargements sont bloqués dans cette page) ---------- */
  function buildTSV(cmp) {
    var nf = function (x) { return String(Math.round(x * 100) / 100).replace('.', ','); };
    var lines = [['Indicateur'].concat(cmp.sims.map(function (s) { return NAMES[s.id]; })).join('\t')];
    compareRows(cmp).forEach(function (r) { lines.push([r[0]].concat(cmp.sims.map(function (s) { return nf(r[1](s)); })).join('\t')); });
    lines.push(['Rang'].concat(cmp.sims.map(function (s) { return s.rank || 'exclue'; })).join('\t'));
    return lines.join('\n');
  }
  function buildReport(cmp, p) {
    var out = ['SIMULATEUR SASU – année ' + p.year + ' (règles vérifiées le ' + E.VERIF + ')', 'CA ' + eur(cmp.ca, 2) + ' · charges ' + eur(p.charges, 2) + ' · ' + p.parts + ' part(s)', ''];
    cmp.ordered.forEach(function (s) { out.push(s.rank + '. ' + s.name + ' : revenu net ' + eur(s.revenuNet, 2) + ' (' + eur(s.revenuMensuel, 2) + '/mois), prélèvements ' + eur(s.totalTaxes, 2) + ', trésorerie société ' + eur(s.tresorerie, 2)); });
    out.push(''); E.buildInsights(cmp, p).forEach(function (t) { out.push('- ' + t); });
    return out.join('\n');
  }

  /* ---------- application ---------- */
  function App() {
    var st = useState(loadState), p = st[0], setP = st[1];
    var ex = useState({ text: '', msg: '' }), exp = ex[0], setExp = ex[1];
    var set = function (k, v) { setP(function (old) { var n = Object.assign({}, old); n[k] = v; return n; }); };
    useEffect(function () { saveState(p); }, [p]);
    var cmp = useMemo(function () { return E.compareScenarios(p); }, [p]);
    var insights = useMemo(function () { return E.buildInsights(cmp, p); }, [cmp, p]);
    var best = cmp.best, second = cmp.ordered[1];
    var ff = function (extra) { return Object.assign({ p: p, set: set }, extra); };

    function copy(text, label) {
      var done = function () { setExp({ text: text, msg: label + ' copié. Collez-le dans Excel, Sheets ou un document.' }); };
      var fail = function () { setExp({ text: text, msg: 'La copie automatique est refusée ici : sélectionnez le texte ci-dessous (Ctrl+A puis Ctrl+C).' }); };
      try { navigator.clipboard.writeText(text).then(done, fail); } catch (e) { fail(); }
    }
    function reset() { try { window.localStorage.removeItem(STORE); } catch (e) {} setP(Object.assign({}, DEFAULTS)); setExp({ text: '', msg: '' }); }

    var sim = function (id) { return cmp.sims.filter(function (s) { return s.id === id; })[0]; };

    /* paramètres propres à chaque carte */
    var irParams = h('div', null,
      h('div', { className: 'grid2' },
        h(Check, ff({ k: 'taxePerso', label: 'Appliquer la taxe BNC non commerciales (hypothèse personnalisée)', tip: 'Hypothèse de simulation, pas une taxe légalement obligatoire ni un taux réglementaire applicable à une SASU.' })),
        p.taxePerso ? h(Field, ff({ k: 'taxePersoTaux', label: 'Taux de la taxe personnalisée', type: 'select', options: [['9', '9 %'], ['18', '18 %']] })) : null),
      h('div', { className: 'grid2' },
        h(Field, ff({ k: 'psMode', label: 'Prélèvements sociaux sur le bénéfice', type: 'select', options: [['patrimoine', 'Conformes à la position de Bercy (revenus du patrimoine)'], ['perso', 'Taux personnalisé (0 % = formule initiale)']], tip: 'Le sujet est tranché par la réponse ministérielle n° 12673 du 02/06/2026 pour un président non rémunéré. Le taux 2026 de 18,6 % est à confirmer.' })),
        p.psMode === 'perso' ? h(Field, ff({ k: 'psPerso', label: 'Taux personnalisé', unit: '%', step: '0.1' })) : null),
      h('details', { className: 'detail' }, h('summary', null, 'Conditions d’accès à l’option IR (art. 239 bis AB du CGI)'),
        h('div', { className: 'grid2' },
          h(Field, ff({ k: 'irAge', label: 'Âge de la société', unit: 'ans', step: '1', min: '0', tip: 'La société doit avoir moins de 5 ans.' })),
          h(Field, ff({ k: 'irExercices', label: 'Exercices déjà passés à l’IR', step: '1', min: '0', tip: 'L’option dure 5 exercices au maximum, non renouvelables.' })),
          h(Field, ff({ k: 'irEffectif', label: 'Effectif salarié', step: '1', min: '0', tip: 'Moins de 50 salariés.' }))),
        h(Check, ff({ k: 'irActiviteOK', label: 'Activité commerciale, artisanale, libérale ou agricole (hors gestion de patrimoine)' })),
        h(Check, ff({ k: 'irAssocieUnique', label: 'Associé unique personne physique et dirigeant' })),
        h(Check, ff({ k: 'irForcer', label: 'Inclure l’option IR dans le classement même si elle n’est pas accessible' }))));
    var isParams = h('div', { className: 'card common' },
      h('h3', null, 'Paramètres communs aux simulations IS (2 et 3)'),
      h('div', { className: 'grid3' },
        h(Field, ff({ k: 'isReduit', type: 'bool', yes: 'Éligible au taux réduit', no: 'Non éligible', label: 'Taux réduit d’IS (15 %)', tip: 'Taux de 15 % sur les 42 500 premiers euros si la société remplit les conditions de l’article 219 du CGI (capital entièrement libéré, détenu à 75 % au moins par des personnes physiques, CA inférieur à 10 M€).' })),
        h(Field, ff({ k: 'distMode', label: 'Distribution des dividendes', type: 'select', options: [['all', '100 % du distribuable'], ['pct', 'Pourcentage personnalisé'], ['amount', 'Montant personnalisé']] })),
        p.distMode === 'pct' ? h(Field, ff({ k: 'distPct', label: 'Part distribuée', unit: '%', step: '1', min: '0' })) : null,
        p.distMode === 'amount' ? h(Field, ff({ k: 'distMontant', label: 'Montant distribué', unit: '€', min: '0', tip: 'Plafonné au montant juridiquement distribuable.' })) : null),
      h('details', { className: 'detail' }, h('summary', null, 'Contraintes de distribution (pertes, réserves)'),
        h('div', { className: 'grid3' },
          h(Field, ff({ k: 'pertes', label: 'Pertes antérieures à imputer', unit: '€', min: '0' })),
          h(Field, ff({ k: 'reservesDistribuables', label: 'Réserves distribuables existantes', unit: '€', min: '0', tip: 'Réserves ou report à nouveau bénéficiaire pouvant s’ajouter au distribuable.' })),
          h(Field, ff({ k: 'capital', label: 'Capital social', unit: '€', min: '0' })),
          h(Field, ff({ k: 'reserveExistante', label: 'Réserve légale déjà constituée', unit: '€', min: '0' }))),
        h(Check, ff({ k: 'reserveLegaleOn', label: 'Doter la réserve légale (5 % du résultat, dans la limite de 10 % du capital)', tip: 'Non obligatoire pour une SAS sauf clause des statuts.' }))));
    var salParams = h('div', null,
      h('div', { className: 'grid3' },
        h(Field, ff({ k: 'salaireMensuelBrut', label: 'Salaire mensuel brut', unit: '€', min: '0' })),
        h(Field, ff({ k: 'primeJour', label: 'Prime journalière brute', unit: '€', min: '0', tip: 'Multipliée par les jours travaillés des paramètres généraux.' })),
        h(Field, ff({ k: 'congesParMois', label: 'Congés acquis par mois', unit: 'jours', step: '0.5', min: '0' })),
        h(Field, ff({ k: 'salaireMode', label: 'Calcul des cotisations', type: 'select', options: [['detail', 'Détaillé (président de SASU)'], ['simple', 'Simplifié (ratio brut/net)']] })),
        p.salaireMode === 'simple' ? h(Field, ff({ k: 'ratioNet', label: 'Ratio net / brut', unit: '%', step: '0.5', tip: '81 % : approximation indicative, pas une règle universelle.' })) : null,
        p.salaireMode === 'simple' ? h(Field, ff({ k: 'tauxPatronalSimple', label: 'Taux patronal global', unit: '%', step: '0.5' })) : null),
      h(Check, ff({ k: 'icpActive', label: 'Ajouter une indemnité compensatrice de congés payés (10 %)', tip: 'À ne pas cocher pour un salarié mensualisé : ses congés sont déjà payés dans les 12 mensualités.' })),
      h(Check, ff({ k: 'fraisReelsOn', label: 'Frais réels à la place de l’abattement de 10 %' })),
      p.fraisReelsOn ? h(Field, ff({ k: 'fraisReels', label: 'Frais réels annuels', unit: '€', min: '0' })) : null,
      h(Check, ff({ k: 'primeConventionnelle', label: 'Mode conventionnel : imposer le salaire fixe seul et ajouter la prime après impôt', tip: 'Reproduit votre hypothèse. Ce n’est pas le traitement fiscal réel : la prime est imposable. Le calcul conforme est affiché en variante.' })),
      h('details', { className: 'detail' }, h('summary', null, 'Taux modifiables des cotisations patronales'),
        h('div', { className: 'grid3' },
          h(Field, ff({ k: 'atmp', label: 'Accidents du travail (AT/MP)', unit: '%', step: '0.05', tip: 'Dépend du code risque : de 0,5 % à 10 %.' })),
          h(Field, ff({ k: 'fnal', label: 'FNAL', unit: '%', step: '0.05', tip: '0,10 % sous 50 salariés.' })),
          h(Field, ff({ k: 'formation', label: 'Formation professionnelle', unit: '%', step: '0.05', tip: '0,55 % sous 11 salariés.' }))),
        h(Check, ff({ k: 'reduits', label: 'Appliquer les taux réduits maladie (7 %) et allocations familiales (3,45 %) sous 2,5 / 3,5 SMIC', tip: 'Certaines sources indiquent leur suppression en 2026 : désactivé par défaut (hypothèse prudente). À vérifier sur mon-entreprise.urssaf.fr.' }))));

    return h('div', { className: 'app' },
      h('header', { className: 'top' }, h('div', { className: 'wrap topin' },
        h('div', null, h('h1', null, 'Simulateur fiscal SASU'), h('p', { className: 'sub' }, 'Quatre stratégies de rémunération comparées sur l’année ' + p.year)),
        h('div', { className: 'actions' },
          h('button', { type: 'button', className: 'btn', onClick: function () { copy(buildTSV(cmp), 'Le comparatif'); } }, 'Copier pour Excel'),
          h('button', { type: 'button', className: 'btn', onClick: function () { copy(buildReport(cmp, p), 'Le rapport'); } }, 'Copier le rapport'),
          h('button', { type: 'button', className: 'btn ghost', onClick: reset }, 'Réinitialiser')))),
      h('main', { className: 'wrap' },
        exp.msg ? h('div', { className: 'card exp' }, h('p', null, exp.msg), h('textarea', { readOnly: true, value: exp.text, rows: 6, onFocus: function (e) { e.target.select(); }, 'aria-label': 'Texte à copier' }),
          h('p', { className: 'small' }, 'Le téléchargement direct d’un fichier Excel ou PDF n’est pas possible depuis cette page : copiez le tableau vers Excel, ou le rapport vers un document.')) : null,
        h('div', { className: 'verdict' },
          best ? h('div', null,
            h('div', { className: 'vlabel' }, '🏆 Meilleure option sur le revenu net personnel'),
            h('div', { className: 'vname' }, NAMES[best.id]),
            h('div', { className: 'vnum' }, eur(best.revenuNet, 0), h('span', null, ' par an · ' + eur(best.revenuMensuel, 0) + ' par mois')),
            second ? h('div', { className: 'vsub' }, '+' + eur(best.revenuNet - second.revenuNet, 0) + ' par an face à « ' + NAMES[second.id] + ' »') : null) : h('div', null, 'Aucune option comparable.'),
          h('div', { className: 'vmeta' }, h('div', null, 'CA annuel'), h('strong', null, eur(cmp.ca, 0)), h('div', null, 'Bénéfice avant impôt'), h('strong', null, eur(cmp.ca - E.num(p.charges), 0)))),
        cmp.rules.provisional ? h(Alert, { kind: 'warn' }, 'Barème 2027 sur revenus 2026 provisoire : la loi de finances 2027 était encore en cours d’adoption au ' + E.VERIF + '. Recalculez après promulgation.') : null,
        cmp.ca <= 0 ? h(Alert, { kind: 'info' }, 'Aucun chiffre d’affaires : saisissez un TJM et un nombre de jours travaillés pour lancer la comparaison.') : null,

        h(Section, { id: 'params', title: 'Paramètres généraux', lead: 'Saisis une seule fois, ils alimentent les quatre simulations. Le calcul se met à jour à chaque frappe.' },
          h('div', { className: 'card' }, h('h3', null, 'Activité'),
            h('div', { className: 'grid4in' },
              h(Field, ff({ k: 'year', label: 'Année fiscale', type: 'select', options: [['2026', E.RULES[2026].label], ['2025', E.RULES[2025].label]], tip: 'Période simulée : du 1er janvier au 31 décembre. Les barèmes et taux changent selon l’année.' })),
              h(Field, ff({ k: 'tjm', label: 'TJM journalier HT', unit: '€', min: '0' })),
              h(Field, ff({ k: 'jours', label: 'Jours travaillés sur l’année', unit: 'jours', step: '1', min: '0' })),
              h(Field, ff({ k: 'charges', label: 'Charges annuelles globales HT', unit: '€', min: '0' }))),
            h('div', { className: 'presets' }, h('span', null, 'Jours :'), [180, 200, 218, 225, 230].map(function (d) { return h('button', { key: d, type: 'button', className: 'chip' + (E.num(p.jours) === d ? ' on' : ''), onClick: function () { set('jours', d); } }, d); })),
            h('div', { className: 'ca' }, h('span', null, 'Chiffre d’affaires annuel = ' + eur(p.tjm, 2) + ' × ' + (E.num(p.jours)).toLocaleString('fr-FR') + ' jours'), h('strong', null, eur(cmp.ca, 2)))),
          h('div', { className: 'card' }, h('h3', null, 'Foyer fiscal'),
            h('div', { className: 'grid4in' },
              h(Field, ff({ k: 'parts', label: 'Nombre de parts fiscales', step: '0.5', min: '1', tip: 'Saisie libre. Le quotient familial, le plafonnement et la décote en dépendent.' })),
              h(Field, ff({ k: 'situation', label: 'Déclaration', type: 'select', options: [['seul', 'Déclaration seul(e)'], ['couple', 'Déclaration commune (couple)']], tip: 'Détermine la décote applicable, la base du plafonnement du quotient familial et les seuils de la contribution hauts revenus.' })),
              h(Field, ff({ k: 'autresRevenus', label: 'Autres revenus imposables du foyer', unit: '€', min: '0', tip: 'Revenu net imposable hors cette activité (après abattements).' })),
              h('div', { className: 'field' }, h(Check, ff({ k: 'includeAutres', label: 'Tenir compte des autres revenus', tip: 'Décochez pour calculer l’impôt de l’activité seule.' })))),
            h('p', { className: 'small' }, 'L’impôt retenu est l’impôt supplémentaire réellement généré : impôt du foyer avec le revenu simulé moins impôt du foyer sans lui.'))),

        h(Section, { id: 'sims', title: 'Les quatre simulations', lead: 'Chaque ligne indique sa nature :' },
          h('div', { className: 'taglegend' }, ['legal', 'hyp', 'approx', 'nc'].map(function (t) { return h('span', { key: t, className: 'tag tag-' + t }, TAGS[t][1]); })),
          h('div', { className: 'simgrid' },
            h('div', { className: 'col' }, h(ScenarioCard, { s: sim('ir'), params: irParams }), h(ScenarioCard, { s: sim('salaire'), params: salParams })),
            h('div', { className: 'col' }, isParams, h(ScenarioCard, { s: sim('bareme') }), h(ScenarioCard, { s: sim('flat') })))),

        h(Section, { id: 'compare', title: 'Comparatif annuel : quelle est la meilleure stratégie ?', lead: 'Le classement repose sur le revenu personnel net disponible après impôts et prélèvements, pas sur le bénéfice de la société.' },
          h('div', { className: 'card flush' }, h(CompareTable, { cmp: cmp })),
          h('ul', { className: 'legend tiers' }, [['best', 'Meilleure solution'], ['vgood', 'Très bonne'], ['mid', 'Intermédiaire'], ['low', 'Moins intéressante'], ['worst', 'La moins avantageuse']].map(function (t) { return h('li', { key: t[0] }, h('i', { className: 'tier-' + t[0] + ' sw' }), t[1]); }))),

        h(Section, { id: 'synthese', title: 'Synthèse financière' }, h(SummaryCards, { cmp: cmp })),

        h(Section, { id: 'charts', title: 'Graphiques' },
          h('div', { className: 'card' }, h('h3', null, 'Répartition du chiffre d’affaires'), h(StackedChart, { cmp: cmp }), h('p', { className: 'small' }, 'Les trésoreries négatives (déficit de la société) ne sont pas dessinées.')),
          h('div', { className: 'grid2 charts' },
            h('div', { className: 'card' }, h('h3', null, 'Revenu net annuel'), h(RankBars, { cmp: cmp, get: function (s) { return s.revenuNet; }, fmt: function (v) { return eur(v, 0); } })),
            h('div', { className: 'card' }, h('h3', null, 'Taux de prélèvement global'), h(RankBars, { cmp: cmp, get: function (s) { return s.tauxPrelevement; }, fmt: pct })))),

        h(Section, { id: 'ranking', title: 'Classement des solutions' },
          h('ol', { className: 'ranklist' }, cmp.ordered.map(function (s) {
            return h('li', { key: s.id, className: 'tier-' + s.tier }, h('span', { className: 'rk' }, s.medal || (s.warnBadge ? '⚠️' : s.rank)),
              h('span', { className: 'rn' }, s.name), h('span', { className: 'rnet' }, eur(s.revenuNet, 0)),
              h('span', { className: 'rd' }, s.rank === 1 ? 'Référence' : eur(s.ecartVsBest, 0)));
          })),
          cmp.sims.filter(function (s) { return !s.included; }).map(function (s) { return h(Alert, { key: s.id, kind: 'warn' }, s.name + ' est exclue du classement : ' + (s.eligibleIssues.join(' ') || 'non éligible') + ' (revenu net indicatif : ' + eur(s.revenuNet, 0) + ').'); })),

        h(Section, { id: 'sens', title: 'Simulations complémentaires et seuils', lead: 'Testez d’autres niveaux d’activité et repérez à partir de quel chiffre d’affaires une solution passe devant.' },
          h(Sensitivity, { p: p, cmp: cmp, set: set })),

        h(Section, { id: 'analyse', title: 'Analyse et recommandations' },
          h('div', { className: 'card' }, h('ul', { className: 'plain big' }, insights.map(function (t, i) { return h('li', { key: i }, t); })),
            h('p', { className: 'small' }, 'Cette simulation aide à décider mais ne remplace pas l’avis d’un expert-comptable : protection sociale, retraite, situation personnelle et évolutions de la loi ne sont pas tous chiffrés.'))),

        h(Section, { id: 'refs', title: 'Hypothèses et références fiscales' }, h(Refs, { cmp: cmp, p: p }))));
  }

  ReactDOM.createRoot(document.getElementById('root')).render(h(App));
})();
