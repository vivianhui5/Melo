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

// Enable offline persistence
if (typeof window !== 'undefined') {
  enableIndexedDbPersistence(db).catch((err: { code: string }) => {
    if (err.code === 'failed-precondition') {
      // Multiple tabs open, persistence can only be enabled in one tab at a time.
      console.log('Persistence failed');
    } else if (err.code === 'unimplemented') {
      // The current browser doesn't support persistence
      console.log('Persistence not supported');
    }
  });
}

export { app, db, storage }; 