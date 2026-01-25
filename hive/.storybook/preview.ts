import type { Preview } from '@storybook/react';
import '../src/index.css';

// Mock Tauri globals for Storybook
if (typeof window !== 'undefined') {
  // Ensure Tauri API thinks it's NOT in Tauri environment
  // This will make our mock responses in src/lib/tauri.ts activate
  delete (window as Record<string, unknown>).__TAURI_INTERNALS__;
}

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      default: 'dark',
      values: [
        { name: 'dark', value: '#070B14' }, // comqute-darker
        { name: 'surface', value: '#141824' }, // comqute-surface
        { name: 'card', value: '#1A1F2E' }, // comqute-card
      ],
    },
    layout: 'centered',
  },
};

export default preview;
