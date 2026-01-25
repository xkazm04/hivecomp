# Hive Local Development Quick Start Guide

**Goal**: Get both the Hive Worker and Coordinator running on localhost to test the full system.

## Prerequisites

**Required Software:**
- [Docker Desktop](https://www.docker.com/products/docker-desktop) (for PostgreSQL + Redis)
- [Rust](https://rustup.rs/) (for Tauri backend)
- [Node.js 18+](https://nodejs.org/) (for React frontend)
- [Python 3.10+](https://www.python.org/) (for Coordinator)
- Git

**System Requirements:**
- Windows 10/11, macOS, or Linux
- 8GB RAM minimum
- NVIDIA GPU (for actual image generation, optional for testing)

---

## Step 1: Initial Setup (5 minutes)

### 1.1 Navigate to Project Root
```bash
cd /path/to/hivecomp
```

### 1.2 Install Coordinator Dependencies
```bash
cd hive-coordinator
pip install -r requirements.txt
cd ..
```

### 1.3 Install Worker Dependencies
```bash
cd hive
npm install
cd ..
```

---

## Step 2: Start Coordinator Services (5 minutes)

### Option A: Using Docker Compose (Recommended)

**Windows (PowerShell):**
```powershell
cd hive-coordinator

# Start PostgreSQL and Redis first
docker-compose up -d postgres redis

# Wait for services to be healthy (10-15 seconds)
Start-Sleep -Seconds 15

# Initialize database
python scripts/init_db.py

# Start all services
docker-compose up -d
```

**Linux/Mac:**
```bash
cd hive-coordinator

# Make startup script executable
chmod +x ../start-local.sh

# Run startup script
../start-local.sh
```

This will:
1. Start PostgreSQL (port 5432) and Redis (port 6379)
2. Initialize database with schema
3. Start API service (port 8000)
4. Start WebSocket dispatcher (port 8001)
5. Start job matcher service

### Option B: Manual Startup (Without Docker for Services)

```bash
# Terminal 1: Start infrastructure only
cd hive-coordinator
docker-compose up -d postgres redis

# Wait for services (15 seconds)
sleep 15

# Terminal 2: Initialize database
cd hive-coordinator
python scripts/init_db.py

# Terminal 3: Start API service
cd hive-coordinator
python services/api/main.py

# Terminal 4: Start Dispatcher service
cd hive-coordinator
python services/dispatcher/main.py

# Terminal 5: Start Matcher service
cd hive-coordinator
python services/matcher/main.py
```

### Verify Coordinator is Running

Open your browser to:
- **API Health**: http://localhost:8000/health
- **API Docs**: http://localhost:8000/docs
- **Swagger UI**: http://localhost:8000/redoc

You should see the FastAPI documentation interface.

---

## Step 3: Start Hive Worker (2 minutes)

In a **new terminal**:

```bash
cd hive

# Development mode (with hot reload)
npm run tauri dev
```

The Hive application window should open. You'll see the dashboard interface.

### Expected Behavior

1. **GPU Detection**: The app should detect your GPU
2. **Auto-Connect**: If already registered, it will auto-connect to coordinator
3. **Registration**: If first run, complete the onboarding wizard

---

## Step 4: Verify Integration (1 minute)

### Check Worker Status

In the Hive app:
1. Go to **Status Header** (top of dashboard)
2. Look for connection indicator:
   - Green: Connected to coordinator
   - Yellow: Connecting...
   - Red: Disconnected

### Check Coordinator Logs

```bash
# View all logs
cd hive-coordinator
docker-compose logs -f

# View specific service logs
docker-compose logs -f api
docker-compose logs -f dispatcher

# You should see:
# - "Worker connected: worker_xxx"
# - "Heartbeat received from worker_xxx"
```

---

## Step 5: Test Job Flow (5 minutes)

### 5.1 Run Developer Test Client

In a **new terminal**:

```bash
cd tools/dev-client

# Install dependencies (first time only)
pip install -r requirements.txt

# Run test client
python main.py
```

### Expected Output

The test client will:
1. Register a test developer account
2. Add 10,000 test credits
3. List available workers (should show your GPU)
4. Create a generation job
5. Poll for job completion (up to 60 seconds)
6. Display final results

### Sample Output

```
Hive Developer CLI - Test Client
============================================================

Step 1: Register Developer
============================================================
Registering with email: test_1704844856.123@example.com
Registered successfully!
Developer ID: dev_abc123
API Key: hive_dev_xyz789...

Step 2: Add Credits
============================================================
Adding 10,000 credits ($100 equivalent)...
Balance: 10000 credits

Step 3: Check Marketplace
============================================================
Fetching marketplace statistics...
Total workers: 1
Online workers: 1
Found 1 worker(s):
  1. NVIDIA GeForce RTX 3080 - Online
     Models: sdxl-turbo, sd-1.5, flux-schnell

Step 4: Create Generation Job
============================================================
Prompt: "a cute robot holding a flower, digital art"
Model: sdxl-turbo
Resolution: 512x512
Steps: 4
Job created!
Job ID: job_abc123
Status: pending
Cost: 50 credits

Step 5: Wait for Job Completion
============================================================
Polling job status (max 60 seconds)...
[1s] Status: assigned
[6s] Status: processing
[11s] Status: processing
Job completed successfully!
Result URL: http://localhost:8000/results/job_abc123.png
Processing time: 8500ms

Step 6: Final Balance
============================================================
Final balance: 9950 credits

Test Summary
============================================================
All steps completed successfully!
Developer registered: test_1704844856.123@example.com
Job created: job_abc123
Final status: completed
```

---

## Architecture Overview

```
+------------------+
| Developer CLI    | --HTTP--+
| (Test Client)    |         |
+------------------+         |
                             v
                  +------------------+
                  |   Coordinator    |
                  |                  |
                  |  +-----------+   |
                  |  |    API    |   |<---- Port 8000 (REST)
                  |  | (FastAPI) |   |
                  |  +-----+-----+   |
                  |        |         |
                  |  +-----+-----+   |
                  |  |Dispatcher |   |<---- Port 8001 (WebSocket)
                  |  +-----+-----+   |
                  |        |         |
                  |  +-----+-----+   |
                  |  |  Matcher  |   |
                  |  +-----------+   |
                  |                  |
                  |  +-----------+   |
                  |  |PostgreSQL |   |<---- Port 5432
                  |  +-----------+   |
                  |                  |
                  |  +-----------+   |
                  |  |   Redis   |   |<---- Port 6379
                  |  +-----------+   |
                  +------------------+
                           |
                           | WebSocket
                           v
                  +------------------+
                  |  Hive Worker     |
                  |  (Tauri + React) |
                  |                  |
                  |  +-----------+   |
                  |  |   GPU     |   |
                  |  | (NVIDIA)  |   |
                  |  +-----------+   |
                  +------------------+
```

---

## Troubleshooting

### Issue: Worker Not Connecting

**Symptoms:**
- Connection status shows "Disconnected" or "Error"
- Logs show "Connection refused"

**Solutions:**
1. Verify coordinator is running:
   ```bash
   curl http://localhost:8000/health
   ```
2. Check WebSocket dispatcher:
   ```bash
   curl http://localhost:8001/health
   ```
3. Check Hive logs in terminal
4. Verify no firewall blocking ports 8000, 8001

### Issue: No Workers in Marketplace

**Symptoms:**
- Developer client shows "Found 0 workers"
- Job creation times out

**Solutions:**
1. Make sure Hive worker app is running
2. Check worker connection status in Hive UI
3. Verify worker completed registration:
   ```bash
   docker-compose logs dispatcher | grep "Worker connected"
   ```
4. Check Redis for worker sessions:
   ```bash
   docker-compose exec redis redis-cli
   > KEYS worker:session:*
   ```

### Issue: Job Stuck in PENDING

**Symptoms:**
- Job status never changes from "pending"
- No "job_assigned" message in worker

**Solutions:**
1. Check matcher service is running:
   ```bash
   docker-compose logs matcher
   ```
2. Verify job was created in database:
   ```bash
   docker-compose exec postgres psql -U hive -d hive_coordinator -c "SELECT id, status FROM jobs ORDER BY created_at DESC LIMIT 5;"
   ```
3. Check worker supports requested model
4. Restart matcher service:
   ```bash
   docker-compose restart matcher
   ```

### Issue: Database Connection Errors

**Symptoms:**
- "Connection refused" or "Database not found"
- Services fail to start

**Solutions:**
1. Check PostgreSQL is running:
   ```bash
   docker-compose ps postgres
   ```
2. Run database initialization:
   ```bash
   cd hive-coordinator
   python scripts/init_db.py
   ```
3. Check database credentials in `.env` file:
   - User: `hive`
   - Password: `hive_secret`
   - Database: `hive_coordinator`
4. Restart PostgreSQL:
   ```bash
   docker-compose restart postgres
   ```

### Issue: Port Already in Use

**Symptoms:**
- "Address already in use" error
- Services fail to bind to port

**Solutions:**

**Windows:**
```powershell
# Find process using port
netstat -ano | findstr :8000
netstat -ano | findstr :5432

# Kill process by PID
taskkill /PID <pid> /F
```

**Linux/Mac:**
```bash
# Find process using port
lsof -i :8000
lsof -i :8001

# Kill process
kill -9 <pid>
```

### Issue: Docker Images Outdated

**Symptoms:**
- Code changes not reflected in containers
- "ModuleNotFoundError" errors

**Solutions:**
```bash
cd hive-coordinator

# Rebuild images without cache
docker-compose down
docker-compose build --no-cache

# Start fresh
docker-compose up -d
```

---

## Useful Commands

### View Logs

```bash
cd hive-coordinator

# All services
docker-compose logs -f

# Specific service
docker-compose logs -f api
docker-compose logs -f dispatcher
docker-compose logs -f matcher
docker-compose logs -f postgres
docker-compose logs -f redis
```

### Database Access

```bash
cd hive-coordinator

# Connect to PostgreSQL
docker-compose exec postgres psql -U hive -d hive_coordinator

# Run queries
\dt                    # List tables
SELECT * FROM workers; # View workers
SELECT * FROM jobs ORDER BY created_at DESC LIMIT 10; # Recent jobs
\q                     # Quit
```

### Redis Access

```bash
cd hive-coordinator

# Connect to Redis
docker-compose exec redis redis-cli

# Useful commands
KEYS *                 # List all keys
GET worker:session:xxx # Get worker session
LLEN jobs:pending      # Pending jobs count
QUIT                   # Exit
```

### Stop All Services

```bash
cd hive-coordinator

# Stop but keep data
docker-compose stop

# Stop and remove containers (keeps volumes)
docker-compose down

# Stop and remove everything including data
docker-compose down -v
```

### Reset Everything

```bash
# Full reset: delete all data and start fresh
cd hive-coordinator
docker-compose down -v
docker volume prune -f
docker-compose up -d postgres redis
sleep 15
python scripts/init_db.py
docker-compose up -d
```

---

## Database Credentials Reference

| Service    | Host      | Port | User | Password    | Database         |
|------------|-----------|------|------|-------------|------------------|
| PostgreSQL | localhost | 5432 | hive | hive_secret | hive_coordinator |
| Redis      | localhost | 6379 | -    | -           | 0                |

---

## Next Steps

After verifying local integration works:

1. **Test Multi-Worker Setup**
   - Run multiple Hive instances on different machines
   - Test job distribution across workers

2. **Deploy to Cloud**
   - Setup VPS for coordinator
   - Configure domain and SSL
   - Update Hive to use production URL

3. **Build Developer Dashboard**
   - Web UI for job monitoring
   - Analytics and usage stats
   - Billing integration

4. **Production Hardening**
   - Enable rate limiting
   - Add monitoring (Prometheus/Grafana)
   - Configure backups
   - Implement proper secrets management

---

## Additional Resources

- **Full Implementation Plan**: [INTEGRATION_PLAN.md](./INTEGRATION_PLAN.md)
- **Feature Tracking**: [hive/docs/FEATURE_TRACKING.md](./hive/docs/FEATURE_TRACKING.md)
- **Coordinator API Docs**: http://localhost:8000/docs (when running)
- **Coordinator README**: [hive-coordinator/README.md](./hive-coordinator/README.md)

---

## Support

If you encounter issues not covered in this guide:

1. Check coordinator logs: `docker-compose logs -f`
2. Check Hive worker logs in the terminal
3. Review [INTEGRATION_PLAN.md](./INTEGRATION_PLAN.md) for detailed troubleshooting
4. Search existing issues on GitHub
5. Create a new issue with:
   - Steps to reproduce
   - Full error messages
   - Relevant log outputs

---

**You're now ready to test the full Hive P2P GPU compute network locally!**
