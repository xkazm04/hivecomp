import type { Meta, StoryObj } from '@storybook/react';
import { CircularGauge } from './CircularGauge';

const meta: Meta<typeof CircularGauge> = {
  title: 'UI/CircularGauge',
  component: CircularGauge,
  tags: ['autodocs'],
  argTypes: {
    value: {
      control: { type: 'range', min: 0, max: 100, step: 1 },
      description: 'Current value',
    },
    max: {
      control: { type: 'number', min: 1 },
      description: 'Maximum value',
    },
    size: {
      control: { type: 'range', min: 40, max: 200, step: 10 },
      description: 'Size in pixels',
    },
    strokeWidth: {
      control: { type: 'range', min: 2, max: 20, step: 1 },
      description: 'Stroke width in pixels',
    },
    label: {
      control: 'text',
      description: 'Label text below value',
    },
    unit: {
      control: 'text',
      description: 'Unit suffix (e.g., %, C, W)',
    },
    variant: {
      control: 'select',
      options: ['default', 'success', 'warning', 'danger'],
      description: 'Color variant (auto-selects based on value if default)',
    },
  },
  parameters: {
    layout: 'centered',
  },
};

export default meta;
type Story = StoryObj<typeof CircularGauge>;

// Default with auto-variant
export const Default: Story = {
  args: {
    value: 45,
    max: 100,
  },
};

// Temperature gauge
export const Temperature: Story = {
  args: {
    value: 65,
    max: 100,
    label: 'Temp',
    unit: 'C',
  },
};

// Percentage gauge
export const Percentage: Story = {
  args: {
    value: 78,
    max: 100,
    label: 'GPU',
    unit: '%',
  },
};

// Different sizes
export const Small: Story = {
  args: {
    value: 50,
    size: 60,
    strokeWidth: 6,
    label: 'CPU',
    unit: '%',
  },
};

export const Medium: Story = {
  args: {
    value: 50,
    size: 80,
    strokeWidth: 8,
    label: 'CPU',
    unit: '%',
  },
};

export const Large: Story = {
  args: {
    value: 50,
    size: 120,
    strokeWidth: 10,
    label: 'CPU',
    unit: '%',
  },
};

// Variants
export const Success: Story = {
  args: {
    value: 30,
    variant: 'success',
    label: 'Temp',
    unit: 'C',
  },
};

export const Warning: Story = {
  args: {
    value: 70,
    variant: 'warning',
    label: 'Temp',
    unit: 'C',
  },
};

export const Danger: Story = {
  args: {
    value: 85,
    variant: 'danger',
    label: 'Temp',
    unit: 'C',
  },
};

// Edge cases
export const ZeroValue: Story = {
  args: {
    value: 0,
    max: 100,
    label: 'Usage',
    unit: '%',
  },
};

export const FullValue: Story = {
  args: {
    value: 100,
    max: 100,
    label: 'Usage',
    unit: '%',
  },
};

export const OverMax: Story = {
  args: {
    value: 120,
    max: 100,
    label: 'Clipped',
    unit: '%',
  },
  parameters: {
    docs: {
      description: {
        story: 'Values exceeding max are clamped to 100%',
      },
    },
  },
};

export const NegativeValue: Story = {
  args: {
    value: -10,
    max: 100,
    label: 'Clipped',
    unit: '%',
  },
  parameters: {
    docs: {
      description: {
        story: 'Negative values are clamped to 0%',
      },
    },
  },
};

// Custom max value
export const CustomMax: Story = {
  args: {
    value: 150,
    max: 220,
    label: 'Power',
    unit: 'W',
  },
};

// Auto-variant showcase
export const AutoVariantLow: Story = {
  args: {
    value: 35,
    label: 'Temp',
    unit: 'C',
    variant: 'default',
  },
  parameters: {
    docs: {
      description: {
        story: 'With default variant, low values (<60%) show green',
      },
    },
  },
};

export const AutoVariantMid: Story = {
  args: {
    value: 70,
    label: 'Temp',
    unit: 'C',
    variant: 'default',
  },
  parameters: {
    docs: {
      description: {
        story: 'With default variant, mid values (60-80%) show yellow',
      },
    },
  },
};

export const AutoVariantHigh: Story = {
  args: {
    value: 85,
    label: 'Temp',
    unit: 'C',
    variant: 'default',
  },
  parameters: {
    docs: {
      description: {
        story: 'With default variant, high values (>80%) show red',
      },
    },
  },
};

// Dashboard usage showcase
export const GpuStats: Story = {
  render: () => (
    <div className="flex gap-6">
      <CircularGauge value={65} label="Temp" unit="C" />
      <CircularGauge value={78} label="GPU" unit="%" />
      <CircularGauge value={55} label="Memory" unit="%" />
      <CircularGauge value={150} max={220} label="Power" unit="W" />
    </div>
  ),
};

// Size comparison
export const SizeComparison: Story = {
  render: () => (
    <div className="flex gap-4 items-center">
      <CircularGauge value={65} size={50} strokeWidth={4} label="XS" />
      <CircularGauge value={65} size={70} strokeWidth={6} label="S" />
      <CircularGauge value={65} size={90} strokeWidth={8} label="M" />
      <CircularGauge value={65} size={120} strokeWidth={10} label="L" />
      <CircularGauge value={65} size={150} strokeWidth={12} label="XL" />
    </div>
  ),
};

// Variant comparison
export const VariantComparison: Story = {
  render: () => (
    <div className="flex gap-6">
      <div className="text-center">
        <CircularGauge value={50} variant="success" label="Success" />
      </div>
      <div className="text-center">
        <CircularGauge value={50} variant="warning" label="Warning" />
      </div>
      <div className="text-center">
        <CircularGauge value={50} variant="danger" label="Danger" />
      </div>
    </div>
  ),
};

// Without label
export const NoLabel: Story = {
  args: {
    value: 72,
    unit: '%',
  },
};

// Without unit
export const NoUnit: Story = {
  args: {
    value: 1234,
    max: 2000,
    label: 'Jobs',
  },
};

// Minimal
export const Minimal: Story = {
  args: {
    value: 42,
    max: 100,
    size: 60,
    strokeWidth: 4,
  },
};
