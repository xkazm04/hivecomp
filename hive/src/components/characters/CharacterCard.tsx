import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export interface CharacterSummary {
  id: string;
  name: string;
  reference_count: number;
  status: string;
  created_at: string;
  updated_at: string;
}

interface CharacterCardProps {
  character: CharacterSummary;
  onSelect?: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function CharacterCard({ character, onSelect, onDelete }: CharacterCardProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const requestDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteError(null);
    setConfirmOpen(true);
  };

  const handleDelete = async () => {
    setConfirmOpen(false);
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await invoke('delete_character', { characterId: character.id });
      onDelete?.(character.id);
    } catch (error) {
      console.error('Failed to delete character:', error);
      setDeleteError(error instanceof Error ? error.message : 'Failed to delete character');
    } finally {
      setIsDeleting(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ready':
        return 'text-green-400';
      case 'pending':
      case 'extracting':
        return 'text-yellow-400';
      case 'failed':
        return 'text-red-400';
      default:
        return 'text-gray-400';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'ready':
        return 'Ready';
      case 'pending':
        return 'Pending';
      case 'extracting':
        return 'Processing...';
      case 'failed':
        return 'Failed';
      default:
        return status;
    }
  };

  return (
    <Card
      className="p-4 hover:bg-gray-800/50 cursor-pointer transition-colors"
      onClick={() => onSelect?.(character.id)}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <h3 className="text-lg font-medium text-white truncate">{character.name}</h3>
          <div className="mt-1 flex items-center gap-4 text-sm text-gray-400">
            <span>{character.reference_count} references</span>
            <span className={getStatusColor(character.status)}>
              {getStatusLabel(character.status)}
            </span>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Created {new Date(character.created_at).toLocaleDateString()}
          </p>
          {deleteError && (
            <p className="mt-1 text-xs text-red-400" role="alert">
              {deleteError}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={requestDelete}
          disabled={isDeleting}
          className="text-red-400 hover:text-red-300 hover:bg-red-400/10"
        >
          {isDeleting ? <Spinner className="w-4 h-4" /> : 'Delete'}
        </Button>
      </div>

      {/* Stop clicks inside the dialog (rendered in the React tree under the Card)
          from bubbling to the Card's onSelect handler. */}
      <div onClick={(e) => e.stopPropagation()}>
        <ConfirmDialog
          isOpen={confirmOpen}
          title="Delete Character"
          message={
            <>
              Delete character <span className="text-white font-medium">{character.name}</span>?
              This action cannot be undone.
            </>
          }
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      </div>
    </Card>
  );
}
