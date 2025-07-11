import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cover } from '@/types';

// Fetch all covers
const fetchAllCovers = async (): Promise<Cover[]> => {
  const response = await fetch('/api/covers');
  if (!response.ok) {
    throw new Error('Failed to fetch covers');
  }
  return response.json();
};

export function useAllCovers() {
  const queryClient = useQueryClient();
  
  // Query for fetching all covers
  const {
    data: covers = [],
    isLoading,
    error,
    refetch
  } = useQuery({
    queryKey: ['covers', 'all'],
    queryFn: fetchAllCovers,
    staleTime: 3 * 60 * 1000, // 3 minutes - shorter for public feed
    gcTime: 10 * 60 * 1000, // 10 minutes
  });

  // Helper function to invalidate all covers cache
  const invalidateAllCovers = () => {
    queryClient.invalidateQueries({ queryKey: ['covers', 'all'] });
  };

  // Helper function to add a new cover to the cache
  const addCoverToCache = (newCover: Cover) => {
    queryClient.setQueryData(['covers', 'all'], (oldCovers: Cover[] = []) => [
      newCover,
      ...oldCovers
    ]);
  };

  // Helper function to remove a cover from the cache
  const removeCoverFromCache = (coverId: string) => {
    queryClient.setQueryData(['covers', 'all'], (oldCovers: Cover[] = []) =>
      oldCovers.filter(cover => cover.id !== coverId)
    );
  };

  // Helper function to update a cover in the cache
  const updateCoverInCache = (updatedCover: Cover) => {
    queryClient.setQueryData(['covers', 'all'], (oldCovers: Cover[] = []) =>
      oldCovers.map(cover => 
        cover.id === updatedCover.id ? updatedCover : cover
      )
    );
  };

  return {
    covers,
    isLoading,
    error,
    refetch,
    invalidateAllCovers,
    addCoverToCache,
    removeCoverFromCache,
    updateCoverInCache,
  };
} 