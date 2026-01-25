# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## Project Overview

hive - Add your project description here.

## Common Commands

### Development
```bash
npm run dev          # Start development server
npm run build        # Build for production
npm run tauri        # Run Tauri commands
npm run storybook    # Start Storybook dev server
```

### Linting & Formatting
```bash
npm run lint         # Run ESLint (errors on warnings)
npm run lint:fix     # Run ESLint and auto-fix issues
npm run format       # Format all files with Prettier
npm run format:check # Check if files are formatted
```

## Architecture Overview

Add information about your project architecture, key patterns, and conventions.

## Code Style Conventions

This project uses ESLint and Prettier for consistent code quality and formatting.

### ESLint Rules
- **TypeScript**: Uses `@typescript-eslint` for type-aware linting
- **React**: Configured with `react`, `react-hooks`, and JSX runtime support
- **Unused Variables**: Warnings for unused vars (prefix with `_` to ignore)
- **Console Statements**: Only `console.warn` and `console.error` allowed
- **Prettier Integration**: ESLint runs Prettier as a rule

### Prettier Configuration
- **Semi-colons**: Required (`;`)
- **Quotes**: Single quotes (`'`)
- **Tab Width**: 2 spaces
- **Trailing Commas**: ES5 compatible (`es5`)
- **Print Width**: 100 characters
- **Arrow Parens**: Always required (`(x) => x`)
- **End of Line**: Auto (cross-platform)

### Pre-commit Hook
A pre-commit hook automatically runs on staged files:
- TypeScript/TSX files: ESLint fix + Prettier format
- CSS/JSON files: Prettier format

### Best Practices
1. Run `npm run lint:fix` before committing to catch issues early
2. Use `npm run format` to format the entire codebase
3. Prefix intentionally unused variables with underscore (`_`)
4. Avoid `console.log` - use `console.warn` or `console.error` for debugging
5. Follow React hooks rules (dependencies array, hook ordering)

## Important Conventions

### Path Aliases

This project uses TypeScript path aliases for cleaner imports. Always use path aliases instead of relative imports when importing from `src/`:

```typescript
// ✅ Good - use path aliases
import { Button } from '@/components/ui/Button';
import { useWorkerStore } from '@/stores/worker-store';
import { createLogger } from '@/lib/logger';
import type { GpuDevice } from '@/types/gpu';

// ❌ Bad - avoid relative imports
import { Button } from '../../components/ui/Button';
import { useWorkerStore } from '../stores/worker-store';
```

**Available aliases:**
- `@/*` → `src/*` (catch-all)
- `@/components/*` → `src/components/*`
- `@/lib/*` → `src/lib/*`
- `@/stores/*` → `src/stores/*`
- `@/types/*` → `src/types/*`
- `@/routes/*` → `src/routes/*`
- `@/hooks/*` → `src/hooks/*`

**Benefits:**
- Imports don't break when files are moved
- Clearer and more readable imports
- No need to count `../` levels
- Self-documenting file locations

Document your coding standards, naming conventions, and best practices.
