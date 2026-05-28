#!/bin/bash
set -euo pipefail
# backend/test-api.sh
# Usage: BASE_URL=https://your-n8n.com/webhook bash test-api.sh

BASE_URL=${BASE_URL:-http://localhost:5678/webhook}

echo "=== Register ==="
RES=$(curl -s -X POST "$BASE_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"testpass123"}')
echo "$RES"
TOKEN=$(echo "$RES" | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

echo ""
echo "=== Login ==="
curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"testpass123"}'

echo ""
echo "=== Create Habit ==="
HABIT=$(curl -s -X POST "$BASE_URL/habits" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"name":"Meditate","type":"binary","color":"#FF6584","ring_order":1}')
echo "$HABIT"
HABIT_ID=$(echo "$HABIT" | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")

echo ""
echo "=== Get Habits ==="
curl -s "$BASE_URL/habits" -H "Authorization: Bearer $TOKEN"

echo ""
echo "=== Log Completion ==="
curl -s -X POST "$BASE_URL/completions" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"habit_id\":\"$HABIT_ID\",\"date\":\"$(date +%Y-%m-%d)\",\"value\":1}"

echo ""
echo "=== Get History ==="
curl -s "$BASE_URL/history?start=$(date +%Y-%m-01)&end=$(date +%Y-%m-%d)" \
  -H "Authorization: Bearer $TOKEN"

echo ""
