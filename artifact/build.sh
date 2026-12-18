#!/bin/sh
# Assemble artifact/simulateur-sasu.html (page statique autonome) à partir de template.html + src/
cd "$(dirname "$0")" && python3 - <<'PY'
t=open('template.html',encoding='utf-8').read()
t=t.replace('/*ENGINE*/',open('../src/engine.js',encoding='utf-8').read()).replace('/*APP*/',open('../src/app.js',encoding='utf-8').read())
open('simulateur-sasu.html','w',encoding='utf-8').write(t)
PY
