#!/usr/bin/env bash
#
# Quality Gate: as mesmas lanes, os mesmos scripts e o mesmo quality-gate.properties na sua máquina e no
# CI (o ci.yml mede a cobertura depois das suítes; o quality-gate.yml roda as outras).
#
# Mede o que está COMMITADO desde o merge-base com o destino do PR. Por isso recusa uma árvore com
# mudanças pendentes, e nunca commita, faz stash ou mexe no índice.
#
# Uso:
#   pnpm qg | pnpm qg:coverage | pnpm qg:smells | pnpm qg:duplication | pnpm qg:security
#   QG_TARGET=origin/dev pnpm qg      branch de destino (padrão: origin/dev)
#   QG_VERBOSE=1 pnpm qg:coverage     mostra a saída crua das ferramentas em vez do spinner
#   QG_COVERAGE_REUSE=1 bash scripts/qg.sh coverage   mede o lcov que as suítes já gravaram
#
# No GitHub Actions, também anota com `::error`, liga as tabelas ao QG_REPO no QG_HEAD_SHA, quando os
# dois existem, e escreve result_<lane>=<resultado> no $GITHUB_OUTPUT.
#
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1
TOOLS=".github/quality-gate"
# Versões fixas: o mesmo commit tem o mesmo veredito na sua máquina e no CI.
SEMGREP_IMAGE='semgrep/semgrep:1.181.0'
JSCPD_VERSION="$(cat "$TOOLS/jscpd.version")"
LANE="${1:-all}"
mkdir -p reports

if [ -t 1 ]; then
  b=$(tput bold); n=$(tput sgr0)
  g=$(tput setaf 2); r=$(tput setaf 1); y=$(tput setaf 3); c=$(tput setaf 6); dim=$(tput dim)
  TTY=1
else
  b=''; n=''; g=''; r=''; y=''; c=''; dim=''; TTY=0
fi
if [ "$TTY" = 1 ] && [ -z "${QG_VERBOSE:-}" ]; then QUIET=1; else QUIET=0; fi
GHA=0; [ "${GITHUB_ACTIONS:-}" = true ] && GHA=1

_cols() { tput cols 2>/dev/null || echo 80; }
_rule() { local w; w=$(_cols); printf '%s' "$dim"; printf '━%.0s' $(seq 1 "$w"); printf '%s\n' "$n"; }
_fmt_time() { local s=$1; if [ "$s" -ge 60 ]; then printf '%dm%02ds' $((s / 60)) $((s % 60)); else printf '%ds' "$s"; fi; }

SPIN_PID=''
_spin_run() {
  local msg="$1" frames=(⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏) i=0 start=$SECONDS
  [ "$TTY" = 1 ] && tput civis 2>/dev/null
  while :; do
    printf '\r %s%s%s  %s%s%s  %s(%s)%s\033[K' \
      "$c" "${frames[i++ % 10]}" "$n" "$b" "$msg" "$n" "$dim" "$(_fmt_time $((SECONDS - start)))" "$n"
    sleep 0.1
  done
}
spin_start() {
  if [ "$QUIET" = 1 ]; then _spin_run "$1" & SPIN_PID=$!
  else printf ' %s▶%s %s%s%s\n' "$c" "$n" "$b" "$1" "$n"; fi
}
spin_stop() {
  [ -n "$SPIN_PID" ] || return 0
  kill "$SPIN_PID" 2>/dev/null; wait "$SPIN_PID" 2>/dev/null; SPIN_PID=''
  printf '\r\033[K'
}
# A pasta de trabalho só some no EXIT, depois que os detalhes leram os logs das lanes.
_cleanup() { spin_stop; [ "$TTY" = 1 ] && tput cnorm 2>/dev/null; return 0; }
_on_exit() { _cleanup; [ -n "${SCRATCH:-}" ] && rm -rf "$SCRATCH"; return 0; }
trap _on_exit EXIT
trap '_cleanup; exit 130' INT
trap '_cleanup; exit 143' TERM

# _die "<título>" ["<linha>" …]: painel de erro no stderr, saída 2.
_die() {
  local title="$1" l; shift
  [ "$GHA" = 1 ] && printf '::error title=Quality Gate::%s\n' "$title"
  { echo
    printf ' %s%s✘  %s%s\n' "$r" "$b" "$title" "$n"
    for l in "$@"; do
      if [ -z "$l" ]; then printf '   %s│%s\n' "$dim" "$n"
      else printf '   %s│%s %s\n' "$dim" "$n" "$l"; fi
    done
    echo
  } >&2
  exit 2
}

# A pasta de trabalho fica em reports/, ignorada pelo git, para não sujar a árvore, e com nome único,
# porque cada execução apaga a sua. Com nome fixo, quem terminava antes apagava a de quem ainda rodava,
# e a lane de smells passava sem medir nada. Nunca apague as .qg-scratch-* vizinhas.
if ! SCRATCH="$(mktemp -d reports/.qg-scratch-XXXXXX)"; then
  _die "Não consegui criar o diretório de trabalho em ${b}reports/${n}" \
    "Sem ele nenhuma lane consegue medir nada." \
    "" \
    "Confira permissão e espaço em disco em  ${b}$ROOT/reports${n}"
fi

case "$LANE" in
  all|static|coverage|smells|duplication|security) ;;
  *) _die "Lane inválida: '$LANE'" \
       "Escolha uma:  ${b}all${n} · ${b}static${n} · ${b}coverage${n} · ${b}smells${n} · ${b}duplication${n} · ${b}security${n}" \
       "" \
       "Ex.:  ${b}pnpm qg${n}   ou   ${b}pnpm qg:smells${n}" ;;
esac

QG_TARGET="${QG_TARGET:-origin/dev}"
if ! BASE="$(git merge-base "$QG_TARGET" HEAD 2>/dev/null)"; then
  _die "Não achei o merge-base com ${b}$QG_TARGET${n}" \
    "Essa branch de destino existe localmente e está atualizada?" \
    "" \
    "Rode  ${b}git fetch origin${n}  e tente de novo," \
    "ou aponte outra base:  ${b}QG_TARGET=origin/dev pnpm qg${n}"
fi

# Arquivo fora do git também conta, para nada novo ficar de fora da medida em silêncio.
if [ -n "$(git status --porcelain)" ]; then
  _die "Working tree com mudanças pendentes" \
    "O Quality Gate mede o que está ${b}COMMITADO${n} (igual ao CI), então a" \
    "árvore precisa estar limpa. Commite as mudanças (para iterar, use" \
    "${b}git commit --amend --no-edit${n}) e rode ${b}pnpm qg${n} de novo."
fi

case "$JSCPD_VERSION" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) _die "Versão do jscpd inválida em ${b}$TOOLS/jscpd.version${n}: '$JSCPD_VERSION'" \
       "O arquivo precisa ter só a versão fixada, por exemplo ${b}5.4.1${n}." ;;
esac

# `export "$kv"` é a forma NOME=VALOR do export; o SC2163 lê errado.
# shellcheck disable=SC2163
while IFS= read -r kv; do [ -n "$kv" ] && export "$kv"; done < <(node "$TOOLS/load-config.mjs")
# Sem isto, a falta do node só apareceria minutos depois, como variável indefinida.
if [ -z "${QG_COVERAGE_THRESHOLD:-}" ]; then
  _die "Falha ao carregar ${b}quality-gate.properties${n}" \
    "O carregador de config não produziu valores. O ${b}node${n} está no PATH?" \
    "" \
    "Teste:  ${b}node .github/quality-gate/load-config.mjs${n}"
fi

case "$LANE" in
  all) SELECTED=(coverage smells duplication security) ;;
  static) SELECTED=(smells duplication security) ;;
  *)   SELECTED=("$LANE") ;;
esac

_selected() { local s; for s in "${SELECTED[@]}"; do [ "$s" = "$1" ] && return 0; done; return 1; }

_has_script() {
  node -e '
    const pkg = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    process.exit(pkg.scripts && pkg.scripts[process.argv[2]] ? 0 : 1);
  ' "$1/package.json" "$2" 2>/dev/null
}

if _selected coverage; then
  command -v pnpm >/dev/null 2>&1 || _die "pnpm não encontrado no PATH" \
    "A lane de cobertura roda as suítes com o pnpm do projeto." \
    "" \
    "Ative com  ${b}npm install -g corepack && corepack enable${n}  e rode de novo."
fi

_rule
printf ' %s🛡  Quality Gate%s    %slane%s %s%s%s    %sbase%s %s%s%s\n' \
  "$b" "$n" "$dim" "$n" "$b" "$LANE" "$n" "$dim" "$n" "$b" "$QG_TARGET" "$n"
_rule
echo

RESULT_COVERAGE=skipped; RESULT_SONAR=skipped; RESULT_JSCPD=skipped; RESULT_SEMGREP=skipped
COV_PROBLEMS=()

GH_LINK_ARGS=()
[ -n "${QG_REPO:-}" ] && [ -n "${QG_HEAD_SHA:-}" ] && GH_LINK_ARGS=(--repo "$QG_REPO" --sha "$QG_HEAD_SHA")
GH_ANNOTATE_ARGS=()
[ "$GHA" = 1 ] && GH_ANNOTATE_ARGS=(--github-annotations)

# Uma lane que não conseguiu medir não pode parecer "nada mudou": o motivo toma o lugar do relatório,
# senão o veredito mostraria o verde de uma execução antiga.
_lane_broke() {
  printf '%s\n\n> [!WARNING]\n> %s\n' "$2" "$3" > "$1"
}

# Separa os caminhos que existem dos que ainda não existem. O jscpd e o Semgrep varrem um caminho
# inexistente sem reclamar e o dão como limpo.
_split_existing() {
  EXISTING=(); MISSING=()
  local p
  for p in "$@"; do
    if [ -e "$p" ]; then EXISTING+=("$p"); else MISSING+=("$p"); fi
  done
}

_append_missing_note() {
  [ "${#MISSING[@]}" -eq 0 ] && return 0
  local p
  { printf '\n> [!NOTE]\n> Caminhos configurados que ainda não existem, nada a medir neles:\n'
    for p in "${MISSING[@]}"; do printf '> - `%s`\n' "$p"; done
  } >> "$1"
}

run_coverage() {
  local report='reports/report-coverage.md' title='## 🛡️ Cobertura do patch'
  local ws ec patch_ec=0 lcovs=() notes=() p
  rm -f "$report"
  local reuse="${QG_COVERAGE_REUSE:-0}" suites_failed=0
  if [ "$reuse" = 1 ] && [ "${QG_SUITES_OUTCOME:-success}" != success ]; then
    suites_failed=1
    COV_PROBLEMS+=("As suítes não passaram no passo \`pnpm coverage\` (${QG_SUITES_OUTCOME}). Veja os logs desse passo.")
  fi
  # Um lcov antigo esconderia uma suíte que quebrou antes de gravar a cobertura.
  [ "$reuse" = 1 ] || for ws in $QG_COVERAGE_WORKSPACES; do rm -rf "$ws/coverage"; done

  for ws in $QG_COVERAGE_WORKSPACES; do
    if [ ! -f "$ws/package.json" ]; then
      notes+=("\`$ws\`: o workspace ainda não existe, nada a medir.")
      continue
    fi
    if ! _has_script "$ws" coverage; then
      notes+=("\`$ws\`: sem script \`coverage\`, nada a medir.")
      continue
    fi
    ec=0
    [ "$reuse" = 1 ] || pnpm --filter "./$ws" run coverage || ec=$?
    [ "$ec" -ne 0 ] && COV_PROBLEMS+=("A suíte de \`$ws\` falhou (exit $ec).")
    if [ -s "$ws/coverage/lcov.info" ]; then
      lcovs+=(--lcov "$ws/coverage/lcov.info")
    elif [ "$ec" -eq 0 ] && [ "$suites_failed" = 0 ]; then
      COV_PROBLEMS+=("A suíte de \`$ws\` passou mas não gerou \`$ws/coverage/lcov.info\`. Nada foi medido nele.")
    fi
  done

  if [ "${#lcovs[@]}" -eq 0 ]; then
    if [ "${#COV_PROBLEMS[@]}" -eq 0 ]; then
      printf '%s\n\n✅ Nenhum workspace com script `coverage` ainda. Nada a medir.\n' "$title" > "$report"
    else
      printf '%s\n\nA cobertura do patch não foi medida: nenhuma suíte gerou lcov.\n' "$title" > "$report"
    fi
  else
    local args=( --base "$BASE" "${lcovs[@]}" --threshold "$QG_COVERAGE_THRESHOLD" --markdown-report "$report" )
    local rt ex
    for rt in $QG_COVERAGE_SOURCE_ROOTS; do args+=( --source-root "$rt" ); done
    set -f; for ex in $QG_COVERAGE_EXCLUSIONS; do args+=( --exclude "$ex" ); done; set +f
    [ "$QG_COVERAGE_BLOCKING" = false ] && args+=( --non-blocking )
    node "$TOOLS/diff-coverage.mjs" "${args[@]}" || patch_ec=$?
    case "$patch_ec" in
      0|1|3) ;;
      *) COV_PROBLEMS+=("A medição da cobertura do patch falhou (exit $patch_ec). Veja os logs.")
         [ -s "$report" ] || printf '%s\n' "$title" > "$report" ;;
    esac
  fi

  { if [ "${#COV_PROBLEMS[@]}" -gt 0 ]; then
      printf '\n> [!CAUTION]\n'
      for p in "${COV_PROBLEMS[@]}"; do printf '> %s\n' "$p"; done
    fi
    if [ "${#notes[@]}" -gt 0 ]; then
      printf '\n> [!NOTE]\n'
      for p in "${notes[@]}"; do printf '> %s\n' "$p"; done
    fi
  } >> "$report"

  if [ "${#COV_PROBLEMS[@]}" -gt 0 ]; then RESULT_COVERAGE=failure
  else
    case "$patch_ec" in
      0) RESULT_COVERAGE=success ;;
      3) RESULT_COVERAGE=warning ;;
      *) RESULT_COVERAGE=failure ;;
    esac
  fi
}

# Um .bin/eslint executável não prova nada: uma cópia no lugar do link passa no `-x` e quebra ao rodar.
# Só uma execução de verdade, com a configuração do gate, mostra que funciona.
_sonar_lint_works() {
  printf '' | "$TOOLS/sonar-lint/node_modules/.bin/eslint" \
    --no-config-lookup --config "$TOOLS/sonar-lint/eslint.config.mjs" \
    --stdin --stdin-filename probe.tsx \
    -f "$TOOLS/sonar-lint/node_modules/eslint-formatter-rdjson/index.js" >/dev/null 2>&1
}

run_smells() {
  local report='reports/report-sonar.md' title='## 🧠 Code smells e complexidade' list_ec=0
  if ! _sonar_lint_works; then
    rm -rf "$TOOLS/sonar-lint/node_modules"
    npm ci --no-audit --no-fund --prefix "$TOOLS/sonar-lint" >/dev/null 2>&1
  fi
  if ! _sonar_lint_works; then
    _lane_broke "$report" "$title" 'O eslint do sonar-lint não roda, nem depois de reinstalar com `npm ci`. **Nada foi medido.**'
    RESULT_SONAR=failure
    return
  fi
  set -f
  # shellcheck disable=SC2086
  git -c core.quotePath=false diff -z --name-only --diff-filter=d "$BASE...HEAD" -- $QG_SMELLS_GLOBS > "$SCRATCH/all-changed.txt" || list_ec=$?
  set +f
  # Lista vazia passa; lista que não pôde ser feita, não. Só a saída do comando e a existência do arquivo
  # distinguem as duas.
  if [ "$list_ec" -ne 0 ] || [ ! -f "$SCRATCH/all-changed.txt" ]; then
    _lane_broke "$report" "$title" 'Não consegui listar os arquivos alterados (o `git diff` falhou ou o scratch sumiu). **Nada foi medido.**'
    RESULT_SONAR=failure
    return
  fi
  # O grep sai com 1 quando só há testes alterados, que é uma lista vazia de verdade.
  grep -zvE '\.test\.(ts|tsx)$' "$SCRATCH/all-changed.txt" > "$SCRATCH/changed.txt"
  if [ ! -f "$SCRATCH/changed.txt" ]; then
    _lane_broke "$report" "$title" 'Não consegui filtrar os arquivos alterados (o scratch sumiu). **Nada foi medido.**'
    RESULT_SONAR=failure
    return
  fi
  if [ ! -s "$SCRATCH/changed.txt" ]; then
    printf '%s\n\n✅ Nenhum arquivo alterado para lint.\n' "$title" > "$report"
    RESULT_SONAR=success
    return
  fi
  xargs -0 -a "$SCRATCH/changed.txt" "$TOOLS/sonar-lint/node_modules/.bin/eslint" \
    --no-config-lookup --config "$TOOLS/sonar-lint/eslint.config.mjs" --no-warn-ignored \
    -f "$TOOLS/sonar-lint/node_modules/eslint-formatter-rdjson/index.js" > "$SCRATCH/eslint-raw.rdjson" 2> "$SCRATCH/eslint.err" || true
  # A versão da base dos mesmos arquivos, para reprovar só o que o PR acrescentou ou piorou.
  local file
  mkdir -p "$SCRATCH/base"
  while IFS= read -r -d '' file; do
    git cat-file -e "$BASE:$file" 2>/dev/null || continue
    mkdir -p "$SCRATCH/base/$(dirname "$file")"
    git show "$BASE:$file" > "$SCRATCH/base/$file"
  done < "$SCRATCH/changed.txt"
  "$TOOLS/sonar-lint/node_modules/.bin/eslint" \
    --no-config-lookup --config "$TOOLS/sonar-lint/eslint.config.mjs" --no-warn-ignored --no-error-on-unmatched-pattern \
    -f "$TOOLS/sonar-lint/node_modules/eslint-formatter-rdjson/index.js" "$SCRATCH/base" > "$SCRATCH/eslint-base.rdjson" 2>> "$SCRATCH/eslint.err" || true
  if node "$TOOLS/eslint-report.mjs" --in "$SCRATCH/eslint-raw.rdjson" --repo-root "$PWD" \
      --base-in "$SCRATCH/eslint-base.rdjson" --base-root "$SCRATCH/base" \
      --markdown-out "$report" "${GH_ANNOTATE_ARGS[@]}" "${GH_LINK_ARGS[@]}"; then
    RESULT_SONAR=success
  else
    RESULT_SONAR=failure
    [ -s "$SCRATCH/eslint.err" ] && cat "$SCRATCH/eslint.err" >&2
  fi
}

run_duplication() {
  local report='reports/report-jscpd.md' title='## 🧬 Duplicação' scan_root
  # shellcheck disable=SC2086
  _split_existing $QG_DUPLICATION_PATHS
  if [ "${#EXISTING[@]}" -eq 0 ]; then
    printf '%s\n\n✅ Nenhum dos caminhos configurados existe ainda. Nada a medir.\n' "$title" > "$report"
    _append_missing_note "$report"
    RESULT_JSCPD=success
    return
  fi
  # Uma varredura por pasta: o que se repete entre o servidor e o cliente é fronteira, não duplicação.
  for scan_root in "${EXISTING[@]}"; do
    npx --yes "jscpd@$JSCPD_VERSION" "$scan_root" --config "$TOOLS/.jscpd.json" \
      --output "$SCRATCH/jscpd-out/$(printf '%s' "$scan_root" | tr '/' '_')" >/dev/null 2>&1 || true
  done
  # O jscpd-diff.mjs só lê `duplicates` e `statistics.total.percentage`: os relatórios se somam sem perda.
  node -e '
    const fs = require("fs"), path = require("path");
    const dir = process.argv[1];
    const parts = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
      .map((d) => path.join(dir, d, "jscpd-report.json"))
      .filter((f) => fs.existsSync(f))
      .map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
    if (parts.length !== Number(process.argv[2])) process.exit(0);
    const sum = (k) => parts.reduce((a, p) => a + (p.statistics?.total?.[k] ?? 0), 0);
    const lines = sum("lines");
    fs.writeFileSync(path.join(dir, "jscpd-report.json"), JSON.stringify({
      duplicates: parts.flatMap((p) => p.duplicates ?? []),
      statistics: { total: { percentage: lines ? (sum("duplicatedLines") / lines) * 100 : 0 } },
    }));
  ' "$SCRATCH/jscpd-out" "${#EXISTING[@]}"
  if [ ! -s "$SCRATCH/jscpd-out/jscpd-report.json" ]; then
    _lane_broke "$report" "$title" 'O jscpd não gerou relatório para todos os caminhos (npx sem rede? scratch sumiu?). **Nada foi medido.**'
    RESULT_JSCPD=failure
    return
  fi
  local roots=() rt
  for rt in "${EXISTING[@]}"; do roots+=(--root "$rt"); done
  if node "$TOOLS/jscpd-diff.mjs" --report "$SCRATCH/jscpd-out/jscpd-report.json" --base "$BASE" \
      "${roots[@]}" --markdown-report "$report" "${GH_LINK_ARGS[@]}"; then
    RESULT_JSCPD=success
  else
    RESULT_JSCPD=failure
  fi
  _append_missing_note "$report"
}

run_security() {
  local report='reports/report-semgrep.md' title='## 🔒 Segurança (Semgrep)' cfgs=() cfg scan_ec=0
  # shellcheck disable=SC2086
  _split_existing $QG_SAST_PATHS
  if [ "${#EXISTING[@]}" -eq 0 ]; then
    printf '%s\n\n✅ Nenhum dos caminhos configurados existe ainda. Nada a medir.\n' "$title" > "$report"
    _append_missing_note "$report"
    RESULT_SEMGREP=success
    return
  fi
  if ! docker info >/dev/null 2>&1; then
    _lane_broke "$report" "$title" 'O Docker não está disponível, e o Semgrep roda num container. **Nada foi medido.** Inicie o Docker e rode `pnpm qg:security` de novo.'
    RESULT_SEMGREP=failure
    return
  fi
  for cfg in $QG_SAST_CONFIGS; do cfgs+=(--config "$cfg"); done
  # O Semgrep trabalha numa cópia dentro do container: o --baseline-commit na pasta montada passa de
  # minutos no Windows, e numa worktree o .git aponta para fora dela. Só o commitado entra, como no resto.
  if ! git bundle create -q "$SCRATCH/repo.bundle" HEAD; then
    _lane_broke "$report" "$title" 'Não consegui empacotar o branch para o Semgrep. **Nada foi medido.**'
    RESULT_SEMGREP=failure
    return
  fi
  # O $BASE já é o merge-base com o HEAD. O usuário é o seu, para o SARIF não ficar com dono root.
  MSYS_NO_PATHCONV=1 docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -v "$(cd "$SCRATCH" && { pwd -W 2>/dev/null || pwd -P; })":/qg "$SEMGREP_IMAGE" \
    sh -c 'git clone -q /qg/repo.bundle /tmp/repo && cd /tmp/repo && exec semgrep scan "$@"' sh "${cfgs[@]}" \
    --severity ERROR --metrics=off --baseline-commit "$BASE" \
    --sarif --output /qg/semgrep.sarif "${EXISTING[@]}" > "$SCRATCH/semgrep.out" 2>&1 || scan_ec=$?
  # Sem --error, o Semgrep sai com 0 com ou sem achados; outro valor é erro dele.
  if [ "$scan_ec" -ne 0 ]; then
    tail -n 30 "$SCRATCH/semgrep.out" >&2
    _lane_broke "$report" "$title" "O Semgrep terminou com erro (exit $scan_ec). **Nada foi medido.** Veja os logs."
    RESULT_SEMGREP=failure
    return
  fi
  if [ ! -s "$SCRATCH/semgrep.sarif" ]; then
    tail -n 30 "$SCRATCH/semgrep.out" >&2
    _lane_broke "$report" "$title" 'O Semgrep não gerou saída. **Nada foi medido.** Veja os logs.'
    RESULT_SEMGREP=failure
    return
  fi
  if node "$TOOLS/semgrep-report.mjs" --in "$SCRATCH/semgrep.sarif" --repo-root "$PWD" \
      --markdown-out "$report" "${GH_ANNOTATE_ARGS[@]}" "${GH_LINK_ARGS[@]}"; then
    RESULT_SEMGREP=success
  else
    RESULT_SEMGREP=failure
  fi
  _append_missing_note "$report"
}

_lane_msg() {
  case "$1" in
    coverage)    echo 'Testes e cobertura do patch' ;;
    smells)      echo 'Code smells e complexidade cognitiva' ;;
    duplication) echo 'Duplicação (jscpd)' ;;
    security)    echo 'Segurança: Semgrep, no Docker' ;;
  esac
}
_lane_label() {
  case "$1" in
    coverage)    echo 'Testes e cobertura' ;;
    smells)      echo 'Code smells' ;;
    duplication) echo 'Duplicação' ;;
    security)    echo 'Segurança (SAST)' ;;
  esac
}
_lane_result() {
  case "$1" in
    coverage)    echo "$RESULT_COVERAGE" ;;
    smells)      echo "$RESULT_SONAR" ;;
    duplication) echo "$RESULT_JSCPD" ;;
    security)    echo "$RESULT_SEMGREP" ;;
  esac
}
_lane_set_failure() {
  case "$1" in
    coverage)    RESULT_COVERAGE=failure ;;
    smells)      RESULT_SONAR=failure ;;
    duplication) RESULT_JSCPD=failure ;;
    security)    RESULT_SEMGREP=failure ;;
  esac
}
_lane_report() {
  case "$1" in
    coverage)    echo 'reports/report-coverage.md' ;;
    smells)      echo 'reports/report-sonar.md' ;;
    duplication) echo 'reports/report-jscpd.md' ;;
    security)    echo 'reports/report-semgrep.md' ;;
  esac
}

for L in "${SELECTED[@]}"; do
  lane_start=$SECONDS
  spin_start "$(_lane_msg "$L")"
  if [ "$QUIET" = 1 ]; then "run_$L" >>"$SCRATCH/$L.log" 2>&1; else "run_$L"; fi
  spin_stop
  el=$((SECONDS - lane_start))
  # Uma lane que rodou e não registrou nada parou antes de medir: é falha.
  if [ "$(_lane_result "$L")" = skipped ]; then
    _lane_set_failure "$L"
    _lane_broke "$(_lane_report "$L")" "## $(_lane_label "$L")" \
      'A lane terminou sem registrar resultado. **Nada foi medido.**'
  fi
  case "$(_lane_result "$L")" in
    success) printf ' %s✔%s  %s%s%s  %s·  %s%s\n' "$g" "$n" "$b" "$(_lane_label "$L")" "$n" "$dim" "$(_fmt_time "$el")" "$n" ;;
    warning) printf ' %s⚠%s  %s%s%s  %s·  %s  ·  cobertura do patch abaixo de %s%%, só aviso%s\n' \
               "$y" "$n" "$b" "$(_lane_label "$L")" "$n" "$dim" "$(_fmt_time "$el")" "$QG_COVERAGE_THRESHOLD" "$n" ;;
    *)       printf ' %s✘%s  %s%s%s  %s·  %s%s\n' "$r" "$n" "$b" "$(_lane_label "$L")" "$n" "$dim" "$(_fmt_time "$el")" "$n" ;;
  esac
  [ -n "${GITHUB_OUTPUT:-}" ] && echo "result_$L=$(_lane_result "$L")" >> "$GITHUB_OUTPUT"
done

overall=0; passc=0; warnc=0; total=0
for L in "${SELECTED[@]}"; do
  res="$(_lane_result "$L")"
  total=$((total + 1))
  case "$res" in
    success) passc=$((passc + 1)) ;;
    warning) passc=$((passc + 1)); warnc=$((warnc + 1)) ;;
    *) overall=1 ;;
  esac
done

echo
_rule
if [ "$overall" = 0 ]; then
  printf ' %s%s✔  Quality Gate: PASSOU%s  %s(%d/%d lanes)%s\n' "$b" "$g" "$n" "$dim" "$passc" "$total" "$n"
else
  printf ' %s%s✘  Quality Gate: REPROVOU%s  %s(%d de %d lanes falhou)%s\n' "$b" "$r" "$n" "$dim" "$((total - passc))" "$total" "$n"
fi
if [ "$warnc" -gt 0 ]; then
  printf ' %s⚠  Cobertura do patch abaixo de %s%%: é só aviso e não bloqueia (qualitygate.coverage.blocking=false).%s\n' \
    "$y" "$QG_COVERAGE_THRESHOLD" "$n"
  printf ' %s   Escreva teste só onde ele pegaria um bug de verdade.%s\n' "$dim" "$n"
fi
_rule

for L in "${SELECTED[@]}"; do
  res="$(_lane_result "$L")"
  [ "$res" = success ] && continue
  echo
  printf '%s%s┈┈ Detalhes · %s ┈┈┈%s\n\n' "$y" "$b" "$(_lane_label "$L")" "$n"
  if [ "$L" = coverage ] && [ "${#COV_PROBLEMS[@]}" -gt 0 ] && [ -s "$SCRATCH/coverage.log" ]; then
    printf ' %súltimas linhas do log das suítes:%s\n' "$dim" "$n"
    tail -n 25 "$SCRATCH/coverage.log"
    echo
  fi
  rp="$(_lane_report "$L")"
  if [ -f "$rp" ]; then cat "$rp"
  else printf ' %sA lane não gerou %s.%s\n' "$r" "$rp" "$n"; fi
done
if [ "$overall" != 0 ] || [ "$warnc" -gt 0 ]; then
  echo
  printf ' %sRelatórios completos em %sreports/report-*.md%s\n' "$dim" "$b" "$n"
fi

exit "$overall"
