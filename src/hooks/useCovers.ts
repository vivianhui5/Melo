import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Cover } from '@/types';

interface UseCoversOptions {
  username: string;
  uid?: string;
  enabled?: boolean;
}

// Fetch covers for a specific user
const fetchCovers = async (username: string, uid?: string): Promise<Cover[]> => {
  const queryParam = uid ? `uid=${uid}` : `username=${username}`;
  const response = await fetch(`/api/covers?${queryParam}`);
  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.details || 'Failed to fetch covers');
  }
  return response.json();
};

// Create a new cover
const createCover = async ({ formData, uid }: { formData: FormData; uid: string }) => {
  if (!uid) throw new Error('User not authenticated');
  
  const response = await fetch('/api/covers', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${uid}`
    },
    body: formData
  });
  if (!response.ok) {
    throw new Error('Failed to create cover');
  }
  return response.json();
};

// Delete a cover
const deleteCover = async ({ coverId, username, uid }: { coverId: string; username?: string; uid?: string }): Promise<void> => {
  const queryParam = uid ? `uid=${uid}` : `username=${username}`;
  const response = await fetch(`/api/covers?id=${coverId}&${queryParam}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${uid}`
    }
  });
  if (!response.ok) {
    throw new Error('Failed to delete cover');
  }
};

// Update a cover
const updateCover = async (
  { coverId, description, uid, username }: 
  { coverId: string; description: string; uid?: string; username?: string }
): Promise<Cover> => {
  const response = await fetch(`/api/covers?id=${coverId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${uid}`
    },
    body: JSON.stringify({
      uid,
      username,
      description
    })
  });
  if (!response.ok) {
    throw new Error('Failed to update cover');
  }
  return response.json();
};

export function useCovers({ username, uid, enabled = true }: UseCoversOptions) {
  const queryClient = useQueryClient();
  
  // Query for fetching covers
  const {
    data: covers = [],
    isLoading,
    error,
    refetch
  } = useQuery({
    queryKey: ['covers', uid || username],
    queryFn: () => fetchCovers(username, uid),
    enabled: enabled && !!(uid || username),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  // Mutation for creating covers
  const createCoverMutation = useMutation({
    mutationFn: (formData: FormData) => createCover({ formData, uid: uid || '' }),
    onSuccess: (newCover) => {
      // Update the user's covers cache
      queryClient.setQueryData(['covers', uid || username], (oldCovers: Cover[] = []) => [
        newCover,
        ...oldCovers
      ]);
      
      // Also update the all covers cache
      queryClient.setQueryData(['covers', 'all'], (oldCovers: Cover[] = []) => [
        newCover,
        ...oldCovers
      ]);
    },
  });

  // Mutation for deleting covers
  const deleteCoverMutation = useMutation({
    mutationFn: deleteCover,
    onSuccess: (_, { coverId }) => {
      // Remove from user's covers cache
      queryClient.setQueryData(['covers', uid || username], (oldCovers: Cover[] = []) =>
        oldCovers.filter(cover => cover.id !== coverId)
      );
      
      // Also remove from all covers cache
      queryClient.setQueryData(['covers', 'all'], (oldCovers: Cover[] = []) =>
        oldCovers.filter(cover => cover.id !== coverId)
      );
    },
  });

  // Mutation for updating covers
  const updateCoverMutation = useMutation({
    mutationFn: updateCover,
    onSuccess: (updatedCover) => {
      // Update in user's covers cache
      queryClient.setQueryData(['covers', uid || username], (oldCovers: Cover[] = []) =>
        oldCovers.map(cover => 
          cover.id === updatedCover.id ? updatedCover : cover
        )
      );
      
      // Also update in all covers cache
      queryClient.setQueryData(['covers', 'all'], (oldCovers: Cover[] = []) =>
        oldCovers.map(cover => 
          cover.id === updatedCover.id ? updatedCover : cover
        )
      );
    },
  });

  // Helper function to invalidate covers cache (useful for manual refresh)
  const invalidateCovers = () => {
    queryClient.invalidateQueries({ queryKey: ['covers', uid || username] });
  };

  // Helper function to update cache when covers change from outside
  const updateCoversCache = (newCovers: Cover[]) => {
    queryClient.setQueryData(['covers', uid || username], newCovers);
  };

  return {
    covers,
    isLoading,
    error,
    refetch,
    createCover: createCoverMutation.mutateAsync,
    deleteCover: deleteCoverMutation.mutateAsync,
    updateCover: updateCoverMutation.mutateAsync,
    isCreating: createCoverMutation.isPending,
    isDeleting: deleteCoverMutation.isPending,
    isUpdating: updateCoverMutation.isPending,
    invalidateCovers,
    updateCoversCache,
  };
} 