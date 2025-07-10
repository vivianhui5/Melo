'use client';

import { useState } from 'react';

export default function AnalyzeCoversButton() {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [results, setResults] = useState<any>(null);

  const analyzeCovers = async () => {
    setIsAnalyzing(true);
    setResults(null);
    
    try {
      const response = await fetch('/api/analyze-covers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      
      const data = await response.json();
      setResults(data);
      console.log('Analysis results:', data);
      
    } catch (error) {
      console.error('Error analyzing covers:', error);
      setResults({ success: false, error: 'Failed to analyze covers' });
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="p-4 bg-zinc-950 rounded-lg border border-zinc-800">
      <h3 className="text-white mb-4">Cover Analysis Tool</h3>
      
      <button
        onClick={analyzeCovers}
        disabled={isAnalyzing}
        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-zinc-700 text-white rounded-lg transition-colors"
      >
        {isAnalyzing ? 'Analyzing...' : 'Analyze All Covers'}
      </button>
      
      {results && (
        <div className="mt-4 text-sm">
          {results.success ? (
            <div className="text-green-400">
              <p>✅ Analysis completed!</p>
              <p>Processed: {results.summary?.processed}</p>
              <p>Skipped: {results.summary?.skipped}</p>
              <p>Errors: {results.summary?.errors}</p>
              <p>Total: {results.summary?.total}</p>
            </div>
          ) : (
            <div className="text-red-400">
              <p>❌ Analysis failed: {results.error}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
} 