'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MusicalNoteIcon } from '@heroicons/react/24/solid';
import { collection, query, where, getDocs, addDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface User {
  username: string;
  phoneNumber?: string;
  password: string;
  createdAt: string;
}

export default function Login() {
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('username', '==', username));
      const querySnapshot = await getDocs(q);
      const existingUser = querySnapshot.docs[0]?.data() as User | undefined;

      if (isLogin) {
        // Login flow
        if (!existingUser || existingUser.password !== password) {
          setError('Invalid username or password');
          return;
        }

        // Store current user in localStorage for session management
        localStorage.setItem('user', JSON.stringify({
          username,
          phoneNumber: existingUser.phoneNumber,
          createdAt: existingUser.createdAt
        }));
      } else {
        // Sign up flow
        if (existingUser) {
          setError('Username already taken');
          return;
        }

        // Validate phone number format
        const phoneRegex = /^\+?[\d\s-]{10,}$/;
        if (!phoneRegex.test(phoneNumber)) {
          setError('Please enter a valid phone number');
          return;
        }

        // Add new user to Firestore
        const newUser: User = {
          username,
          phoneNumber,
          password,
          createdAt: new Date().toISOString()
        };

        const userRef = doc(db, 'users', username);
        await setDoc(userRef, {
          username: username,
          password: password,
          phoneNumber: phoneNumber,
          createdAt: new Date().toISOString(),
        });

        // Store current user in localStorage for session management
        localStorage.setItem('user', JSON.stringify({
          username,
          phoneNumber,
          createdAt: newUser.createdAt
        }));
      }
      
      router.push('/');
    } catch (error) {
      console.error('Error:', error);
      setError('Something went wrong');
    }
  };

  return (
    <div className="min-h-screen bg-zinc-900 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mb-4">
            <MusicalNoteIcon className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-light text-white tracking-tight">melo</h1>
          <p className="text-zinc-400 mt-2 text-center">
            {isLogin ? 'welcome back!' : 'join the community'}
          </p>
        </div>

        {/* Form */}
        <div className="bg-black/20 p-8 rounded-2xl backdrop-blur-xl">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="username" className="block text-sm font-light text-zinc-400 mb-2">
                username
              </label>
              <input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 transition-colors"
                placeholder="enter your username"
                required
                minLength={3}
                maxLength={20}
                pattern="[a-zA-Z0-9_]+"
                title="Username can only contain letters, numbers, and underscores"
              />
            </div>

            {!isLogin && (
              <div>
                <label htmlFor="phone" className="block text-sm font-light text-zinc-400 mb-2">
                  phone number
                </label>
                <input
                  id="phone"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 transition-colors"
                  placeholder="+1 234 567 8900"
                  required={!isLogin}
                />
              </div>
            )}

            <div>
              <label htmlFor="password" className="block text-sm font-light text-zinc-400 mb-2">
                password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 transition-colors"
                placeholder="enter your password"
                required
                minLength={6}
              />
            </div>

            {error && (
              <p className="text-red-400 text-sm">{error}</p>
            )}

            <button
              type="submit"
              className="w-full bg-white/5 hover:bg-white/10 text-white font-light py-3 rounded-lg transition-colors"
            >
              {isLogin ? 'sign in' : 'create account'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <button
              onClick={() => {
                setIsLogin(!isLogin);
                setError('');
                setPhoneNumber('');
                setPassword('');
              }}
              className="text-zinc-400 hover:text-white text-sm transition-colors"
            >
              {isLogin ? 'need an account? sign up' : 'already have an account? sign in'}
            </button>
          </div>
        </div>

        {/* Footer */}
        <p className="text-zinc-600 text-sm text-center mt-8">
          by continuing, you agree to our terms of service and privacy policy
        </p>
      </div>

      {/* Background Gradient */}
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-zinc-900 via-zinc-900 to-black"></div>
    </div>
  );
} 