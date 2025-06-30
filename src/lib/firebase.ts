import { initializeApp } from 'firebase/app';
import { getFirestore, enableIndexedDbPersistence } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: "AIzaSyAykLdsg4nu8ddEfhdN_-H4gaB3fecDxTk",
  authDomain: "melo-7a24f.firebaseapp.com",
  projectId: "melo-7a24f",
  storageBucket: "melo-7a24f.firebasestorage.app",
  messagingSenderId: "720816974504",
  appId: "1:720816974504:web:35934036fec5d8fee9709d",
  measurementId: "G-45KTJTJWMC"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firestore
const db = getFirestore(app);

// Initialize Storage
const storage = getStorage(app);

// CRITICAL FIX: Limit Firebase cache to prevent memory explosion
if (typeof window !== 'undefined') {
  enableIndexedDbPersistence(db, {
    cacheSizeBytes: 40 * 1024 * 1024, // Limit to 40MB
  }).catch((err: { code: string }) => {
    if (err.code === 'failed-precondition') {
      console.log('Persistence failed - multiple tabs');
    } else if (err.code === 'unimplemented') {
      console.log('Persistence not supported');
    }
  });
}

export { app, db, storage }; 