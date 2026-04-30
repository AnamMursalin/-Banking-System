#!/bin/bash
cd "$(dirname "$0")"
echo "Starting Online Banking Backend..."
echo "Logs: /tmp/banking-backend.log"
nohup node dist/server.js > /tmp/banking-backend.log 2>&1 &
echo $! > /tmp/banking-backend.pid
echo "Server started with PID: $(cat /tmp/banking-backend.pid)"
sleep 2
if ps -p $(cat /tmp/banking-backend.pid) > /dev/null; then
  echo "✅ Server is running"
  echo "Test: curl http://localhost:3001/"
else
  echo "❌ Server failed to start. Check /tmp/banking-backend.log"
fi
