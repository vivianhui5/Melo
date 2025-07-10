import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, updateDoc } from 'firebase/firestore';
import { imageAnalysisService } from '../src/lib/imageAnalysis';

// Firebase config (same as your lib/firebase.ts)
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
const db = getFirestore(app);

interface Cover {
  id: string;
  imageUrl: string;
  trackName: string;
  artistName: string;
  username: string;
  imageAnalysis?: any;
}

async function analyzeExistingCovers() {
  console.log('🔍 Starting analysis of existing covers...');
  
  try {
    // Get all covers from Firestore
    const coversRef = collection(db, 'covers');
    const snapshot = await getDocs(coversRef);
    
    console.log(`📸 Found ${snapshot.docs.length} covers to analyze`);
    
    let processed = 0;
    let skipped = 0;
    let errors = 0;
    
    for (const docSnapshot of snapshot.docs) {
      const coverData = { id: docSnapshot.id, ...docSnapshot.data() } as Cover;
      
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
        
        console.log(`✅ Analyzed: ${coverData.trackName}`);
        console.log(`   Colors: ${imageAnalysis.colors.join(', ')}`);
        console.log(`   Scenes: ${imageAnalysis.scenes.join(', ')}`);
        console.log(`   Features: ${imageAnalysis.features.join(', ')}`);
        console.log(`   Brightness: ${Math.round(imageAnalysis.brightness)}, Contrast: ${Math.round(imageAnalysis.contrast)}`);
        
        processed++;
        
        // Add a small delay to avoid overwhelming the system
        await new Promise(resolve => setTimeout(resolve, 1000));
        
      } catch (error) {
        console.error(`❌ Error analyzing ${coverData.trackName}:`, error);
        errors++;
      }
    }
    
    console.log('\n📊 Analysis Summary:');
    console.log(`✅ Successfully processed: ${processed}`);
    console.log(`⏭️  Skipped (already analyzed): ${skipped}`);
    console.log(`❌ Errors: ${errors}`);
    console.log(`📸 Total covers: ${snapshot.docs.length}`);
    
  } catch (error) {
    console.error('❌ Error in main process:', error);
  }
}

// Run the script
analyzeExistingCovers().then(() => {
  console.log('🎉 Script completed!');
  process.exit(0);
}).catch((error) => {
  console.error('💥 Script failed:', error);
  process.exit(1);
}); 