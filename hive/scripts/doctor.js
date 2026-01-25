#!/usr/bin/env node

/**
 * Development Environment Health Check Script
 *
 * Validates that all required dependencies and tools are properly installed
 * for developing the Hive application.
 *
 * Usage: npm run doctor
 */

import { execSync, exec } from 'child_process';
import { createServer } from 'net';
import { existsSync } from 'fs';
import { platform, homedir } from 'os';
import { join } from 'path';

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
};

const PASS = `${colors.green}✓${colors.reset}`;
const FAIL = `${colors.red}✗${colors.reset}`;
const WARN = `${colors.yellow}⚠${colors.reset}`;

// Minimum required versions
const REQUIREMENTS = {
  node: '18.0.0',
  npm: '8.0.0',
};

const results = [];

function log(message) {
  console.log(message);
}

function header(text) {
  log(`\n${colors.cyan}${colors.bold}${text}${colors.reset}`);
  log(colors.dim + '─'.repeat(50) + colors.reset);
}

function addResult(name, passed, message, fix = null) {
  results.push({ name, passed, message, fix });
  const icon = passed ? PASS : FAIL;
  log(`  ${icon} ${name}: ${message}`);
  if (!passed && fix) {
    log(`    ${colors.dim}Fix: ${fix}${colors.reset}`);
  }
}

function addWarning(name, message, fix = null) {
  results.push({ name, passed: 'warn', message, fix });
  log(`  ${WARN} ${name}: ${message}`);
  if (fix) {
    log(`    ${colors.dim}Fix: ${fix}${colors.reset}`);
  }
}

function execCommand(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  }
}

function parseVersion(versionStr) {
  if (!versionStr) return null;
  const match = versionStr.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return {
    major: parseInt(match[1], 10),
    minor: parseInt(match[2], 10),
    patch: parseInt(match[3], 10),
    full: `${match[1]}.${match[2]}.${match[3]}`,
  };
}

function compareVersions(current, required) {
  const curr = parseVersion(current);
  const req = parseVersion(required);
  if (!curr || !req) return false;

  if (curr.major > req.major) return true;
  if (curr.major < req.major) return false;
  if (curr.minor > req.minor) return true;
  if (curr.minor < req.minor) return false;
  return curr.patch >= req.patch;
}

function checkPort(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => {
      resolve(false);
    });
    server.once('listening', () => {
      server.close();
      resolve(true);
    });
    server.listen(port, '127.0.0.1');
  });
}

// Check Node.js version
function checkNode() {
  const version = execCommand('node --version');
  if (!version) {
    addResult('Node.js', false, 'Not installed', 'Install Node.js from https://nodejs.org/');
    return;
  }

  const parsed = parseVersion(version);
  if (!parsed) {
    addResult('Node.js', false, `Invalid version: ${version}`, 'Reinstall Node.js from https://nodejs.org/');
    return;
  }

  const meets = compareVersions(version, REQUIREMENTS.node);
  addResult(
    'Node.js',
    meets,
    `${parsed.full} ${meets ? '' : `(requires >= ${REQUIREMENTS.node})`}`,
    meets ? null : 'Update Node.js: https://nodejs.org/'
  );
}

// Check npm version
function checkNpm() {
  const version = execCommand('npm --version');
  if (!version) {
    addResult('npm', false, 'Not installed', 'npm should be installed with Node.js');
    return;
  }

  const parsed = parseVersion(version);
  if (!parsed) {
    addResult('npm', false, `Invalid version: ${version}`, 'Reinstall Node.js to fix npm');
    return;
  }

  const meets = compareVersions(version, REQUIREMENTS.npm);
  addResult(
    'npm',
    meets,
    `${parsed.full} ${meets ? '' : `(requires >= ${REQUIREMENTS.npm})`}`,
    meets ? null : 'Update npm: npm install -g npm@latest'
  );
}

// Check Rust toolchain
function checkRust() {
  const rustcVersion = execCommand('rustc --version');
  if (!rustcVersion) {
    addResult(
      'Rust',
      false,
      'Not installed',
      platform() === 'win32'
        ? 'Install from https://rustup.rs/ or run: winget install Rustlang.Rustup'
        : 'Install from https://rustup.rs/ or run: curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh'
    );
    return;
  }

  const parsed = parseVersion(rustcVersion);
  addResult('Rust', true, parsed ? parsed.full : rustcVersion);

  // Check cargo
  const cargoVersion = execCommand('cargo --version');
  if (!cargoVersion) {
    addResult('Cargo', false, 'Not found (should be installed with Rust)', 'Reinstall Rust via rustup');
    return;
  }

  const cargoParsed = parseVersion(cargoVersion);
  addResult('Cargo', true, cargoParsed ? cargoParsed.full : cargoVersion);
}

// Check Tauri CLI
function checkTauriCli() {
  // Check if @tauri-apps/cli is in package.json devDependencies
  const tauriVersion = execCommand('npx tauri --version');
  if (!tauriVersion) {
    addResult(
      'Tauri CLI',
      false,
      'Not installed or not accessible',
      'Run: npm install @tauri-apps/cli --save-dev'
    );
    return;
  }

  const parsed = parseVersion(tauriVersion);
  addResult('Tauri CLI', true, parsed ? parsed.full : tauriVersion);
}

// Check NVML availability
function checkNvml() {
  const isWindows = platform() === 'win32';

  // Try nvidia-smi which uses NVML
  const nvidiaSmi = execCommand('nvidia-smi --version');
  if (nvidiaSmi) {
    // Extract driver version
    const driverMatch = nvidiaSmi.match(/DRIVER\s+version\s*:\s*([0-9.]+)/i) ||
                        nvidiaSmi.match(/([0-9]+\.[0-9]+)/);
    const driverVersion = driverMatch ? driverMatch[1] : 'detected';
    addResult('NVML (NVIDIA)', true, `Driver ${driverVersion}`);
    return;
  }

  // Check if nvml.dll exists on Windows
  if (isWindows) {
    const nvmlPaths = [
      'C:\\Windows\\System32\\nvml.dll',
      'C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvml.dll',
    ];

    const found = nvmlPaths.find(p => existsSync(p));
    if (found) {
      addWarning(
        'NVML (NVIDIA)',
        'DLL found but nvidia-smi not accessible',
        'Ensure NVIDIA drivers are properly installed and nvidia-smi is in PATH'
      );
      return;
    }
  }

  addWarning(
    'NVML (NVIDIA)',
    'Not detected (OK for development without GPU)',
    'Install NVIDIA drivers from https://www.nvidia.com/Download/index.aspx'
  );
}

// Check port availability
async function checkPorts() {
  const ports = [
    { port: 1420, name: 'Vite dev server' },
    { port: 1421, name: 'Tauri dev server' },
  ];

  for (const { port, name } of ports) {
    const available = await checkPort(port);
    if (available) {
      addResult(`Port ${port}`, true, `Available (${name})`);
    } else {
      addResult(
        `Port ${port}`,
        false,
        `In use (${name})`,
        platform() === 'win32'
          ? `Run: netstat -ano | findstr :${port} then taskkill /PID <PID> /F`
          : `Run: lsof -i :${port} then kill <PID>`
      );
    }
  }
}

// Check GPUHive directories exist
function checkGpuHiveDirectories() {
  const home = homedir();
  const gpuHiveDir = join(home, 'GPUHive');
  const dirs = [
    { path: gpuHiveDir, name: 'GPUHive root' },
    { path: join(gpuHiveDir, 'bin'), name: 'bin directory' },
    { path: join(gpuHiveDir, 'models'), name: 'models directory' },
    { path: join(gpuHiveDir, 'outputs'), name: 'outputs directory' },
  ];

  const missing = dirs.filter(d => !existsSync(d.path));

  if (missing.length === 0) {
    addResult('GPUHive directories', true, 'All directories exist');
  } else if (missing.length === dirs.length) {
    addWarning(
      'GPUHive directories',
      'Not created (OK for initial development)',
      platform() === 'win32'
        ? 'Run in PowerShell: mkdir "$env:USERPROFILE\\GPUHive\\bin", "$env:USERPROFILE\\GPUHive\\models", "$env:USERPROFILE\\GPUHive\\outputs"'
        : 'Run: mkdir -p ~/GPUHive/{bin,models,outputs}'
    );
  } else {
    const missingNames = missing.map(d => d.name).join(', ');
    addWarning(
      'GPUHive directories',
      `Missing: ${missingNames}`,
      'See README.md for directory setup instructions'
    );
  }
}

// Check sd.cpp binary
function checkSdCpp() {
  const home = homedir();
  const binPath = join(home, 'GPUHive', 'bin');
  const sdExe = platform() === 'win32' ? 'sd-cuda.exe' : 'sd-cuda';
  const sdPath = join(binPath, sdExe);

  if (existsSync(sdPath)) {
    addResult('sd.cpp binary', true, `Found at ${sdPath}`);
  } else {
    addWarning(
      'sd.cpp binary',
      'Not found (required for inference)',
      'Download from https://github.com/leejet/stable-diffusion.cpp/releases'
    );
  }
}

// Print summary
function printSummary() {
  const passed = results.filter(r => r.passed === true).length;
  const failed = results.filter(r => r.passed === false).length;
  const warnings = results.filter(r => r.passed === 'warn').length;

  header('Summary');
  log(`  ${PASS} Passed: ${passed}`);
  if (warnings > 0) log(`  ${WARN} Warnings: ${warnings}`);
  if (failed > 0) log(`  ${FAIL} Failed: ${failed}`);

  if (failed > 0) {
    log(`\n${colors.red}${colors.bold}Some checks failed. Please fix the issues above before proceeding.${colors.reset}`);
    process.exit(1);
  } else if (warnings > 0) {
    log(`\n${colors.yellow}All critical checks passed, but there are warnings to review.${colors.reset}`);
    process.exit(0);
  } else {
    log(`\n${colors.green}${colors.bold}All checks passed! Your environment is ready for development.${colors.reset}`);
    process.exit(0);
  }
}

// Main execution
async function main() {
  log(`\n${colors.bold}🔍 Hive Development Environment Health Check${colors.reset}`);
  log(colors.dim + '=' .repeat(50) + colors.reset);

  header('Core Tools');
  checkNode();
  checkNpm();

  header('Rust Toolchain');
  checkRust();
  checkTauriCli();

  header('GPU & NVML');
  checkNvml();

  header('Network Ports');
  await checkPorts();

  header('Application Directories');
  checkGpuHiveDirectories();
  checkSdCpp();

  printSummary();
}

main().catch((err) => {
  console.error(`${FAIL} Health check failed with error:`, err.message);
  process.exit(1);
});
