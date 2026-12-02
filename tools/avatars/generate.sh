#!/usr/bin/env bash
# Génère les illustrations d'un prof avec Codex (docs/voix-avatar.md#les-profs-illustrés).
#
#   tools/avatars/generate.sh portrait <prof> <image-de-style>   portrait de base
#   tools/avatars/generate.sh variantes <prof> [variante...]      les 14 variantes (ou celles nommées)
#
# CODEX : chemin de Codex (celui de l'app Codex, qui a la génération d'images).
# AVATARS_DATA : dossier de travail, hors du dépôt (défaut : data/avatars à la racine).
# Les images sortent dans $AVATARS_DATA/base/<prof>.png et $AVATARS_DATA/edits-src/<prof>/<variante>.png ;
# ensuite : tools/avatars/process_sprites.py (voir son en-tête).
set -u
here="$(cd "$(dirname "$0")" && pwd)"
data="${AVATARS_DATA:-$here/../../data/avatars}"
codex="${CODEX:?Indiquer le chemin de Codex dans CODEX}"
mode="$1"; prof="$2"; shift 2
mkdir -p "$data/base" "$data/edits-src/$prof" "$data/logs/$prof"

# Lance Codex (consigne sur l'entrée standard) et copie l'image produite.
run() {
  local prompt="$1" image="$2" out="$3" log="$4"
  printf "%s" "$prompt" | "$codex" exec --skip-git-repo-check -s read-only -C "$data" --json -i "$image" > "$log.jsonl" 2> "$log.err"
  local thread img
  thread=$(grep -o '"thread_id":"[^"]*"' "$log.jsonl" | head -1 | cut -d'"' -f4)
  img=$(ls -t ~/.codex/generated_images/"$thread"/*.png 2>/dev/null | head -1)
  if [ -n "$img" ]; then cp "$img" "$out"; echo "OK $out"; else echo "AUCUNE IMAGE $out (voir $log.err)"; fi
}

case "$mode" in
  portrait)
    style="$1"
    prompt="$(cat "$here/prompts/portraits/style.txt")

$(cat "$here/prompts/portraits/$prof.txt")"
    run "$prompt" "$style" "$data/base/$prof.png" "$data/logs/$prof/portrait"
    ;;
  variantes)
    variants=("$@")
    if [ ${#variants[@]} -eq 0 ]; then
      variants=(m-a m-e m-i m-o m-u m-f m-sourire y-fermes y-mi y-rieurs y-surpris y-doux y-haut y-clin)
    fi
    n=0
    for v in "${variants[@]}"; do
      prompt="$(cat "$here/prompts/variantes/header.txt")
$(cat "$here/prompts/variantes/$v.txt")"
      run "$prompt" "$data/base/$prof.png" "$data/edits-src/$prof/$v.png" "$data/logs/$prof/$v" &
      n=$((n + 1))
      # Trois à la fois.
      if [ $((n % 3)) -eq 0 ]; then wait; fi
    done
    wait
    ;;
  *)
    echo "Mode inconnu : $mode (portrait ou variantes)"
    exit 1
    ;;
esac
