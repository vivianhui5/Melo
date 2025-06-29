import { collection, getDocs, updateDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function migrateReviewsToIncludeLikes() {
  try {
    console.log('Starting migration to add likes fields to existing reviews...');
    
    const reviewsRef = collection(db, 'reviews');
    const snapshot = await getDocs(reviewsRef);
    
    let updatedCount = 0;
    let skippedCount = 0;
    
    for (const reviewDoc of snapshot.docs) {
      const data = reviewDoc.data();
      
      // Only update if likes or likedBy fields are missing
      if (data.likes === undefined || data.likedBy === undefined) {
        await updateDoc(doc(db, 'reviews', reviewDoc.id), {
          likes: 0,
          likedBy: []
        });
        updatedCount++;
        console.log(`Updated review ${reviewDoc.id}`);
      } else {
        skippedCount++;
      }
    }
    
    console.log(`Migration complete! Updated ${updatedCount} reviews, skipped ${skippedCount} reviews that already had likes fields.`);
    return { updatedCount, skippedCount };
  } catch (error) {
    console.error('Error during migration:', error);
    throw error;
  }
} 