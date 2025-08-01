import { NextRequest, NextResponse } from 'next/server';
import { collection, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { googleEmbeddingsService } from '@/lib/googleEmbeddings';

// Interface for cover document from Firebase
interface CoverDocument {
  id: string;
  trackName: string;
  artistName: string;
  username: string;
  imageUrl: string;
  likes?: number; // Add likes field
  googleVisionCaption?: {
    caption: string;
    labels: string[];
    objects: string[];
    texts: string[];
    landmarks: string[];
    faces: string[];
    emotions: string[];
    colors: string[];
    atmosphere: string[];
    confidence: number;
    captionedAt: string;
    forcedRecaptionAt?: string;
    embedding?: number[];
    embeddingText?: string;
    embeddedAt?: string;
  };
}

// POST: Generate embeddings for all covers
export async function POST(request: NextRequest) {
  try {
    // SECURITY: Require authentication for expensive Google Cloud operations
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required for embedding generation' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const forceRegenerate = searchParams.get('force') === 'true';
    
    console.log(`🔤 Starting embedding generation for all covers${forceRegenerate ? ' (FORCE MODE)' : ''}...`);
    
    // Get all covers from Firestore
    const coversRef = collection(db, 'covers');
    const snapshot = await getDocs(coversRef);
    
    console.log(`📸 Found ${snapshot.docs.length} covers to process`);
    
    let processed = 0;
    let skipped = 0;
    let errors = 0;
    const results = [];
    
    // Collect all covers data with proper typing
    const covers = snapshot.docs.map(docSnapshot => ({
      id: docSnapshot.id,
      ...docSnapshot.data()
    })) as CoverDocument[];

    // Filter covers that need embeddings
    const coversToEmbed = forceRegenerate 
      ? covers.filter(cover => cover.googleVisionCaption?.caption) // Force mode: re-embed all captioned covers
      : covers.filter(cover => cover.googleVisionCaption?.caption && !cover.googleVisionCaption?.embedding); // Normal mode: only non-embedded
    
    if (coversToEmbed.length === 0) {
      const message = forceRegenerate 
        ? 'No covers found with captions to embed'
        : 'All captioned covers already have embeddings';
      return NextResponse.json({
        message,
        summary: {
          total: covers.length,
          processed: 0,
          skipped: covers.length,
          errors: 0
        },
        results: []
      });
    }

    console.log(`🔤 ${forceRegenerate ? 'Force regenerating' : 'Need to generate'} embeddings for ${coversToEmbed.length} covers`);
    
    // Generate embeddings for all covers
    const embeddingResults = await googleEmbeddingsService.generateEmbeddingsForCovers(
      coversToEmbed.map(cover => ({
        id: cover.id,
        googleVisionCaption: cover.googleVisionCaption!
      }))
    );
    
    // Update each cover with its embedding
    for (const cover of coversToEmbed) {
      try {
        const embeddingResult = embeddingResults[cover.id];
        
        if (embeddingResult && embeddingResult.embedding.length > 0) {
          // Update the document with embedding
          await updateDoc(doc(db, 'covers', cover.id), {
            'googleVisionCaption.embedding': embeddingResult.embedding,
            'googleVisionCaption.embeddingText': embeddingResult.text,
            'googleVisionCaption.embeddedAt': new Date().toISOString(),
            ...(forceRegenerate && { 'googleVisionCaption.forceEmbeddedAt': new Date().toISOString() })
          });
          
          const result = {
            id: cover.id,
            trackName: cover.trackName,
            artistName: cover.artistName,
            imageUrl: cover.imageUrl,
            embeddingText: embeddingResult.text,
            embeddingDimensions: embeddingResult.embedding.length,
            wasForced: forceRegenerate
          };
          
          results.push(result);
          processed++;
          
          const status = forceRegenerate ? '🔄 Force embedded' : '✅ Embedded';
          console.log(`${status}: ${cover.trackName} - ${embeddingResult.embedding.length} dimensions`);
        } else {
          console.log(`❌ Failed to embed: ${cover.trackName}`);
          errors++;
        }
        
      } catch (error) {
        console.error(`❌ Error updating cover ${cover.id}:`, error);
        errors++;
      }
    }
    
    skipped = covers.length - coversToEmbed.length;
    
    console.log(`\n📊 Embedding Generation Summary${forceRegenerate ? ' (FORCE MODE)' : ''}:`);
    console.log(`✅ Successfully ${forceRegenerate ? 'regenerated' : 'generated'}: ${processed}`);
    console.log(`⏭️  Skipped: ${skipped}`);
    console.log(`❌ Errors: ${errors}`);
    console.log(`📊 Total processed: ${processed + skipped + errors}`);
    
    const message = forceRegenerate 
      ? `Force regenerated embeddings for ${processed} covers`
      : `Successfully generated embeddings for ${processed} covers`;
    
    return NextResponse.json({
      message,
      forceMode: forceRegenerate,
      summary: {
        total: covers.length,
        processed,
        skipped,
        errors
      },
      results
    });
    
  } catch (error) {
    console.error('❌ Error in embedding generation:', error);
    return NextResponse.json(
      { 
        error: 'Failed to generate embeddings', 
        details: error instanceof Error ? error.message : 'Unknown error' 
      },
      { status: 500 }
    );
  }
}

// GET: Search for similar covers
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('query');
    const limit = parseInt(searchParams.get('limit') || '10');
    
    if (!query) {
      return NextResponse.json(
        { error: 'Query parameter is required' },
        { status: 400 }
      );
    }
    
    console.log(`🔍 Searching for covers similar to: "${query}"`);
    
    // Generate embedding for the search query
    const queryEmbedding = await googleEmbeddingsService.generateEmbedding(query);
    
    if (queryEmbedding.length === 0) {
      return NextResponse.json(
        { error: 'Failed to generate embedding for query' },
        { status: 500 }
      );
    }
    
    // Get all covers with embeddings from Firestore
    const coversRef = collection(db, 'covers');
    const snapshot = await getDocs(coversRef);
    
    const covers = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as CoverDocument[];
    
    // Filter covers that have embeddings
    const coversWithEmbeddings = covers.filter(cover => 
      cover.googleVisionCaption?.embedding && 
      cover.googleVisionCaption.embedding.length > 0
    );
    
    if (coversWithEmbeddings.length === 0) {
      return NextResponse.json({
        query,
        results: [],
        message: 'No covers found with embeddings. Generate embeddings first.'
      });
    }
    
    console.log(`📊 Searching through ${coversWithEmbeddings.length} covers with embeddings`);
    
    // Search for similar covers using pure similarity
    const similarCovers = await googleEmbeddingsService.searchSimilarCovers(
      queryEmbedding,
      coversWithEmbeddings,
      limit * 3 // Get more results for weighted scoring
    );
    
    // Calculate weighted scores: 85% similarity + 15% likes
    const maxLikes = Math.max(...coversWithEmbeddings.map(cover => cover.likes || 0), 1); // Avoid division by 0
    
    const weightedResults = similarCovers.map(cover => {
      const similarityScore = cover.similarity; // Already 0-1
      const likesScore = (cover.likes || 0) / maxLikes; // Normalize to 0-1
      const weightedScore = (0.95 * similarityScore) + (0.05 * likesScore);
      
      return {
        ...cover,
        similarity: similarityScore, // Keep original similarity for display
        likesScore: likesScore,
        weightedScore: weightedScore,
        likes: cover.likes || 0
      };
    }).sort((a, b) => b.weightedScore - a.weightedScore) // Sort by weighted score
      .slice(0, limit); // Take top results after weighting
    
    console.log(`✅ Found ${weightedResults.length} weighted results (similarity + likes)`);
    
    return NextResponse.json({
      query,
      results: weightedResults.map(cover => ({
        id: cover.id,
        trackName: cover.trackName,
        artistName: cover.artistName,
        imageUrl: cover.imageUrl,
        caption: cover.caption,
        similarity: Math.round(cover.similarity * 100) / 100, // Round to 2 decimal places
        likesScore: Math.round(cover.likesScore * 100) / 100,
        weightedScore: Math.round(cover.weightedScore * 100) / 100,
        likes: cover.likes,
        matchedText: cover.matchedText
      })),
      totalSearched: coversWithEmbeddings.length,
      maxLikes: maxLikes,
      message: `Found ${weightedResults.length} weighted results (75% similarity + 25% likes)`
    });
    
  } catch (error) {
    console.error('❌ Error in similarity search:', error);
    return NextResponse.json(
      { 
        error: 'Failed to search for similar covers', 
        details: error instanceof Error ? error.message : 'Unknown error' 
      },
      { status: 500 }
    );
  }
}