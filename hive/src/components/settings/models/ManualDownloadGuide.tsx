import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { ModelWithCompatibility } from '@/lib/gpu-compatibility';
import { ManualDownloadModal } from './ManualDownloadModal';

interface ManualDownloadGuideProps {
  model: ModelWithCompatibility;
  modelsDirectory: string;
  onCheckInstalled: () => void;
  isChecking?: boolean;
}

/**
 * Compact button that opens a modal with manual download instructions.
 * Used for gated models that require license acceptance on Hugging Face.
 */
export function ManualDownloadGuide({
  model,
  modelsDirectory,
  onCheckInstalled,
  isChecking = false,
}: ManualDownloadGuideProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setIsModalOpen(true)}
        className="text-xs px-3 py-1 gap-1.5"
        data-testid={`model-manual-download-${model.id}-btn`}
      >
        <svg
          className="w-3.5 h-3.5 text-comqute-fuchsia"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        Get Model
      </Button>

      <ManualDownloadModal
        model={model}
        modelsDirectory={modelsDirectory}
        isOpen={isModalOpen}
        isChecking={isChecking}
        onClose={() => setIsModalOpen(false)}
        onCheckInstalled={onCheckInstalled}
      />
    </>
  );
}
