import type { Meta, StoryObj } from '@storybook/react';
import { Card, CardHeader, CardTitle, CardContent } from './Card';

const meta: Meta<typeof Card> = {
  title: 'UI/Card',
  component: Card,
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'outlined', 'elevated'],
      description: 'Visual style of the card',
    },
    interactive: {
      control: 'boolean',
      description: 'Make the card clickable/interactive',
    },
  },
  parameters: {
    layout: 'padded',
  },
};

export default meta;
type Story = StoryObj<typeof Card>;

// Default card
export const Default: Story = {
  args: {
    children: (
      <div className="text-white">
        <h3 className="font-semibold mb-2">Default Card</h3>
        <p className="text-gray-400">This is a basic card with default styling.</p>
      </div>
    ),
  },
};

// Variant showcase
export const Outlined: Story = {
  args: {
    variant: 'outlined',
    children: (
      <div className="text-white">
        <h3 className="font-semibold mb-2">Outlined Card</h3>
        <p className="text-gray-400">This card has a transparent background with a border.</p>
      </div>
    ),
  },
};

export const Elevated: Story = {
  args: {
    variant: 'elevated',
    children: (
      <div className="text-white">
        <h3 className="font-semibold mb-2">Elevated Card</h3>
        <p className="text-gray-400">This card has additional shadow for depth.</p>
      </div>
    ),
  },
};

// Interactive cards
export const Interactive: Story = {
  args: {
    interactive: true,
    onClick: () => alert('Card clicked!'),
    children: (
      <div className="text-white">
        <h3 className="font-semibold mb-2">Interactive Card</h3>
        <p className="text-gray-400">Click or press Enter to interact.</p>
      </div>
    ),
  },
};

export const InteractiveElevated: Story = {
  args: {
    variant: 'elevated',
    interactive: true,
    onClick: () => alert('Card clicked!'),
    children: (
      <div className="text-white">
        <h3 className="font-semibold mb-2">Interactive Elevated</h3>
        <p className="text-gray-400">Hover to see the lift effect.</p>
      </div>
    ),
  },
};

// With header and content components
export const WithHeaderAndContent: Story = {
  render: () => (
    <Card className="w-80">
      <CardHeader>
        <CardTitle>GPU Status</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2 text-gray-400">
          <div className="flex justify-between">
            <span>Temperature</span>
            <span className="text-white">65C</span>
          </div>
          <div className="flex justify-between">
            <span>Utilization</span>
            <span className="text-white">78%</span>
          </div>
          <div className="flex justify-between">
            <span>Memory</span>
            <span className="text-white">6.2 / 8 GB</span>
          </div>
        </div>
      </CardContent>
    </Card>
  ),
};

// Dashboard-style stats card
export const StatsCard: Story = {
  render: () => (
    <Card className="w-64">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-gray-400 text-sm">Today's Earnings</p>
          <p className="text-2xl font-bold text-white">$12.45</p>
        </div>
        <div className="w-12 h-12 rounded-full bg-status-earning/20 flex items-center justify-center">
          <svg
            className="w-6 h-6 text-status-earning"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </div>
      </div>
      <div className="mt-4 flex items-center text-status-earning text-sm">
        <svg className="w-4 h-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M5 10l7-7m0 0l7 7m-7-7v18"
          />
        </svg>
        +23% from yesterday
      </div>
    </Card>
  ),
};

// All variants showcase
export const AllVariants: Story = {
  render: () => (
    <div className="flex gap-4">
      <Card className="w-48">
        <div className="text-white">
          <h3 className="font-semibold mb-2">Default</h3>
          <p className="text-gray-400 text-sm">Standard card styling</p>
        </div>
      </Card>
      <Card variant="outlined" className="w-48">
        <div className="text-white">
          <h3 className="font-semibold mb-2">Outlined</h3>
          <p className="text-gray-400 text-sm">Transparent background</p>
        </div>
      </Card>
      <Card variant="elevated" className="w-48">
        <div className="text-white">
          <h3 className="font-semibold mb-2">Elevated</h3>
          <p className="text-gray-400 text-sm">With shadow depth</p>
        </div>
      </Card>
    </div>
  ),
};

// Card grid layout
export const CardGrid: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-4 w-96">
      <Card interactive onClick={() => {}}>
        <div className="text-center">
          <div className="w-10 h-10 rounded-lg bg-hive-yellow/20 flex items-center justify-center mx-auto mb-2">
            <svg
              className="w-5 h-5 text-hive-yellow"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 10V3L4 14h7v7l9-11h-7z"
              />
            </svg>
          </div>
          <p className="text-white font-medium">Power</p>
          <p className="text-gray-400 text-sm">150W</p>
        </div>
      </Card>
      <Card interactive onClick={() => {}}>
        <div className="text-center">
          <div className="w-10 h-10 rounded-lg bg-status-earning/20 flex items-center justify-center mx-auto mb-2">
            <svg
              className="w-5 h-5 text-status-earning"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <p className="text-white font-medium">Status</p>
          <p className="text-gray-400 text-sm">Online</p>
        </div>
      </Card>
      <Card interactive onClick={() => {}}>
        <div className="text-center">
          <div className="w-10 h-10 rounded-lg bg-status-paused/20 flex items-center justify-center mx-auto mb-2">
            <svg
              className="w-5 h-5 text-status-paused"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <p className="text-white font-medium">Uptime</p>
          <p className="text-gray-400 text-sm">12h 30m</p>
        </div>
      </Card>
      <Card interactive onClick={() => {}}>
        <div className="text-center">
          <div className="w-10 h-10 rounded-lg bg-comqute-fuchsia/20 flex items-center justify-center mx-auto mb-2">
            <svg
              className="w-5 h-5 text-comqute-fuchsia"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
          </div>
          <p className="text-white font-medium">Jobs</p>
          <p className="text-gray-400 text-sm">1,234</p>
        </div>
      </Card>
    </div>
  ),
};

// Empty state card
export const EmptyState: Story = {
  render: () => (
    <Card className="w-80">
      <div className="text-center py-6">
        <div className="w-16 h-16 rounded-full bg-hive-surface flex items-center justify-center mx-auto mb-4">
          <svg
            className="w-8 h-8 text-gray-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
            />
          </svg>
        </div>
        <h3 className="text-white font-medium mb-1">No Activity Yet</h3>
        <p className="text-gray-400 text-sm">Start earning to see your activity here.</p>
      </div>
    </Card>
  ),
};
