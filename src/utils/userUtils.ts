interface User {
  username: string;
  spotifyAccessToken?: string;
  spotifyRefreshToken?: string;
  spotifyId?: string;
  [key: string]: any;
}

export const updateUserData = (userData: User) => {
  // Update localStorage
  localStorage.setItem('user', JSON.stringify(userData));
  
  // Dispatch custom event to notify the global provider
  window.dispatchEvent(new CustomEvent('userUpdated'));
  
  console.log('User data updated globally:', {
    username: userData.username,
    hasSpotifyToken: !!userData.spotifyAccessToken,
    spotifyId: userData.spotifyId
  });
};

export const getUserData = (): User | null => {
  const userStr = localStorage.getItem('user');
  return userStr ? JSON.parse(userStr) : null;
}; 