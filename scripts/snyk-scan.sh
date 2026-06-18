#!/bin/bash
# snyk-scan.sh — Run all 3 Snyk scan types with structured output
# ─────────────────────────────────────────────────────────────────────
# Usage:
#   ./snyk-scan.sh                          (dep + code scans)
#   ./snyk-scan.sh --image myapp:latest     (dep + code + container)
#   ./snyk-scan.sh --severity critical      (only block on critical)
#
# Exit codes:
#   0 — All scans passed at configured severity threshold
#   1 — One or more high/critical vulnerabilities found
#
# Required env:
#   SNYK_TOKEN — Snyk API token (set as Azure DevOps secret variable)
# ─────────────────────────────────────────────────────────────────────

set -euo pipefail

SEVERITY=${SEVERITY:-"high"}          # high | critical | medium | low
IMAGE=${IMAGE:-""}
REPORT_DIR=${REPORT_DIR:-"reports/snyk"}
FAIL_ON_ISSUES=true

# Color output
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BOLD='\033[1m'; RESET='\033[0m'

ok()   { echo -e "${GREEN}✔${RESET} $1"; }
fail() { echo -e "${RED}✘${RESET} $1"; }
info() { echo -e "${BOLD}▶${RESET} $1"; }

parse_args() {
  while [[ $# -gt 0 ]]; do
    case $1 in
      --image)     IMAGE="$2"; shift 2 ;;
      --severity)  SEVERITY="$2"; shift 2 ;;
      --no-fail)   FAIL_ON_ISSUES=false; shift ;;
      *) shift ;;
    esac
  done
}

check_prerequisites() {
  info "Checking prerequisites..."
  command -v snyk &>/dev/null || { echo "Snyk not installed. Run: npm install -g snyk"; exit 1; }
  [ -n "${SNYK_TOKEN:-}" ]    || { echo "SNYK_TOKEN env var not set"; exit 1; }
  mkdir -p "$REPORT_DIR"
  ok "Prerequisites satisfied"
}

authenticate() {
  info "Authenticating with Snyk..."
  snyk auth "$SNYK_TOKEN" --no-analytics
  ok "Authenticated"
}

scan_dependencies() {
  info "Scan 1/3 — Dependency vulnerability scan (${SEVERITY}+ severity)..."
  echo ""

  local exit_code=0
  snyk test \
    --severity-threshold="$SEVERITY" \
    --policy-path=.snyk \
    --json-file-output="$REPORT_DIR/dep-results.json" \
    --sarif-file-output="$REPORT_DIR/dep-results.sarif" \
    || exit_code=$?

  # Also generate human-readable report
  snyk test \
    --severity-threshold="$SEVERITY" \
    --policy-path=.snyk \
    2>&1 | tee "$REPORT_DIR/dep-report.txt" || true

  if [ $exit_code -eq 0 ]; then
    ok "Dependency scan PASSED — no ${SEVERITY}+ vulnerabilities found"
  else
    fail "Dependency scan FAILED — ${SEVERITY}+ vulnerabilities detected"
    echo -e "${YELLOW}  See: $REPORT_DIR/dep-report.txt${RESET}"
    echo -e "${YELLOW}  Full JSON: $REPORT_DIR/dep-results.json${RESET}"
    return $exit_code
  fi
}

scan_code() {
  info "Scan 2/3 — Static code analysis + secret detection..."
  echo ""

  local exit_code=0
  snyk code test \
    --severity-threshold="$SEVERITY" \
    --sarif-file-output="$REPORT_DIR/code-results.sarif" \
    2>&1 | tee "$REPORT_DIR/code-report.txt" \
    || exit_code=$?

  if [ $exit_code -eq 0 ]; then
    ok "Code scan PASSED — no secrets or code vulnerabilities found"
  else
    fail "Code scan FAILED — issues detected (credentials, injection risks, etc.)"
    echo -e "${YELLOW}  ⚠ Check for hardcoded credentials, SQL injection, XSS risks${RESET}"
    echo -e "${YELLOW}  See: $REPORT_DIR/code-report.txt${RESET}"
    return $exit_code
  fi
}

scan_container() {
  local image="$1"
  info "Scan 3/3 — Container image scan: ${image}..."
  echo ""

  local exit_code=0
  snyk container test "$image" \
    --severity-threshold="$SEVERITY" \
    --policy-path=.snyk \
    --file=app/Dockerfile \
    --sarif-file-output="$REPORT_DIR/container-results.sarif" \
    --json-file-output="$REPORT_DIR/container-results.json" \
    2>&1 | tee "$REPORT_DIR/container-report.txt" \
    || exit_code=$?

  if [ $exit_code -eq 0 ]; then
    ok "Container scan PASSED — no ${SEVERITY}+ OS or package CVEs in image"
  else
    fail "Container scan FAILED — CVEs found in Docker base image or packages"
    echo -e "${YELLOW}  Fix: Update base image (node:20-alpine → node:20-alpine3.xx)${RESET}"
    echo -e "${YELLOW}  See: $REPORT_DIR/container-report.txt${RESET}"
    return $exit_code
  fi
}

print_summary() {
  local dep_status=$1 code_status=$2 container_status=${3:-0}

  echo ""
  echo -e "${BOLD}═══════════════════════════════════════${RESET}"
  echo -e "${BOLD}  Snyk Security Scan Summary${RESET}"
  echo -e "${BOLD}═══════════════════════════════════════${RESET}"
  [ $dep_status -eq 0 ]       && ok "Dependency scan"      || fail "Dependency scan"
  [ $code_status -eq 0 ]      && ok "Code + secret scan"   || fail "Code + secret scan"
  [ -n "$IMAGE" ] && {
    [ $container_status -eq 0 ] && ok "Container image scan" || fail "Container image scan"
  }
  echo ""
  echo -e "  Reports saved to: ${BOLD}$REPORT_DIR/${RESET}"
  echo -e "${BOLD}═══════════════════════════════════════${RESET}"
  echo ""
}

main() {
  parse_args "$@"

  echo ""
  echo -e "${BOLD}BankAPI — Snyk Security Scanning${RESET}"
  echo -e "Severity threshold: ${YELLOW}${SEVERITY}${RESET}"
  echo ""

  check_prerequisites
  authenticate
  echo ""

  local dep_exit=0 code_exit=0 container_exit=0 overall_exit=0

  scan_dependencies  || dep_exit=$?
  echo ""
  scan_code          || code_exit=$?
  echo ""

  if [ -n "$IMAGE" ]; then
    scan_container "$IMAGE" || container_exit=$?
    echo ""
  fi

  print_summary $dep_exit $code_exit $container_exit

  [ $dep_exit -ne 0 ] || [ $code_exit -ne 0 ] || [ $container_exit -ne 0 ] && overall_exit=1

  if [ $overall_exit -ne 0 ] && [ "$FAIL_ON_ISSUES" = "true" ]; then
    echo -e "${RED}${BOLD}Pipeline blocked: security vulnerabilities must be resolved before deployment.${RESET}"
    exit 1
  fi

  exit 0
}

main "$@"
