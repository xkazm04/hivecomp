# Comqute (GPU Hive)

[![CI](https://github.com/YOUR_USERNAME/hive/actions/workflows/ci.yml/badge.svg)](https://github.com/YOUR_USERNAME/hive/actions/workflows/ci.yml)

A peer-to-peer GPU compute network desktop application that allows users to earn money by sharing their GPU for AI image generation tasks.

## Overview

Comqute connects GPU owners with a decentralized network that processes AI image generation requests. Users download AI models locally and earn cryptocurrency by completing inference jobs from the network.

### How It Works

1. **GPU Detection** - The app automatically detects your GPU and determines which AI models are compatible based on VRAM
2. **Model Selection** - Choose from supported models (SD 1.5, SDXL, Flux) based on your GPU capabilities
3. **Download & Run** - Download your selected model and start earning by processing image generation requests
4. **Earn Rewards** - Get paid per image generated, with higher-end models earning more per job

## Features

- **Automatic GPU Detection** - Uses NVML to detect NVIDIA GPUs and assess compatibility
- **Model Compatibility** - Shows which models can run on your hardware with estimated earnings
- **Real-time Dashboard** - Monitor earnings, GPU stats, and job activity
- **System Tray** - Runs in the background with minimal footprint
- **Guided Onboarding** - Step-by-step setup for new users

## Supported Models

| Model | Min VRAM | Price/Image | Network Demand |
|-------|----------|-------------|----------------|
| SD 1.5 | 4 GB | $0.001 | 250K/week |
| SDXL Turbo | 6 GB | $0.003 | 180K/week |
| SDXL Base 1.0 | 8 GB | $0.005 | 95K/week |
| Flux Schnell | 10 GB | $0.008 | 45K/week |
| Flux Dev | 12 GB | $0.015 | 28K/week |

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Framer Motion
- **Desktop**: Tauri 2 (Rust backend)
- **State Management**: Zustand
- **Inference Engine**: stable-diffusion.cpp (sd.cpp)
- **GPU Monitoring**: NVML (NVIDIA Management Library)

## Prerequisites

- **Node.js** 18+
- **Rust** (latest stable)
- **NVIDIA GPU** with updated drivers (for production use)
- **Windows 10/11** (primary target platform)

## Getting Started

### 1. Clone the Repository

```bash
git clone <repository-url>
cd hive
```

### 2. Install Dependencies

```bash
# Install frontend dependencies
npm install

# Rust dependencies are handled automatically by Cargo
```

### 3. Development Mode

```bash
# Start the Tauri dev server (frontend + backend)
npm run tauri dev
```

This will:
- Start Vite dev server for hot-reload
- Compile the Rust backend
- Launch the desktop application

### 4. Production Build

```bash
npm run tauri build
```

The installer will be generated in `src-tauri/target/release/bundle/`.

## Project Structure

```
hive/
├── src/                    # React frontend
│   ├── components/
│   │   ├── dashboard/      # Main dashboard widgets
│   │   ├── onboarding/     # Setup wizard steps
│   │   └── ui/             # Reusable UI components
│   ├── lib/                # Utilities and helpers
│   │   ├── model-catalog.ts    # Supported models
│   │   └── gpu-compatibility.ts # VRAM matching
│   ├── routes/             # Page components
│   └── stores/             # Zustand state stores
├── src-tauri/              # Rust backend
│   ├── src/
│   │   ├── commands/       # Tauri IPC commands
│   │   ├── services/       # Business logic
│   │   └── models/         # Data structures
│   └── Cargo.toml
└── package.json
```

## Manual Setup (Development)

For development testing with real inference:

### Download sd.cpp Binary

1. Go to [stable-diffusion.cpp releases](https://github.com/leejet/stable-diffusion.cpp/releases)
2. Download the Windows CUDA release (e.g., `sd-master-*-bin-win-cuda-cu12.2-x64.zip`)
3. Extract and rename `sd.exe` to `sd-cuda.exe`
4. Place in `~/GPUHive/bin/`

### Download a Model

1. Download SDXL Turbo from HuggingFace:
   - [sd_xl_turbo_1.0_fp16.safetensors](https://huggingface.co/stabilityai/sdxl-turbo)
2. Place in `~/GPUHive/models/`

### Create Directory Structure

```powershell
mkdir "$env:USERPROFILE\GPUHive"
mkdir "$env:USERPROFILE\GPUHive\bin"
mkdir "$env:USERPROFILE\GPUHive\models"
mkdir "$env:USERPROFILE\GPUHive\outputs"
```

### Verify Installation

```bash
cd ~/GPUHive
./bin/sd-cuda.exe -m "./models/sd_xl_turbo_1.0_fp16.safetensors" -p "a cat" -o "./outputs/test.png" --steps 4
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server only |
| `npm run build` | Build frontend for production |
| `npm run tauri dev` | Full development mode with Tauri |
| `npm run tauri build` | Build production installer |
| `npm run doctor` | Run environment health check |

### Environment Health Check

Before starting development, run the health check to verify your environment is properly configured:

```bash
npm run doctor
```

This validates:
- **Node.js** - Version 18+ required
- **npm** - Version 8+ required
- **Rust toolchain** - rustc and cargo
- **Tauri CLI** - @tauri-apps/cli package
- **NVML** - NVIDIA GPU drivers (optional for development)
- **Ports 1420/1421** - Must be available for dev server

The script outputs ✓ for passing checks and ✗ for failures, with actionable fix commands for each issue.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Desktop Application                       │
├─────────────────────────────────────────────────────────────┤
│  React Frontend (Tauri WebView)                             │
│  ├── Onboarding Wizard                                      │
│  ├── Dashboard & Stats                                      │
│  └── Settings & Model Management                            │
├─────────────────────────────────────────────────────────────┤
│  Rust Backend (Tauri)                                       │
│  ├── GPU Detection (NVML)                                   │
│  ├── Model Download Manager                                 │
│  ├── Inference Engine (sd.cpp sidecar)                     │
│  └── Network Communication                                  │
├─────────────────────────────────────────────────────────────┤
│  stable-diffusion.cpp                                       │
│  └── Local AI Model Inference                              │
└─────────────────────────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────────────────────────┐
│              Comqute Coordinator Network                     │
│  ├── Job Distribution                                       │
│  ├── Payment Processing                                     │
│  └── Model Registry                                         │
└─────────────────────────────────────────────────────────────┘
```

## License

MIT
