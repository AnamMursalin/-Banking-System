#!/bin/bash
cd "$(dirname "$0")"

# Kill existing server
pkill -f "node dist/server" 2>/dev/null
sleep 1

# Start server
echo "Starting server..."
nohup node dist/server.js > /tmp/banking-backend.log 2>&1 &
SERVER_PID=$!
echo "Server PID: $SERVER_PID"

# Wait for server to start
sleep 3

# Test endpoints
echo -e "\n--- Testing Root Endpoint ---"
curl -s http://localhost:3001/ | head -5

echo -e "\n--- Testing Health Endpoint ---"
curl -s http://localhost:3001/api/health | head -10

echo -e "\n--- Testing Accounts Endpoint (should 401 without auth) ---"
curl -s http://localhost:3001/api/accounts | head -5

echo -e "\n--- Server Log (last 10 lines) ---"
tail -10 /tmp/banking-backend.log

echo -e "\nDone. Server running with PID: $SERVER_PID"
