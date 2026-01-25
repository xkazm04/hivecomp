import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders, screen } from '@/test/test-utils';
import { Button } from './Button';

describe('Button', () => {
  describe('rendering', () => {
    it('renders children correctly', () => {
      renderWithProviders(<Button>Click me</Button>);
      expect(screen.getByText('Click me')).toBeInTheDocument();
    });

    it('renders with default data-testid', () => {
      renderWithProviders(<Button>Test</Button>);
      expect(screen.getByTestId('button')).toBeInTheDocument();
    });

    it('renders with custom data-testid', () => {
      renderWithProviders(<Button data-testid="custom-btn">Test</Button>);
      expect(screen.getByTestId('custom-btn')).toBeInTheDocument();
    });
  });

  describe('variants', () => {
    it('renders primary variant by default', () => {
      renderWithProviders(<Button>Primary</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-hive-yellow');
    });

    it('renders secondary variant', () => {
      renderWithProviders(<Button variant="secondary">Secondary</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-hive-surface');
    });

    it('renders ghost variant', () => {
      renderWithProviders(<Button variant="ghost">Ghost</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-transparent');
    });

    it('renders danger variant', () => {
      renderWithProviders(<Button variant="danger">Danger</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-red-600');
    });
  });

  describe('sizes', () => {
    it('renders medium size by default', () => {
      renderWithProviders(<Button>Medium</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('px-density-md');
    });

    it('renders small size', () => {
      renderWithProviders(<Button size="sm">Small</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('px-density-sm');
    });

    it('renders large size', () => {
      renderWithProviders(<Button size="lg">Large</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('px-density-lg');
    });
  });

  describe('states', () => {
    it('handles disabled state', () => {
      renderWithProviders(<Button disabled>Disabled</Button>);
      const button = screen.getByRole('button');
      expect(button).toBeDisabled();
    });

    it('shows loading state', () => {
      renderWithProviders(<Button isLoading>Submit</Button>);
      const button = screen.getByRole('button');
      expect(button).toBeDisabled();
      expect(screen.getByText('Loading...')).toBeInTheDocument();
    });

    it('does not show children when loading', () => {
      renderWithProviders(<Button isLoading>Submit</Button>);
      expect(screen.queryByText('Submit')).not.toBeInTheDocument();
    });
  });

  describe('interactions', () => {
    it('calls onClick handler when clicked', async () => {
      const handleClick = vi.fn();
      const { user } = renderWithProviders(<Button onClick={handleClick}>Click</Button>);

      await user.click(screen.getByRole('button'));

      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('does not call onClick when disabled', async () => {
      const handleClick = vi.fn();
      const { user } = renderWithProviders(
        <Button onClick={handleClick} disabled>
          Click
        </Button>
      );

      await user.click(screen.getByRole('button'));

      expect(handleClick).not.toHaveBeenCalled();
    });

    it('does not call onClick when loading', async () => {
      const handleClick = vi.fn();
      const { user } = renderWithProviders(
        <Button onClick={handleClick} isLoading>
          Click
        </Button>
      );

      await user.click(screen.getByRole('button'));

      expect(handleClick).not.toHaveBeenCalled();
    });

    it('calls onKeyDown handler', async () => {
      const handleKeyDown = vi.fn();
      const { user } = renderWithProviders(<Button onKeyDown={handleKeyDown}>Focus me</Button>);

      const button = screen.getByRole('button');
      button.focus();
      await user.keyboard('{Enter}');

      expect(handleKeyDown).toHaveBeenCalled();
    });
  });

  describe('accessibility', () => {
    it('has proper button role', () => {
      renderWithProviders(<Button>Accessible</Button>);
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it('forwards ref correctly', () => {
      const ref = vi.fn();
      renderWithProviders(<Button ref={ref}>Ref test</Button>);
      expect(ref).toHaveBeenCalled();
    });

    it('accepts additional className', () => {
      renderWithProviders(<Button className="custom-class">Styled</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('custom-class');
    });

    it('has minimum touch target size for accessibility', () => {
      renderWithProviders(<Button size="sm">Small</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('min-h-11');
    });
  });
});
