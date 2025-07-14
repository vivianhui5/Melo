'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

export default function Login() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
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

  // Show loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-900 flex items-center justify-center">
        <div className="text-white">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-800 text-zinc-300 selection:bg-white/20 selection:text-white relative overflow-hidden">
      {/* Floating animated elements */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-10 w-2 h-2 bg-white/20 rounded-full animate-pulse"></div>
        <div className="absolute top-40 right-20 w-1 h-1 bg-white/30 rounded-full animate-bounce" style={{ animationDelay: '0.5s' }}></div>
        <div className="absolute bottom-32 left-20 w-1.5 h-1.5 bg-white/10 rounded-full animate-pulse" style={{ animationDelay: '1s' }}></div>
        <div className="absolute bottom-20 right-10 w-2 h-2 bg-white/15 rounded-full animate-bounce" style={{ animationDelay: '1.5s' }}></div>
        <div className="absolute top-60 left-1/4 w-1 h-1 bg-white/25 rounded-full animate-pulse" style={{ animationDelay: '2s' }}></div>
        <div className="absolute top-80 right-1/3 w-1.5 h-1.5 bg-white/20 rounded-full animate-bounce" style={{ animationDelay: '2.5s' }}></div>
      </div>

      <div className="flex min-h-screen items-center justify-center px-4 relative z-10">
        <div className="w-full max-w-sm space-y-8">
          {/* Simple header */}
          <div className="text-center">
            <div className="inline-block mb-6 transform transition-transform duration-300 hover:scale-110">
              <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center">
                <div className="text-black text-lg font-light">m</div>
              </div>
            </div>
            <h2 className="text-2xl font-light text-white mb-2">
              {isLogin ? 'welcome back :)' : 'hey there!'}
            </h2>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email */}
            <div className="relative">
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={() => setFocusedField('email')}
                onBlur={() => setFocusedField(null)}
                className={`w-full bg-black/30 border rounded-xl px-4 py-3 text-white placeholder:text-zinc-500 focus:outline-none transition-all duration-300 ${
                  focusedField === 'email' 
                    ? 'border-white/50 bg-black/40 transform scale-[1.02]' 
                    : 'border-white/10 hover:border-white/20'
                }`}
                placeholder="email"
                required
                disabled={isSubmitting}
              />
            </div>

            {/* Username (signup only) */}
            {!isLogin && (
              <div className="relative">
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  onFocus={() => setFocusedField('username')}
                  onBlur={() => setFocusedField(null)}
                  className={`w-full bg-black/30 border rounded-xl px-4 py-3 text-white placeholder:text-zinc-500 focus:outline-none transition-all duration-300 ${
                    focusedField === 'username' 
                      ? 'border-white/50 bg-black/40 transform scale-[1.02]' 
                      : 'border-white/10 hover:border-white/20'
                  }`}
                  placeholder="username"
                  required={!isLogin}
                  minLength={3}
                  maxLength={20}
                  disabled={isSubmitting}
                />
                {username && username.length > 0 && username.length < 3 && (
                  <div className="absolute -bottom-5 left-0 text-xs text-red-400 animate-fade-in">
                    too short
                  </div>
                )}
              </div>
            )}

            {/* Phone Number (signup only) */}
            {!isLogin && (
              <div className="relative">
                <input
                  id="phone"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  onFocus={() => setFocusedField('phone')}
                  onBlur={() => setFocusedField(null)}
                  className={`w-full bg-black/30 border rounded-xl px-4 py-3 text-white placeholder:text-zinc-500 focus:outline-none transition-all duration-300 ${
                    focusedField === 'phone' 
                      ? 'border-white/50 bg-black/40 transform scale-[1.02]' 
                      : 'border-white/10 hover:border-white/20'
                  }`}
                  placeholder="phone (optional)"
                  disabled={isSubmitting}
                />
              </div>
            )}

            {/* Password */}
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={() => setFocusedField('password')}
                onBlur={() => setFocusedField(null)}
                className={`w-full bg-black/30 border rounded-xl px-4 py-3 pr-12 text-white placeholder:text-zinc-500 focus:outline-none transition-all duration-300 ${
                  focusedField === 'password' 
                    ? 'border-white/50 bg-black/40 transform scale-[1.02]' 
                    : 'border-white/10 hover:border-white/20'
                }`}
                placeholder="password"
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
                <div className="w-5 h-5 flex items-center justify-center">
                  {showPassword ? (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </div>
              </button>
              {!isLogin && password && (
                <div className="absolute -bottom-6 left-0 w-full">
                  <div className="flex items-center space-x-2">
                    <div className="flex-1 bg-black/20 rounded-full h-1">
                      <div
                        className={`h-1 rounded-full transition-all duration-500 ${
                          password.length < 6 ? 'bg-red-400 w-1/3' :
                          password.length < 10 ? 'bg-yellow-400 w-2/3' :
                          'bg-green-400 w-full'
                        }`}
                      />
                    </div>
                    <span className={`text-xs transition-colors duration-300 ${
                      password.length < 6 ? 'text-red-400' :
                      password.length < 10 ? 'text-yellow-400' :
                      'text-green-400'
                    }`}>
                      {password.length < 6 ? 'weak' : password.length < 10 ? 'ok' : 'strong'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Error Message */}
            {error && (
              <div className="bg-red-900/20 border border-red-500/20 rounded-xl p-3 animate-fade-in">
                <p className="text-red-400 text-sm">{error}</p>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full bg-white/10 hover:bg-white/20 border border-white/20 disabled:opacity-50 text-white font-light py-3 rounded-xl transition-all duration-300 disabled:cursor-not-allowed transform hover:scale-[1.02] active:scale-[0.98] ${
                isSubmitting ? 'animate-pulse' : ''
              }`}
            >
              {isSubmitting ? (
                <div className="flex items-center justify-center space-x-2">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>{isLogin ? 'signing in...' : 'creating...'}</span>
                </div>
              ) : (
                isLogin ? 'sign in' : 'create account'
              )}
            </button>

            {/* Toggle Mode */}
            <div className="text-center pt-4">
              <button
                type="button"
                onClick={() => setIsLogin(!isLogin)}
                className="text-zinc-500 hover:text-white transition-colors text-sm underline-offset-4 hover:underline"
                disabled={isSubmitting}
              >
                {isLogin ? "new here?" : 'already have an account?'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Add custom animations */}
      <style jsx>{`
        @keyframes fade-in {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        
        .animate-fade-in {
          animation: fade-in 0.3s ease-out;
        }
      `}</style>
    </div>
  );
} 