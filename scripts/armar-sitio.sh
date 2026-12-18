#!/usr/bin/env bash
# Arma en _site/ lo que se publica (ver .github/workflows/publicar.yml). Requiere dist/ ya compilado.
set -euo pipefail
rm -rf _site && mkdir -p _site/antiguo
git archive HEAD | tar -x -C _site/antiguo
rm -rf _site/antiguo/app
cp -r dist/. _site/
# Las direcciones de siempre llevan a la versión React.
for f in _site/app/*.html; do
  v=$(basename "$f"); viejo=$v
  if [ "$v" = venta.html ]; then viejo=index.html; fi
  cat > "_site/$viejo" <<HTML
<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><title>Visor de Mercado Inmobiliario</title>
<script>location.replace('app/$v' + location.search + location.hash)</script>
<meta http-equiv="refresh" content="0; url=app/$v"></head>
<body><a href="app/$v">Abrir el visor</a></body></html>
HTML
done
