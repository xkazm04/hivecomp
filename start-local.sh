#!/bin/bash
set -e

echo "🚀 Starting Hive Local Development Environment"
echo "=" | tr '\n' '=' | head -c 60 && echo

# Color codes
GREEN='\033[0.32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker first."
    exit 1
fi

# Start infrastructure
echo -e "${BLUE}📦 Starting PostgreSQL and Redis...${NC}"
cd hive-coordinator
docker-compose up -d postgres redis

# Wait for services
echo -e "${YELLOW}⏳ Waiting for database to be ready...${NC}"
sleep 5

# Initialize database
echo -e "${BLUE}🗄️  Initializing database...${NC}"
if [ -f "scripts/init_db.py" ]; then
    python scripts/init_db.py
else
    echo "⚠️  Database init script not found, skipping..."
fi

# Start coordinator services in background
echo -e "${BLUE}🌐 Starting coordinator services...${NC}"
docker-compose up -d api dispatcher matcher

# Wait for coordinator to be ready
echo -e "${YELLOW}⏳ Waiting for coordinator API...${NC}"
max_attempts=30
attempt=0
until curl -s http://localhost:8000/health > /dev/null 2>&1; do
    attempt=$((attempt+1))
    if [ $attempt -ge $max_attempts ]; then
        echo "❌ Coordinator API failed to start after 30 seconds"
        docker-compose logs api
        exit 1
    fi
    echo -n "."
    sleep 1
done
echo ""

echo -e "${GREEN}✅ All coordinator services started!${NC}"
echo "📊 Coordinator API: http://localhost:8000"
echo "🔌 Coordinator WebSocket: ws://localhost:8001"
echo "📚 API Docs: http://localhost:8000/docs"
echo ""

# Instructions for Hive worker
echo -e "${BLUE}💻 To start the Hive worker application:${NC}"
echo "   cd hive"
echo "   npm run tauri dev"
echo ""

echo -e "${BLUE}🧪 To run developer test client:${NC}"
echo "   cd tools/dev-client"
echo "   pip install -r requirements.txt"
echo "   python main.py"
echo ""

echo -e "${GREEN}🎉 Setup complete! Ready for testing.${NC}"
echo ""
echo "Press Ctrl+C to stop all services"

# Keep script running and forward signals
trap 'echo ""; echo "🛑 Stopping services..."; cd hive-coordinator; docker-compose down; exit 0' INT TERM

# Follow logs
cd hive-coordinator
docker-compose logs -f
