import { NextRequest, NextResponse } from 'next/server';

interface LyricLine {
  timestamp: number;
  text: string;
}

interface LyricsResponse {
  lyrics: LyricLine[];
  source: string;
  trackInfo: {
    title: string;
    artist: string;
    duration: number;
  };
}

// Genius API integration (free tier available)
async function getGeniusLyrics(trackName: string, artistName: string): Promise<LyricLine[] | null> {
  try {
    const GENIUS_ACCESS_TOKEN = process.env.GENIUS_ACCESS_TOKEN;
    if (!GENIUS_ACCESS_TOKEN) {
      console.log('🎵 No Genius access token provided');
      return null;
    }

    // Search for the song on Genius
    const searchResponse = await fetch(
      `https://api.genius.com/search?q=${encodeURIComponent(`${trackName} ${artistName}`)}`,
      {
        headers: {
          'Authorization': `Bearer ${GENIUS_ACCESS_TOKEN}`,
        },
      }
    );

    if (!searchResponse.ok) {
      console.log('🔍 Genius search failed:', searchResponse.status);
      return null;
    }

    const searchData = await searchResponse.json();
    const hits = searchData.response.hits;

    if (hits.length === 0) {
      console.log('🚫 No Genius results found for:', trackName, 'by', artistName);
      return null;
    }

    // For now, Genius doesn't provide timestamped lyrics through their API
    // We would need to scrape their website or use a different approach
    // This is a placeholder for the structure
    console.log('📝 Found song on Genius:', hits[0].result.title);
    
    // Note: Genius API doesn't provide actual lyrics content due to licensing
    // You would need to implement web scraping or use their embed system
    return null;
  } catch (error) {
    console.error('❌ Genius API error:', error);
    return null;
  }
}

// Alternative free lyrics source using lyrics.ovh
async function getOvhLyrics(trackName: string, artistName: string): Promise<LyricLine[] | null> {
  try {
    console.log('🎵 Fetching lyrics from lyrics.ovh for:', trackName, 'by', artistName);
    
    const response = await fetch(
      `https://api.lyrics.ovh/v1/${encodeURIComponent(artistName)}/${encodeURIComponent(trackName)}`
    );

    if (!response.ok) {
      console.log('🔍 lyrics.ovh failed:', response.status);
      return null;
    }

    const data = await response.json();
    
    if (!data.lyrics) {
      console.log('🚫 No lyrics found on lyrics.ovh');
      return null;
    }

    // Convert plain text lyrics to timestamped format
    // Since lyrics.ovh doesn't provide timestamps, we'll create artificial ones
    const lines = data.lyrics.split('\n').filter((line: string) => line.trim());
    const avgLineTime = 4; // Assume 4 seconds per line average
    
    const timestampedLyrics: LyricLine[] = lines.map((line: string, index: number) => ({
      timestamp: index * avgLineTime,
      text: line.trim()
    }));

    console.log('✅ Successfully fetched lyrics from lyrics.ovh:', timestampedLyrics.length, 'lines');
    return timestampedLyrics;
  } catch (error) {
    console.error('❌ lyrics.ovh API error:', error);
    return null;
  }
}

// Mock lyrics generator for development/testing
function generateMockLyrics(trackName: string, artistName: string): LyricLine[] {
  console.log('🎭 Generating mock lyrics for:', trackName, 'by', artistName);
  
  const mockLines = [
    "Verse 1 begins here",
    "With the opening line",
    "Setting up the story",
    "That we're about to find",
    "",
    "Pre-chorus building up",
    "Energy is rising now",
    "Getting ready for the drop",
    "Here it comes somehow",
    "",
    "This is the chorus line",
    "Where the hook takes flight", 
    "Everybody sings along",
    "To the melody so bright",
    "",
    "Back to verse two now",
    "Continuing the tale",
    "With more depth and feeling",
    "As the story starts to sail",
    "",
    "Pre-chorus once again", 
    "Building up the tension",
    "Getting ready for the climax",
    "Of this musical invention",
    "",
    "This is the chorus line",
    "Where the hook takes flight",
    "Everybody sings along", 
    "To the melody so bright",
    "",
    "Bridge section here",
    "Something different now",
    "A musical break",
    "Before the final bow",
    "",
    "Final chorus strong",
    "With all the power",
    "Bringing it all together",
    "In this final hour"
  ];

  return mockLines.map((line, index) => ({
    timestamp: index * 3.5, // 3.5 seconds per line
    text: line
  }));
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const trackName = searchParams.get('track');
    const artistName = searchParams.get('artist');
    const trackId = searchParams.get('trackId');
    const duration = parseInt(searchParams.get('duration') || '180'); // Default 3 minutes

    console.log('🎵 Lyrics API called for:', trackName, 'by', artistName);

    if (!trackName || !artistName) {
      return NextResponse.json(
        { error: 'Track name and artist name are required' },
        { status: 400 }
      );
    }

    let lyrics: LyricLine[] | null = null;
    let source = 'none';

    // Try different lyrics sources in order of preference
    
    // 1. Try lyrics.ovh (free, no API key needed)
    lyrics = await getOvhLyrics(trackName, artistName);
    if (lyrics) {
      source = 'lyrics.ovh';
    }

    // 2. Try Genius API (if configured)
    if (!lyrics) {
      lyrics = await getGeniusLyrics(trackName, artistName);
      if (lyrics) {
        source = 'genius';
      }
    }

    // 3. Fall back to mock lyrics for development
    if (!lyrics) {
      console.log('🎭 No lyrics found from APIs, using mock lyrics');
      lyrics = generateMockLyrics(trackName, artistName);
      source = 'mock';
    }

    const response: LyricsResponse = {
      lyrics,
      source,
      trackInfo: {
        title: trackName,
        artist: artistName,
        duration
      }
    };

    console.log('✅ Returning lyrics:', lyrics.length, 'lines from', source);

    return NextResponse.json(response);
  } catch (error) {
    console.error('❌ Lyrics API error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch lyrics' },
      { status: 500 }
    );
  }
} 