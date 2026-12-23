#!/usr/bin/env bash
#
# Post-deploy webhook health check for MyanAnts Agent
# Phase 4B - real environment verification (separate from CI mock tests)
#
# Run AFTER every deploy:
#   ./scripts/webhook-health-check.sh
#
# What this verifies (real environment, not mock):
# - Webhook endpoint responds (Deployment Protection OFF check)
# - Response time under 2 seconds (Facebook timeout)
# - Webhook returns 200 for verify challenge
#
# What this does NOT verify:
# - Real message processing (would create real bookings)
# - Real Supabase writes (would pollute production DB)
# - Specific business logic (use mock contract tests in CI)

set -euo pipefail

WEBHOOK_URL="${WEBHOOK_URL:-https://agent.myanants.com/api/messenger/webhook}"
VERIFY_TOKEN="${FB_VERIFY_TOKEN:-}"

echo "=== MyanAnts Webhook Health Check ==="
echo "URL: $WEBHOOK_URL"
echo

# Test 1: Verify endpoint reachable (Deployment Protection check)
echo "[1/3] Endpoint reachable check..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X GET "$WEBHOOK_URL" --max-time 5 || echo "000")

if [[ "$HTTP_CODE" == "401" ]]; then
  echo "  FAIL: Got 401 - Deployment Protection is ON. Disable it in Vercel project settings."
  exit 1
elif [[ "$HTTP_CODE" == "000" ]]; then
  echo "  FAIL: Could not reach endpoint (timeout or network error)."
  exit 1
elif [[ "$HTTP_CODE" =~ ^(200|400|403)$ ]]; then
  echo "  PASS: Endpoint reachable (HTTP $HTTP_CODE)"
else
  echo "  WARN: Got HTTP $HTTP_CODE - unexpected but reachable"
fi

# Test 2: Response time under 2 seconds (Facebook timeout)
echo "[2/3] Response time check..."
ELAPSED=$(curl -s -o /dev/null -w "%{time_total}" -X GET "$WEBHOOK_URL" --max-time 5 || echo "999")
ELAPSED_MS=$(echo "$ELAPSED * 1000" | bc | cut -d. -f1)

if [[ "$ELAPSED_MS" -lt 2000 ]]; then
  echo "  PASS: Response time ${ELAPSED_MS}ms (under 2s threshold)"
else
  echo "  FAIL: Response time ${ELAPSED_MS}ms exceeds 2s Facebook timeout"
  exit 1
fi

# Test 3: GET verify challenge (if VERIFY_TOKEN set)
if [[ -n "$VERIFY_TOKEN" ]]; then
  echo "[3/3] GET verify challenge..."
  CHALLENGE="health_check_$(date +%s)"
  RESULT=$(curl -s "${WEBHOOK_URL}?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=${CHALLENGE}" --max-time 5 || echo "")

  if [[ "$RESULT" == "$CHALLENGE" ]]; then
    echo "  PASS: Verify challenge returned correctly"
  else
    echo "  FAIL: Verify challenge mismatch (got: $RESULT, expected: $CHALLENGE)"
    exit 1
  fi
else
  echo "[3/3] SKIP: FB_VERIFY_TOKEN not set, skipping verify challenge test"
  echo "  To enable: export FB_VERIFY_TOKEN=your_token then re-run"
fi

echo
echo "=== Health check PASSED ==="
echo "Webhook is reachable, fast, and (if token set) verified."
