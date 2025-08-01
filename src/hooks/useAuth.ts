'use client';

import { useState, useEffect } from 'react';
import { 
  User as FirebaseUser, 
  onAuthStateChanged, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signOut,
  updateProfile
} from 'firebase/auth';
import { doc, setDoc, getDoc, updateDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

interface UserData {
  uid: string;
  email: string;
  username: string;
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

interface AuthState {
  user: UserData | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  error: string | null;
}

export function useAuth() {
  const [authState, setAuthState] = useState<AuthState>({
    user: null,
    firebaseUser: null,
    loading: true,
    error: null
  });

  // Listen to Firebase Auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          // Get user data from Firestore
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          
          if (userDoc.exists()) {
            const userData = userDoc.data() as UserData;
            setAuthState({
              user: { ...userData, uid: firebaseUser.uid },
              firebaseUser,
              loading: false,
              error: null
            });
          } else {
            // User document doesn't exist, create it
            const newUserData: UserData = {
              uid: firebaseUser.uid,
              email: firebaseUser.email || '',
              username: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || '',
              createdAt: new Date().toISOString(),
            };
            
            await setDoc(doc(db, 'users', firebaseUser.uid), newUserData);
            setAuthState({
              user: newUserData,
              firebaseUser,
              loading: false,
              error: null
            });
          }
        } catch (error) {
          console.error('Error fetching user data:', error);
          setAuthState({
            user: null,
            firebaseUser,
            loading: false,
            error: 'Failed to load user data'
          });
        }
      } else {
        setAuthState({
          user: null,
          firebaseUser: null,
          loading: false,
          error: null
        });
      }
    });

    return unsubscribe;
  }, []);

  const signUp = async (email: string, password: string, username: string, phoneNumber?: string) => {
    try {
      setAuthState(prev => ({ ...prev, loading: true, error: null }));
      
      // Check if username is already taken by querying users collection
      const usersRef = collection(db, 'users');
      const usernameQuery = query(usersRef, where('username', '==', username));
      const usernameSnapshot = await getDocs(usernameQuery);
      
      if (!usernameSnapshot.empty) {
        throw new Error('Username already taken');
      }

      // Create Firebase user
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;

      // Update Firebase user profile
      await updateProfile(firebaseUser, {
        displayName: username
      });

      // Create user document in Firestore using UID as document ID
      const userData: UserData = {
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        username,
        phoneNumber,
        createdAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'users', firebaseUser.uid), userData);

      setAuthState({
        user: userData,
        firebaseUser,
        loading: false,
        error: null
      });

      return { success: true };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to create account';
      setAuthState(prev => ({ ...prev, loading: false, error: errorMessage }));
      return { success: false, error: errorMessage };
    }
  };

  const signIn = async (email: string, password: string) => {
    try {
      setAuthState(prev => ({ ...prev, loading: true, error: null }));
      
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;

      // Get user data from Firestore
      const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
      
      if (userDoc.exists()) {
        const userData = userDoc.data() as UserData;
        setAuthState({
          user: { ...userData, uid: firebaseUser.uid },
          firebaseUser,
          loading: false,
          error: null
        });
      }

      return { success: true };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to sign in';
      setAuthState(prev => ({ ...prev, loading: false, error: errorMessage }));
      return { success: false, error: errorMessage };
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
      setAuthState({
        user: null,
        firebaseUser: null,
        loading: false,
        error: null
      });
    } catch (error: unknown) {
      console.error('Error signing out:', error);
    }
  };

  const updateUser = async (updates: Partial<UserData>) => {
    if (!authState.user) return;

    try {
      await updateDoc(doc(db, 'users', authState.user.uid), updates);
      setAuthState(prev => ({
        ...prev,
        user: prev.user ? { ...prev.user, ...updates } : null
      }));
    } catch (error) {
      console.error('Error updating user:', error);
    }
  };

  const refreshUser = async () => {
    if (!authState.firebaseUser) return;

    try {
      // Use the API route to get computed user data including isSpotifyConnected
      const response = await fetch(`/api/users/${authState.firebaseUser.uid}?includeTokens=true`, {
        headers: {
          'Authorization': `Bearer ${authState.firebaseUser.uid}`
        }
      });
      if (response.ok) {
        const userData = await response.json();
        setAuthState(prev => ({
          ...prev,
          user: { ...userData, uid: authState.firebaseUser!.uid }
        }));
        console.log('🔄 User data refreshed:', {
          username: userData.username,
          isSpotifyConnected: userData.isSpotifyConnected,
          hasSpotifyToken: !!userData.spotifyAccessToken
        });
      } else {
        console.error('Failed to refresh user data:', response.status);
      }
    } catch (error) {
      console.error('Error refreshing user data:', error);
    }
  };

  return {
    user: authState.user,
    firebaseUser: authState.firebaseUser,
    loading: authState.loading,
    error: authState.error,
    signUp,
    signIn,
    logout,
    updateUser,
    refreshUser
  };
} 