'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { MusicalNoteIcon, EyeIcon, EyeSlashIcon } from '@heroicons/react/24/solid';
import { useAuth } from '@/hooks/useAuth';

export default function Login() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();
  
  const { user, loading, error, signIn, signUp } = useAuth();

  // Redirect if already logged in
  useEffect(() => {
    if (user && !loading) {
      router.push('/');
    }
  }, [user, loading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (isLogin) {
        const result = await signIn(email, password);
        if (result.success) {
          router.push('/');
        }
      } else {
        // Validate inputs for signup
        if (!username.trim()) {
          throw new Error('Username is required');
        }
        if (username.length < 3) {
          throw new Error('Username must be at least 3 characters');
        }
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters');
        }
        
        const result = await signUp(email, password, username, phoneNumber);
        if (result.success) {
          router.push('/');
        }
      }
    } catch (err: unknown) {
      console.error('Auth error:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPasswordStrength = (password: string) => {
    if (password.length < 6) return { strength: 'weak', color: 'text-red-400' };
    if (password.length < 10) return { strength: 'medium', color: 'text-yellow-400' };
    return { strength: 'strong', color: 'text-green-400' };
  };

  // Show loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-900 flex items-center justify-center">
        <div className="text-white">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-300 selection:bg-white/20 selection:text-white">
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md space-y-8">
          {/* Header */}
          <div className="text-center">
            <div className="flex justify-center mb-6">
              <div className="w-16 h-16 bg-gradient-to-br from-purple-500 to-pink-500 rounded-2xl flex items-center justify-center">
                <MusicalNoteIcon className="w-8 h-8 text-white" />
              </div>
            </div>
            <h2 className="text-3xl font-light text-white mb-2">
              {isLogin ? 'welcome back' : 'join melo'}
            </h2>
            <p className="text-zinc-500">
              {isLogin ? 'sign in to your account' : 'create your account to get started'}
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Email */}
            <div>
              <label htmlFor="email" className="block text-sm font-light text-zinc-400 mb-2">
                email address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 transition-colors"
                placeholder="your@email.com"
                required
                disabled={isSubmitting}
              />
            </div>

            {/* Username (signup only) */}
            {!isLogin && (
              <div>
                <label htmlFor="username" className="block text-sm font-light text-zinc-400 mb-2">
                  username
                </label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 transition-colors"
                  placeholder="choose a username"
                  required={!isLogin}
                  minLength={3}
                  maxLength={20}
                  disabled={isSubmitting}
                />
                {username && username.length < 3 && (
                  <p className="text-red-400 text-xs mt-1">Username must be at least 3 characters</p>
                )}
              </div>
            )}

            {/* Phone Number (signup only) */}
            {!isLogin && (
              <div>
                <label htmlFor="phone" className="block text-sm font-light text-zinc-400 mb-2">
                  phone number <span className="text-zinc-600">(optional)</span>
                </label>
                <input
                  id="phone"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 transition-colors"
                  placeholder="+1 234 567 8900"
                  disabled={isSubmitting}
                />
              </div>
            )}

            {/* Password */}
            <div>
              <label htmlFor="password" className="block text-sm font-light text-zinc-400 mb-2">
                password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 pr-12 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 transition-colors"
                  placeholder="enter your password"
                  required
                  minLength={6}
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors"
                  disabled={isSubmitting}
                >
                  {showPassword ? (
                    <EyeSlashIcon className="w-5 h-5" />
                  ) : (
                    <EyeIcon className="w-5 h-5" />
                  )}
                </button>
              </div>
              {!isLogin && password && (
                <div className="mt-2">
                  <div className="flex items-center space-x-2">
                    <div className="flex-1 bg-black/20 rounded-full h-1">
                      <div
                        className={`h-1 rounded-full transition-all duration-300 ${
                          password.length < 6 ? 'bg-red-400 w-1/3' :
                          password.length < 10 ? 'bg-yellow-400 w-2/3' :
                          'bg-green-400 w-full'
                        }`}
                      />
                    </div>
                    <span className={`text-xs ${getPasswordStrength(password).color}`}>
                      {getPasswordStrength(password).strength}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Error Message */}
            {error && (
              <div className="bg-red-900/20 border border-red-500/20 rounded-lg p-3">
                <p className="text-red-400 text-sm">{error}</p>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-white/5 hover:bg-white/10 disabled:bg-white/5 disabled:opacity-50 text-white font-light py-3 rounded-lg transition-colors disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <div className="flex items-center justify-center space-x-2">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>{isLogin ? 'signing in...' : 'creating account...'}</span>
                </div>
              ) : (
                isLogin ? 'sign in' : 'create account'
              )}
            </button>

            {/* Toggle Mode */}
            <div className="text-center">
              <button
                type="button"
                onClick={() => setIsLogin(!isLogin)}
                className="text-zinc-500 hover:text-white transition-colors text-sm"
                disabled={isSubmitting}
              >
                {isLogin ? "don't have an account? sign up" : 'already have an account? sign in'}
              </button>
            </div>
          </form>

          {/* Security Notice */}
          <div className="text-center">
            <p className="text-xs text-zinc-600">
              🔒 Your data is protected with Firebase Authentication
            </p>
          </div>
        </div>
      </div>
    </div>
  );
} 