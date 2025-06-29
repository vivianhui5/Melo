'use client';

import { useState } from 'react';
import { migrateReviewsToIncludeLikes } from '@/utils/migrateReviews';

export default function MigratePage() {
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<{ updatedCount: number; skippedCount: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runMigration = async () => {
    setIsRunning(true);
    setError(null);
    setResult(null);

    try {
      const migrationResult = await migrateReviewsToIncludeLikes();
      setResult(migrationResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred during migration');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-300 p-8">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-2xl font-light mb-8">Database Migration</h1>
        
        <div className="bg-black/20 rounded-lg p-6 mb-6">
          <h2 className="text-lg font-light mb-4">Add Likes Fields to Existing Reviews</h2>
          <p className="text-sm text-zinc-400 mb-4">
            This will add the <code className="bg-zinc-800 px-2 py-1 rounded">likes</code> and{' '}
            <code className="bg-zinc-800 px-2 py-1 rounded">likedBy</code> fields to all existing reviews 
            in your database. Reviews that already have these fields will be skipped.
          </p>
          
          <button
            onClick={runMigration}
            disabled={isRunning}
            className="bg-white/10 hover:bg-white/20 disabled:bg-zinc-800 disabled:text-zinc-600 px-6 py-3 rounded-lg transition-colors"
          >
            {isRunning ? 'Running Migration...' : 'Run Migration'}
          </button>
        </div>

        {result && (
          <div className="bg-green-900/20 border border-green-500/20 rounded-lg p-4 mb-6">
            <h3 className="text-green-400 font-medium mb-2">Migration Complete!</h3>
            <p className="text-sm">
              Updated {result.updatedCount} reviews, skipped {result.skippedCount} reviews that already had likes fields.
            </p>
          </div>
        )}

        {error && (
          <div className="bg-red-900/20 border border-red-500/20 rounded-lg p-4 mb-6">
            <h3 className="text-red-400 font-medium mb-2">Migration Error</h3>
            <p className="text-sm">{error}</p>
          </div>
        )}

        <div className="bg-yellow-900/20 border border-yellow-500/20 rounded-lg p-4">
          <h3 className="text-yellow-400 font-medium mb-2">Important Notes</h3>
          <ul className="text-sm space-y-1">
            <li>• This migration only needs to be run once</li>
            <li>• It will not affect reviews that already have likes fields</li>
            <li>• All existing reviews will start with 0 likes</li>
            <li>• You can delete this page after running the migration</li>
          </ul>
        </div>
      </div>
    </div>
  );
} 