import type { Meta, StoryObj } from '@storybook/react';
import { useEffect, useState } from 'react';
import { Sparkline } from './Sparkline';

const meta: Meta<typeof Sparkline> = {
  title: 'UI/Sparkline',
  component: Sparkline,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    backgrounds: {
      default: 'dark',
    },
  },
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'success', 'warning', 'danger'],
    },
    width: { control: { type: 'range', min: 50, max: 200 } },
    height: { control: { type: 'range', min: 16, max: 60 } },
    strokeWidth: { control: { type: 'range', min: 1, max: 4, step: 0.5 } },
    filled: { control: 'boolean' },
    showCurrentDot: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Generate sample data
const generateData = (length: number, min: number, max: number): number[] => {
  const data: number[] = [];
  let value = min + (max - min) / 2;
  for (let i = 0; i < length; i++) {
    value += (Math.random() - 0.5) * ((max - min) / 5);
    value = Math.max(min, Math.min(max, value));
    data.push(value);
  }
  return data;
};

// Static data examples
const temperatureData = generateData(60, 45, 85);
const utilizationData = generateData(60, 0, 100);
const stableData = Array(60)
  .fill(50)
  .map((v, i) => v + Math.sin(i / 5) * 5);
const spikyData = generateData(60, 20, 80).map((v, i) => (i % 10 === 0 ? 90 : v));

export const Default: Story = {
  args: {
    data: temperatureData,
    width: 100,
    height: 24,
    variant: 'default',
  },
};

export const Success: Story = {
  args: {
    data: stableData,
    width: 100,
    height: 24,
    variant: 'success',
  },
};

export const Warning: Story = {
  args: {
    data: temperatureData.map((v) => v + 10),
    width: 100,
    height: 24,
    variant: 'warning',
  },
};

export const Danger: Story = {
  args: {
    data: spikyData,
    width: 100,
    height: 24,
    variant: 'danger',
  },
};

export const LargeSize: Story = {
  args: {
    data: utilizationData,
    width: 160,
    height: 48,
    strokeWidth: 2,
    variant: 'default',
  },
};

export const WithoutFill: Story = {
  args: {
    data: temperatureData,
    width: 100,
    height: 24,
    variant: 'default',
    filled: false,
  },
};

export const WithoutDot: Story = {
  args: {
    data: temperatureData,
    width: 100,
    height: 24,
    variant: 'default',
    showCurrentDot: false,
  },
};

export const EmptyData: Story = {
  args: {
    data: [],
    width: 100,
    height: 24,
    variant: 'default',
  },
};

export const SinglePoint: Story = {
  args: {
    data: [50],
    width: 100,
    height: 24,
    variant: 'default',
  },
};

export const FewPoints: Story = {
  args: {
    data: [30, 45, 60, 55, 70],
    width: 100,
    height: 24,
    variant: 'default',
  },
};

// Live updating sparkline
function LiveSparklineDemo() {
  const [data, setData] = useState<number[]>([]);

  useEffect(() => {
    const interval = setInterval(() => {
      setData((prev) => {
        const newValue =
          prev.length > 0
            ? Math.max(0, Math.min(100, prev[prev.length - 1] + (Math.random() - 0.5) * 15))
            : 50;
        const newData = [...prev, newValue];
        return newData.slice(-60);
      });
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex flex-col gap-4 p-4 bg-comqute-dark rounded-lg">
      <div className="text-white text-sm">Live Updating (1 update/second)</div>
      <div className="flex items-center gap-4">
        <Sparkline
          data={data}
          width={160}
          height={40}
          variant="default"
          min={0}
          max={100}
          testId="live-sparkline"
        />
        <span className="text-white font-mono">
          {data.length > 0 ? `${data[data.length - 1].toFixed(0)}%` : '--'}
        </span>
      </div>
      <div className="text-comqute-muted text-xs">Data points: {data.length}/60</div>
    </div>
  );
}

export const LiveUpdating: Story = {
  render: () => <LiveSparklineDemo />,
};

// All variants side by side
function AllVariantsDemo() {
  return (
    <div className="flex flex-col gap-4 p-4 bg-comqute-dark rounded-lg">
      <div className="text-white text-sm mb-2">All Variants</div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex items-center gap-2">
          <Sparkline data={temperatureData} width={80} height={24} variant="default" />
          <span className="text-comqute-muted text-xs">Default</span>
        </div>
        <div className="flex items-center gap-2">
          <Sparkline data={stableData} width={80} height={24} variant="success" />
          <span className="text-comqute-muted text-xs">Success</span>
        </div>
        <div className="flex items-center gap-2">
          <Sparkline data={temperatureData} width={80} height={24} variant="warning" />
          <span className="text-comqute-muted text-xs">Warning</span>
        </div>
        <div className="flex items-center gap-2">
          <Sparkline data={spikyData} width={80} height={24} variant="danger" />
          <span className="text-comqute-muted text-xs">Danger</span>
        </div>
      </div>
    </div>
  );
}

export const AllVariants: Story = {
  render: () => <AllVariantsDemo />,
};

// GPU monitoring style demo
function GpuMonitoringDemo() {
  const [temp, setTemp] = useState<number[]>([]);
  const [load, setLoad] = useState<number[]>([]);
  const [vram, setVram] = useState<number[]>([]);

  useEffect(() => {
    // Initialize with some data
    setTemp(generateData(30, 55, 75));
    setLoad(generateData(30, 30, 90));
    setVram(generateData(30, 40, 60));

    const interval = setInterval(() => {
      setTemp((prev) => {
        const newValue = Math.max(
          40,
          Math.min(100, prev.length > 0 ? prev[prev.length - 1] + (Math.random() - 0.5) * 5 : 60)
        );
        return [...prev.slice(-59), newValue];
      });
      setLoad((prev) => {
        const newValue = Math.max(
          0,
          Math.min(100, prev.length > 0 ? prev[prev.length - 1] + (Math.random() - 0.5) * 20 : 50)
        );
        return [...prev.slice(-59), newValue];
      });
      setVram((prev) => {
        const newValue = Math.max(
          0,
          Math.min(100, prev.length > 0 ? prev[prev.length - 1] + (Math.random() - 0.3) * 5 : 45)
        );
        return [...prev.slice(-59), newValue];
      });
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const currentTemp = temp.length > 0 ? temp[temp.length - 1] : 0;
  const currentLoad = load.length > 0 ? load[load.length - 1] : 0;
  const currentVram = vram.length > 0 ? vram[vram.length - 1] : 0;

  const getTempVariant = (t: number) => (t > 80 ? 'danger' : t > 70 ? 'warning' : 'success');

  return (
    <div className="flex flex-col gap-4 p-6 bg-comqute-dark rounded-lg min-w-[400px]">
      <div className="text-white text-sm font-medium">MSI Afterburner Style GPU Monitor</div>

      <div className="flex gap-8">
        {/* Temperature */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="w-12 h-12 rounded-full border-4 border-status-earning flex items-center justify-center">
              <span className="text-white font-mono text-sm">{currentTemp.toFixed(0)}°</span>
            </div>
            <Sparkline
              data={temp}
              width={100}
              height={32}
              variant={getTempVariant(currentTemp)}
              min={0}
              max={100}
            />
          </div>
          <span className="text-comqute-muted text-xs text-center">Temperature</span>
        </div>

        {/* GPU Load */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="w-12 h-12 rounded-full border-4 border-comqute-cyan flex items-center justify-center">
              <span className="text-white font-mono text-sm">{currentLoad.toFixed(0)}%</span>
            </div>
            <Sparkline data={load} width={100} height={32} variant="default" min={0} max={100} />
          </div>
          <span className="text-comqute-muted text-xs text-center">GPU Load</span>
        </div>

        {/* VRAM */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="w-12 h-12 rounded-full border-4 border-comqute-cyan flex items-center justify-center">
              <span className="text-white font-mono text-sm">{currentVram.toFixed(0)}%</span>
            </div>
            <Sparkline data={vram} width={100} height={32} variant="default" min={0} max={100} />
          </div>
          <span className="text-comqute-muted text-xs text-center">VRAM Usage</span>
        </div>
      </div>

      <div className="text-comqute-muted text-[10px] text-center">
        60 second history | Updates every second
      </div>
    </div>
  );
}

export const GpuMonitoringStyle: Story = {
  render: () => <GpuMonitoringDemo />,
};
