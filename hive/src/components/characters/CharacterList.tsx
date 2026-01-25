import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { CharacterCard, CharacterSummary } from './CharacterCard';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';

interface ListCharactersResponse {
  characters: CharacterSummary[];
  total: number;
  has_more: boolean;
}

interface CharacterListProps {
  onSelectCharacter?: (id: string) => void;
  onCreateCharacter?: () => void;
}

export function CharacterList({ onSelectCharacter, onCreateCharacter }: CharacterListProps) {
  const [characters, setCharacters] = useState<CharacterSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);

  const loadCharacters = useCallback(
    async (reset = false) => {
      setIsLoading(true);
      setError(null);

      try {
        const currentOffset = reset ? 0 : offset;
        const response = await invoke<ListCharactersResponse>('list_characters', {
          limit: 20,
          offset: currentOffset,
        });

        if (reset) {
          setCharacters(response.characters);
          setOffset(response.characters.length);
        } else {
          setCharacters((prev) => [...prev, ...response.characters]);
          setOffset((prev) => prev + response.characters.length);
        }
        setHasMore(response.has_more);
      } catch (err) {
        console.error('Failed to load characters:', err);
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsLoading(false);
      }
    },
    [offset]
  );

  useEffect(() => {
    loadCharacters(true);
  }, []);

  const handleDelete = (id: string) => {
    setCharacters((prev) => prev.filter((c) => c.id !== id));
  };

  const handleLoadMore = () => {
    loadCharacters(false);
  };

  if (isLoading && characters.length === 0) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner className="w-8 h-8" />
      </div>
    );
  }

  if (error && characters.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-red-400 mb-4">{error}</p>
        <Button onClick={() => loadCharacters(true)}>Retry</Button>
      </div>
    );
  }

  if (characters.length === 0) {
    return (
      <EmptyState
        title="No Characters Yet"
        description="Create your first character to use consistent identity generation with IP-Adapter-FaceID."
        action={onCreateCharacter && <Button onClick={onCreateCharacter}>Create Character</Button>}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-white">Characters</h2>
        {onCreateCharacter && <Button onClick={onCreateCharacter}>Create Character</Button>}
      </div>

      <div className="grid gap-4">
        {characters.map((character) => (
          <CharacterCard
            key={character.id}
            character={character}
            onSelect={onSelectCharacter}
            onDelete={handleDelete}
          />
        ))}
      </div>

      {hasMore && (
        <div className="flex justify-center pt-4">
          <Button variant="secondary" onClick={handleLoadMore} disabled={isLoading}>
            {isLoading ? <Spinner className="w-4 h-4 mr-2" /> : null}
            Load More
          </Button>
        </div>
      )}
    </div>
  );
}
