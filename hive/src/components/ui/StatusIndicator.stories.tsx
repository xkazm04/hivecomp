import type { Meta, StoryObj } from '@storybook/react';
import { StatusIndicator } from './StatusIndicator';
import type { WorkerStatus } from '../../types/worker';

const meta: Meta<typeof StatusIndicator> = {
  title: 'UI/StatusIndicator',
  component: StatusIndicator,
  tags: ['autodocs'],
  argTypes: {
    status: {
      control: 'select',
      options: ['initializing', 'idle', 'working', 'paused', 'disabled', 'error'] as WorkerStatus[],
      description: 'Current worker status',
    },
    showLabel: {
      control: 'boolean',
      description: 'Show status label text',
    },
    showIcon: {
      control: 'boolean',
      description: 'Show accessible icon (color-blind safe)',
    },
    size: {
      control: 'select',
      options: ['sm', 'md', 'lg'],
      description: 'Size of the indicator',
    },
  },
  parameters: {
    layout: 'centered',
  },
};

export default meta;
type Story = StoryObj<typeof StatusIndicator>;

// Default
export const Default: Story = {
  args: {
    status: 'idle',
    showLabel: true,
    size: 'md',
  },
};

// All statuses
export const Initializing: Story = {
  args: {
    status: 'initializing',
  },
};

export const Idle: Story = {
  args: {
    status: 'idle',
  },
};

export const Working: Story = {
  args: {
    status: 'working',
  },
};

export const Paused: Story = {
  args: {
    status: 'paused',
  },
};

export const Disabled: Story = {
  args: {
    status: 'disabled',
  },
};

export const Error: Story = {
  args: {
    status: 'error',
  },
};

// Size variants
export const Small: Story = {
  args: {
    status: 'working',
    size: 'sm',
  },
};

export const Medium: Story = {
  args: {
    status: 'working',
    size: 'md',
  },
};

export const Large: Story = {
  args: {
    status: 'working',
    size: 'lg',
  },
};

// Without label
export const NoLabel: Story = {
  args: {
    status: 'working',
    showLabel: false,
  },
};

export const NoLabelSmall: Story = {
  args: {
    status: 'working',
    showLabel: false,
    size: 'sm',
  },
};

// All statuses showcase
export const AllStatuses: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <StatusIndicator status="initializing" />
      <StatusIndicator status="idle" />
      <StatusIndicator status="working" />
      <StatusIndicator status="paused" />
      <StatusIndicator status="disabled" />
      <StatusIndicator status="error" />
    </div>
  ),
};

// All sizes showcase
export const AllSizes: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <StatusIndicator status="working" size="sm" />
        <span className="text-gray-400 text-sm">Small</span>
      </div>
      <div className="flex items-center gap-4">
        <StatusIndicator status="working" size="md" />
        <span className="text-gray-400 text-sm">Medium</span>
      </div>
      <div className="flex items-center gap-4">
        <StatusIndicator status="working" size="lg" />
        <span className="text-gray-400 text-sm">Large</span>
      </div>
    </div>
  ),
};

// Without labels - compact view
export const CompactView: Story = {
  render: () => (
    <div className="flex gap-3 items-center">
      <StatusIndicator status="initializing" showLabel={false} />
      <StatusIndicator status="idle" showLabel={false} />
      <StatusIndicator status="working" showLabel={false} />
      <StatusIndicator status="paused" showLabel={false} />
      <StatusIndicator status="disabled" showLabel={false} />
      <StatusIndicator status="error" showLabel={false} />
    </div>
  ),
};

// Dashboard context
export const DashboardHeader: Story = {
  render: () => (
    <div className="bg-hive-surface p-4 rounded-lg flex items-center gap-4">
      <div className="w-10 h-10 rounded-full bg-hive-dark flex items-center justify-center">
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
            d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z"
          />
        </svg>
      </div>
      <div className="flex-1">
        <h3 className="text-white font-medium">GPU Worker</h3>
        <p className="text-gray-400 text-sm">RTX 4070</p>
      </div>
      <StatusIndicator status="working" />
    </div>
  ),
};

// Table row context
export const TableRow: Story = {
  render: () => (
    <div className="w-96">
      <div className="bg-hive-surface rounded-lg divide-y divide-hive-border">
        <div className="p-3 flex items-center justify-between">
          <span className="text-white">Worker 1</span>
          <StatusIndicator status="working" size="sm" />
        </div>
        <div className="p-3 flex items-center justify-between">
          <span className="text-white">Worker 2</span>
          <StatusIndicator status="paused" size="sm" />
        </div>
        <div className="p-3 flex items-center justify-between">
          <span className="text-white">Worker 3</span>
          <StatusIndicator status="error" size="sm" />
        </div>
        <div className="p-3 flex items-center justify-between">
          <span className="text-white">Worker 4</span>
          <StatusIndicator status="disabled" size="sm" />
        </div>
      </div>
    </div>
  ),
};

// Status timeline
export const StatusTimeline: Story = {
  render: () => (
    <div className="space-y-4 w-72">
      <div className="flex items-start gap-3">
        <StatusIndicator status="working" showLabel={false} size="sm" />
        <div>
          <p className="text-white text-sm">Started earning</p>
          <p className="text-gray-500 text-xs">2 minutes ago</p>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <StatusIndicator status="paused" showLabel={false} size="sm" />
        <div>
          <p className="text-white text-sm">Paused - Game detected</p>
          <p className="text-gray-500 text-xs">15 minutes ago</p>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <StatusIndicator status="working" showLabel={false} size="sm" />
        <div>
          <p className="text-white text-sm">Resumed earning</p>
          <p className="text-gray-500 text-xs">1 hour ago</p>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <StatusIndicator status="initializing" showLabel={false} size="sm" />
        <div>
          <p className="text-white text-sm">Worker started</p>
          <p className="text-gray-500 text-xs">3 hours ago</p>
        </div>
      </div>
    </div>
  ),
};

// Animated states comparison
export const AnimatedVsStatic: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <p className="text-gray-400 text-sm mb-2">Animated (pulse)</p>
        <div className="flex gap-4">
          <StatusIndicator status="initializing" />
          <StatusIndicator status="working" />
        </div>
      </div>
      <div>
        <p className="text-gray-400 text-sm mb-2">Static (no animation)</p>
        <div className="flex gap-4">
          <StatusIndicator status="idle" />
          <StatusIndicator status="paused" />
          <StatusIndicator status="disabled" />
          <StatusIndicator status="error" />
        </div>
      </div>
    </div>
  ),
};

// Color-blind accessible version with icons
export const ColorBlindAccessible: Story = {
  render: () => (
    <div className="space-y-6">
      <div>
        <p className="text-gray-400 text-sm mb-3">With Icons (Color-Blind Safe)</p>
        <p className="text-gray-500 text-xs mb-4">
          Each status has a distinct icon shape that works in grayscale
        </p>
        <div className="flex flex-col gap-3">
          <StatusIndicator status="initializing" showIcon={true} />
          <StatusIndicator status="idle" showIcon={true} />
          <StatusIndicator status="working" showIcon={true} />
          <StatusIndicator status="paused" showIcon={true} />
          <StatusIndicator status="disabled" showIcon={true} />
          <StatusIndicator status="error" showIcon={true} />
        </div>
      </div>
      <div>
        <p className="text-gray-400 text-sm mb-3">Without Icons (Legacy)</p>
        <div className="flex flex-col gap-3">
          <StatusIndicator status="initializing" showIcon={false} />
          <StatusIndicator status="idle" showIcon={false} />
          <StatusIndicator status="working" showIcon={false} />
          <StatusIndicator status="paused" showIcon={false} />
          <StatusIndicator status="disabled" showIcon={false} />
          <StatusIndicator status="error" showIcon={false} />
        </div>
      </div>
    </div>
  ),
};

// Grayscale simulation
export const GrayscaleSimulation: Story = {
  render: () => (
    <div className="space-y-4">
      <p className="text-gray-400 text-sm">Simulated grayscale view (using CSS filter)</p>
      <p className="text-gray-500 text-xs mb-4">Icons remain distinguishable without color</p>
      <div className="flex gap-8">
        <div>
          <p className="text-gray-400 text-xs mb-2">Normal</p>
          <div className="flex flex-col gap-2">
            <StatusIndicator status="working" showIcon={true} size="lg" />
            <StatusIndicator status="paused" showIcon={true} size="lg" />
            <StatusIndicator status="error" showIcon={true} size="lg" />
          </div>
        </div>
        <div style={{ filter: 'grayscale(100%)' }}>
          <p className="text-gray-400 text-xs mb-2">Grayscale</p>
          <div className="flex flex-col gap-2">
            <StatusIndicator status="working" showIcon={true} size="lg" />
            <StatusIndicator status="paused" showIcon={true} size="lg" />
            <StatusIndicator status="error" showIcon={true} size="lg" />
          </div>
        </div>
      </div>
    </div>
  ),
};

// Icon only (no label) - compact accessible
export const IconOnlyAccessible: Story = {
  render: () => (
    <div className="space-y-4">
      <p className="text-gray-400 text-sm mb-2">Icon-only (accessible compact view)</p>
      <div className="flex gap-4 items-center">
        <StatusIndicator status="initializing" showIcon={true} showLabel={false} />
        <StatusIndicator status="idle" showIcon={true} showLabel={false} />
        <StatusIndicator status="working" showIcon={true} showLabel={false} />
        <StatusIndicator status="paused" showIcon={true} showLabel={false} />
        <StatusIndicator status="disabled" showIcon={true} showLabel={false} />
        <StatusIndicator status="error" showIcon={true} showLabel={false} />
      </div>
      <p className="text-gray-500 text-xs">
        Screen readers will announce: "Status: [state] - [description]"
      </p>
    </div>
  ),
};
