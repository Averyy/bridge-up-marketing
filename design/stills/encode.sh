#!/bin/zsh
set -e
REPO=$(cd "$(dirname "$0")/../.." && pwd)
STILLS=${1:?folder of rendered PNGs}
OUT=$REPO/public/stills
TMP=${TMPDIR:-/tmp}/stills-enc
mkdir -p $TMP $OUT
for f in $STILLS/*.png; do
  b=$(basename $f .png)
  case $b in *-up-*) state=up; rest=${b/-up-/-} ;; *) state=down; rest=$b ;; esac
  slug=${rest%-*-*}
  light_shape=${rest#$slug-}
  light=${light_shape%-*}; shape=${light_shape#*-}
  if [[ $shape == wide ]]; then widths=(1512 2268 3024 3840); else widths=(780 1170 1290); fi
  for w in $widths; do
    out=$OUT/$slug-$state-$light-$shape-$w-2.avif
    [[ -s $out ]] && continue
    node $REPO/design/stills/resize.mjs $REPO $f $TMP/$b-$w.png $w
    avifenc -q 72 -d 10 -y 444 -s 6 -j all $TMP/$b-$w.png $TMP/$b-$w.avif >/dev/null && mv $TMP/$b-$w.avif $out
  done
done
ls $OUT | grep -c -- '-2.avif'
