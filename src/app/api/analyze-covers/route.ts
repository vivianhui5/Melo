import { NextRequest, NextResponse } from 'next/server';
import { collection, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { imageAnalysisService } from '@/lib/imageAnalysis';

export async function POST(request: NextRequest) {
  try {
    console.log('🔍 Starting analysis of existing covers...');
    
    // Get all covers from Firestore
    const coversRef = collection(db, 'covers');
    const snapshot = await getDocs(coversRef);
    
    console.log(`📸 Found ${snapshot.docs.length} covers to analyze`);
    
    let processed = 0;
    let skipped = 0;
    let errors = 0;
    const results = [];
    
    for (const docSnapshot of snapshot.docs) {
      const coverData = { id: docSnapshot.id, ...docSnapshot.data() };
      
      // Skip if already has analysis
      if (coverData.imageAnalysis) {
        console.log(`⏭️  Skipping ${coverData.trackName} - already analyzed`);
        skipped++;
        continue;
      }
      
      try {
        console.log(`🔍 Analyzing: ${coverData.trackName} by ${coverData.artistName}`);
        
        // Analyze the image
        const imageAnalysis = await imageAnalysisService.analyzeImage(coverData.imageUrl);
        
        // Update the document with analysis
        await updateDoc(doc(db, 'covers', coverData.id), {
          imageAnalysis: {
            ...imageAnalysis,
            analyzedAt: new Date().toISOString()
          }
        });
        
        const result = {
          id: coverData.id,
          trackName: coverData.trackName,
          artistName: coverData.artistName,
          analysis: imageAnalysis
        };
        
        results.push(result);
        processed++;
        
        console.log(`✅ Analyzed: ${coverData.trackName}`);
        
      } catch (error) {
        console.error(`❌ Error analyzing ${coverData.trackName}:`, error);
        errors++;
      }
    }
    
    const summary = {
      processed,
      skipped,
      errors,
      total: snapshot.docs.length,
      results
    };
    
    console.log('📊 Analysis Summary:', summary);
    
    return NextResponse.json({
      success: true,
      message: 'Cover analysis completed',
      summary
    });
    
  } catch (error) {
    console.error('❌ Error in cover analysis:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to analyze covers',
        details: error instanceof Error ? error.message : 'Unknown error'
      }, 
      { status: 500 }
    );
  }
} 