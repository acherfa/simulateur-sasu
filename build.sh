#!/bin/sh
# Assemble index.html à partir de template.html + engine.js + app.js
cd "$(dirname "$0")" && python3 - <<'PY'
t=open('template.html',encoding='utf-8').read()
t=t.replace('/*ENGINE*/',open('engine.js',encoding='utf-8').read()).replace('/*APP*/',open('app.js',encoding='utf-8').read())
open('index.html','w',encoding='utf-8').write(t)
PY
