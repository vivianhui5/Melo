import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface User {
  uid: string;
  username: string;
  email: string;
  phoneNumber?: string;
  createdAt: string;
  spotifyId?: string;
  spotifyDisplayName?: string;
  spotifyImage?: string;
  spotifyAccessToken?: string;
  spotifyRefreshToken?: string;
  spotifyConnectedAt?: string;
  isSpotifyConnected?: boolean;
}

// Helper function to get UID from username
export const getUidFromUsername = async (username: string): Promise<string | null> => {
  try {
    const usernameDoc = await getDoc(doc(db, 'usernames', username));
    if (usernameDoc.exists()) {
      return usernameDoc.data().uid;
    }
    return null;
  } catch (error) {
    console.error('Error getting UID from username:', error);
    return null;
  }
};

// Helper function to get user data by username
export const getUserByUsername = async (username: string): Promise<User | null> => {
  try {
    const uid = await getUidFromUsername(username);
    if (!uid) return null;

    const userDoc = await getDoc(doc(db, 'users', uid));
    if (userDoc.exists()) {
      return userDoc.data() as User;
    }
    return null;
  } catch (error) {
    console.error('Error getting user by username:', error);
    return null;
  }
};

// Helper function to get user data by UID
export const getUserByUid = async (uid: string): Promise<User | null> => {
  try {
    const userDoc = await getDoc(doc(db, 'users', uid));
    if (userDoc.exists()) {
      return userDoc.data() as User;
    }
    return null;
  } catch (error) {
    console.error('Error getting user by UID:', error);
    return null;
  }
};

// Deprecated - Firebase Auth handles user data now
export const updateUserData = (userData: User) => {
  console.warn('updateUserData is deprecated - use Firebase Auth context instead');
};

// Deprecated - Firebase Auth handles user data now
export const getUserData = (): User | null => {
  console.warn('getUserData is deprecated - use Firebase Auth context instead');
  return null;
}; 