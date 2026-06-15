import { useState, useRef, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';

// Mirrors backend constraints (MIN/MAX_REFERENCE_IMAGES in characters.py)
const MIN_REFERENCE_IMAGES = 3;
const MAX_REFERENCE_IMAGES = 12;

interface CharacterDetails {
  id: string;
  name: string;
  description: string | null;
  reference_count: number;
  status: string;
  quality_score: number | null;
  created_at: string;
  updated_at: string;
  references: Array<{
    id: string;
    image_url: string;
    is_primary: boolean;
    quality_score: number | null;
    created_at: string;
  }>;
}

interface CreateCharacterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (character: CharacterDetails) => void;
}

export function CreateCharacterModal({ isOpen, onClose, onCreated }: CreateCharacterModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const handleSelectFiles = async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [
          {
            name: 'Images',
            extensions: ['png', 'jpg', 'jpeg', 'webp'],
          },
        ],
      });

      if (selected) {
        const paths = Array.isArray(selected) ? selected : [selected];
        setSelectedFiles(paths.map((p) => (typeof p === 'string' ? p : p.path)));
        setError(null);
      }
    } catch (err) {
      console.error('Failed to select files:', err);
      setError(err instanceof Error ? err.message : 'Failed to select images. Please try again.');
    }
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      setError('Character name is required');
      return;
    }

    if (selectedFiles.length < MIN_REFERENCE_IMAGES) {
      setError(
        `At least ${MIN_REFERENCE_IMAGES} reference images are required (${selectedFiles.length} selected)`
      );
      return;
    }

    if (selectedFiles.length > MAX_REFERENCE_IMAGES) {
      setError(
        `No more than ${MAX_REFERENCE_IMAGES} reference images are allowed (${selectedFiles.length} selected)`
      );
      return;
    }

    setIsCreating(true);
    setError(null);

    try {
      const character = await invoke<CharacterDetails>('create_character', {
        name: name.trim(),
        description: description.trim() || null,
        imagePaths: selectedFiles,
      });

      onCreated?.(character);
      handleClose();
    } catch (err) {
      console.error('Failed to create character:', err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCreating(false);
    }
  };

  const handleClose = useCallback(() => {
    setName('');
    setDescription('');
    setSelectedFiles([]);
    setError(null);
    onClose();
  }, [onClose]);

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  // Escape-to-close, body scroll lock, and initial focus while open.
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isCreating) {
        handleClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    nameInputRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, isCreating, handleClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={handleClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-character-title"
        className="relative bg-gray-900 rounded-lg shadow-xl w-full max-w-md p-6"
      >
        <h2 id="create-character-title" className="text-xl font-semibold text-white mb-4">
          Create Character
        </h2>

        <div className="space-y-4">
          <div>
            <label htmlFor="character-name" className="block text-sm font-medium text-gray-300 mb-1">
              Name *
            </label>
            <input
              id="character-name"
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Character name"
            />
          </div>

          <div>
            <label
              htmlFor="character-description"
              className="block text-sm font-medium text-gray-300 mb-1"
            >
              Description
            </label>
            <textarea
              id="character-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              placeholder="Optional description"
              rows={3}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              Reference Images *
            </label>
            <Button variant="secondary" onClick={handleSelectFiles} className="w-full">
              Select Images
            </Button>
            {selectedFiles.length > 0 && (
              <div className="mt-2 space-y-1">
                {selectedFiles.map((file, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between px-2 py-1 bg-gray-800 rounded text-sm"
                  >
                    <span className="text-gray-300 truncate flex-1 mr-2">
                      {file.split(/[/\\]/).pop()}
                    </span>
                    <button
                      onClick={() => removeFile(index)}
                      className="text-red-400 hover:text-red-300"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-1 text-xs text-gray-500">
              Select {MIN_REFERENCE_IMAGES}-{MAX_REFERENCE_IMAGES} images showing the character's
              face from different angles
              {selectedFiles.length > 0 && ` (${selectedFiles.length} selected)`}
            </p>
          </div>

          {error && (
            <p className="text-red-400 text-sm" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <Button variant="secondary" onClick={handleClose} disabled={isCreating}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isCreating}>
            {isCreating ? (
              <>
                <Spinner className="w-4 h-4 mr-2" />
                Creating...
              </>
            ) : (
              'Create Character'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
