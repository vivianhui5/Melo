import { NextRequest, NextResponse } from 'next/server';
import { collection, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { googleVisionService } from '@/lib/googleVision';

// Interface for cover document from Firebase
interface CoverDocument {
  id: string;
  trackName: string;
  artistName: string;
  username: string;
  imageUrl: string;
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
    forceEmbeddedAt?: string;
  };
}

export async function POST(request: NextRequest) {
  try {
    // SECURITY: Require authentication for expensive Google Cloud operations
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required for caption analysis' },
        { status: 401 }
      );
    }

    // Check for force recaptioning parameter
    const { searchParams } = new URL(request.url);
    const forceRecaption = searchParams.get('force') === 'true';
    
    console.log(`🎯 Starting Google Vision caption analysis for all covers${forceRecaption ? ' (FORCE MODE)' : ''}...`);
    
    // Get all covers from Firestore
    const coversRef = collection(db, 'covers');
    const snapshot = await getDocs(coversRef);
    
    console.log(`📸 Found ${snapshot.docs.length} covers to analyze`);
    
    let processed = 0;
    let skipped = 0;
    let errors = 0;
    const results = [];
    
    // Collect all covers data with proper typing
    const covers = snapshot.docs.map(docSnapshot => ({
      id: docSnapshot.id,
      ...docSnapshot.data()
    })) as CoverDocument[];

    // Filter covers that need captioning
    const coversToCaption = forceRecaption 
      ? covers.filter(cover => cover.imageUrl) // Force mode: caption all covers with imageUrl
      : covers.filter(cover => !cover.googleVisionCaption && cover.imageUrl); // Normal mode: only uncaptioned
    
    if (coversToCaption.length === 0) {
      const message = forceRecaption 
        ? 'No covers found with valid image URLs'
        : 'All covers already have captions';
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

    console.log(`🔍 ${forceRecaption ? 'Force recaptioning' : 'Need to caption'} ${coversToCaption.length} covers`);
    
    // Extract image URLs
    const imageUrls = coversToCaption.map(cover => cover.imageUrl);
    
    // Get captions for all images
    const captionResults = await googleVisionService.captionMultipleImages(imageUrls);
    
    // Update each cover with its caption
    for (const cover of coversToCaption) {
      try {
        const visionResult = captionResults[cover.imageUrl];
        
        if (visionResult && visionResult.caption !== 'Failed to generate caption') {
          // Update the document with Google Vision caption
          await updateDoc(doc(db, 'covers', cover.id), {
            googleVisionCaption: {
              caption: visionResult.caption,
              labels: visionResult.labels,
              objects: visionResult.objects,
              texts: visionResult.texts,
              landmarks: visionResult.landmarks,
              faces: visionResult.faces,
              emotions: visionResult.emotions,
              colors: visionResult.colors,
              atmosphere: visionResult.atmosphere,
              confidence: visionResult.confidence,
              captionedAt: new Date().toISOString(),
              ...(forceRecaption && { forcedRecaptionAt: new Date().toISOString() })
            }
          });
          
          const result = {
            id: cover.id,
            trackName: cover.trackName,
            artistName: cover.artistName,
            imageUrl: cover.imageUrl,
            caption: visionResult.caption,
            confidence: Math.round(visionResult.confidence * 100),
            labels: visionResult.labels.slice(0, 5),
            objects: visionResult.objects.slice(0, 5),
            faces: visionResult.faces,
            emotions: visionResult.emotions,
            colors: visionResult.colors,
            atmosphere: visionResult.atmosphere,
            wasForced: forceRecaption
          };
          
          results.push(result);
          processed++;
          
          const status = forceRecaption ? '🔄 Force recaptioned' : '✅ Captioned';
          console.log(`${status}: ${cover.trackName} - "${visionResult.caption}"`);
        } else {
          console.log(`❌ Failed to caption: ${cover.trackName}`);
          errors++;
        }
        
      } catch (error) {
        console.error(`❌ Error updating cover ${cover.id}:`, error);
        errors++;
      }
    }
    
    skipped = covers.length - coversToCaption.length;
    
    console.log(`\n📊 Caption Analysis Summary${forceRecaption ? ' (FORCE MODE)' : ''}:`);
    console.log(`✅ Successfully ${forceRecaption ? 'recaptioned' : 'captioned'}: ${processed}`);
    console.log(`⏭️  Skipped: ${skipped}`);
    console.log(`❌ Errors: ${errors}`);
    console.log(`📊 Total processed: ${processed + skipped + errors}`);
    
    const message = forceRecaption 
      ? `Force recaptioned ${processed} covers using enhanced Google Vision`
      : `Successfully captioned ${processed} covers using enhanced Google Vision`;
    
    return NextResponse.json({
      message,
      forceMode: forceRecaption,
      summary: {
        total: covers.length,
        processed,
        skipped,
        errors
      },
      results
    });
    
  } catch (error) {
    console.error('❌ Error in caption analysis:', error);
    return NextResponse.json(
      { 
        error: 'Failed to caption covers', 
        details: error instanceof Error ? error.message : 'Unknown error' 
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    // SECURITY: Require authentication to view caption analysis results
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    // Get all covers with captions for viewing
    const coversRef = collection(db, 'covers');
    const snapshot = await getDocs(coversRef);
    
    const covers = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as CoverDocument[];

    const captionedCovers = covers.filter(cover => cover.googleVisionCaption);
    const uncaptionedCovers = covers.filter(cover => !cover.googleVisionCaption);

    return NextResponse.json({
      total: covers.length,
      captioned: captionedCovers.length,
      uncaptioned: uncaptionedCovers.length,
      covers: covers.map(cover => ({
        id: cover.id,
        trackName: cover.trackName,
        artistName: cover.artistName,
        username: cover.username,
        imageUrl: cover.imageUrl,
        hasCaptions: !!cover.googleVisionCaption,
        caption: cover.googleVisionCaption?.caption || null,
        confidence: cover.googleVisionCaption?.confidence || null,
        labels: cover.googleVisionCaption?.labels || [],
        objects: cover.googleVisionCaption?.objects || [],
        faces: cover.googleVisionCaption?.faces || [],
        emotions: cover.googleVisionCaption?.emotions || [],
        colors: cover.googleVisionCaption?.colors || [],
        atmosphere: cover.googleVisionCaption?.atmosphere || [],
        lastCaptionedAt: cover.googleVisionCaption?.captionedAt || null,
        wasForceRecaptioned: !!cover.googleVisionCaption?.forcedRecaptionAt
      }))
    });
    
  } catch (error) {
    console.error('Error fetching captioned covers:', error);
    return NextResponse.json(
      { error: 'Failed to fetch covers' },
      { status: 500 }
    );
  }
} 