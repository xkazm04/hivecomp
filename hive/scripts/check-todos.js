#!/usr/bin/env node

/**
 * Pre-commit hook script to warn about TODO comments without issue references.
 *
 * Valid TODO formats (will not trigger warning):
 * - TODO(#123): description
 * - TODO #123: description
 * - TODO GH-123: description
 * - FIXME(#123): description
 *
 * Invalid TODO formats (will trigger warning):
 * - TODO: description
 * - FIXME description
 * - TODO without any issue reference
 */

const { execSync } = require('child_process');
const path = require('path');

// Patterns for valid TODO formats with issue references
const VALID_TODO_PATTERNS = [
  /TODO\s*\(#\d+\)/i,      // TODO(#123)
  /TODO\s+#\d+/i,          // TODO #123
  /TODO\s+GH-\d+/i,        // TODO GH-123
  /FIXME\s*\(#\d+\)/i,     // FIXME(#123)
  /FIXME\s+#\d+/i,         // FIXME #123
  /FIXME\s+GH-\d+/i,       // FIXME GH-123
  /HACK\s*\(#\d+\)/i,      // HACK(#123)
  /XXX\s*\(#\d+\)/i,       // XXX(#123)
];

// Pattern to match any TODO/FIXME/HACK/XXX
const TODO_PATTERN = /\b(TODO|FIXME|HACK|XXX)\b/i;

// File extensions to check
const EXTENSIONS_TO_CHECK = [
  '.ts', '.tsx', '.js', '.jsx',  // TypeScript/JavaScript
  '.rs',                          // Rust
  '.css', '.scss',                // Styles
];

// Directories to ignore
const IGNORED_DIRS = [
  'node_modules',
  'target',
  'dist',
  '.git',
  '.husky',
  'scripts',  // Don't check this script itself
];

function getGitStagedFiles() {
  try {
    const output = execSync('git diff --cached --name-only --diff-filter=ACMR', {
      encoding: 'utf-8',
    });
    return output.trim().split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

function shouldCheckFile(filePath) {
  // Check if file has valid extension
  const ext = path.extname(filePath).toLowerCase();
  if (!EXTENSIONS_TO_CHECK.includes(ext)) {
    return false;
  }

  // Check if file is in ignored directory
  const normalizedPath = filePath.replace(/\\/g, '/');
  for (const ignoredDir of IGNORED_DIRS) {
    if (normalizedPath.includes(`/${ignoredDir}/`) || normalizedPath.startsWith(`${ignoredDir}/`)) {
      return false;
    }
  }

  return true;
}

function checkFileForTodos(filePath) {
  const fs = require('fs');
  const warnings = [];

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');

    lines.forEach((line, index) => {
      const lineNumber = index + 1;

      // Check if line contains a TODO marker
      if (TODO_PATTERN.test(line)) {
        // Check if it has a valid issue reference
        const hasValidReference = VALID_TODO_PATTERNS.some((pattern) => pattern.test(line));

        if (!hasValidReference) {
          // Extract the TODO comment for context
          const match = line.match(/\b(TODO|FIXME|HACK|XXX)[:\s]*(.*)/i);
          const todoText = match ? match[0].trim() : line.trim();

          warnings.push({
            file: filePath,
            line: lineNumber,
            content: todoText.substring(0, 80) + (todoText.length > 80 ? '...' : ''),
          });
        }
      }
    });
  } catch (err) {
    // File might not exist or be readable, skip it
  }

  return warnings;
}

function main() {
  const stagedFiles = getGitStagedFiles();
  const filesToCheck = stagedFiles.filter(shouldCheckFile);

  if (filesToCheck.length === 0) {
    process.exit(0);
  }

  const allWarnings = [];

  for (const file of filesToCheck) {
    const warnings = checkFileForTodos(file);
    allWarnings.push(...warnings);
  }

  if (allWarnings.length > 0) {
    console.warn('\n⚠️  TODO comments found without issue references:\n');
    console.warn('   Consider adding a GitHub issue reference (e.g., TODO(#123): description)\n');

    for (const warning of allWarnings) {
      console.warn(`   ${warning.file}:${warning.line}`);
      console.warn(`      ${warning.content}\n`);
    }

    console.warn('   To create an issue, visit: https://github.com/your-org/hive/issues/new\n');
    console.warn('   To bypass this warning, use: git commit --no-verify\n');

    // Exit with 0 to allow commit (warning only, not blocking)
    // Change to process.exit(1) to make it a blocking error
    process.exit(0);
  }

  process.exit(0);
}

main();
