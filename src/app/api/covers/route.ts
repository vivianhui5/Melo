import { NextRequest, NextResponse } from 'next/server';
import { collection, addDoc, getDocs, query, where, orderBy, doc, deleteDoc, updateDoc, getDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { db, storage } from '@/lib/firebase';
// Remove synchronous imports to speed up compile time
// import { googleVisionService } from '@/lib/googleVision';
// import { googleEmbeddingsService } from '@/lib/googleEmbeddings';

// Function to handle background processing asynchronously
async function processImageAnalysisBackground(coverId: string, downloadURL: string) {
  try {
    // Dynamically import services only when needed (reduces initial compile time)
    const { googleVisionService } = await import('@/lib/googleVision');
    const { googleEmbeddingsService } = await import('@/lib/googleEmbeddings');
    
    console.log('🔍 Starting background Google Vision analysis for cover:', coverId);
    const visionResult = await googleVisionService.captionImage(downloadURL);
    
    if (visionResult && visionResult.caption !== 'Unable to generate caption for this image') {
      console.log('🔤 Generating embedding from Google Vision analysis...');
      const embeddingResult = await googleEmbeddingsService.generateEmbeddingForCover(
        visionResult.caption,
        visionResult.labels,
        visionResult.objects,
        visionResult.faces,
        visionResult.emotions,
        visionResult.colors,
        visionResult.atmosphere
      );
      
      // Update the cover document with both Google Vision caption AND embedding
      await updateDoc(doc(db, 'covers', coverId), {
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
          embedding: embeddingResult.embedding,
          embeddingText: embeddingResult.text,
          embeddedAt: new Date().toISOString()
        }
      });
      
      console.log('✅ Background analysis completed for cover:', coverId);
    }
  } catch (error) {
    console.error('❌ Background analysis failed for cover:', coverId, error);
    // Optionally update cover with error status
    await updateDoc(doc(db, 'covers', coverId), {
      googleVisionCaption: {
        error: 'Analysis failed',
        errorAt: new Date().toISOString()
      }
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    // SECURITY: Require authentication to prevent identity spoofing
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const authenticatedUid = authHeader.split('Bearer ')[1];

    const formData = await request.formData();
    
    const file = formData.get('file') as File;
    const uid = formData.get('uid') as string;
    const username = formData.get('username') as string;
    const trackId = formData.get('trackId') as string;
    const trackName = formData.get('trackName') as string;
    const artistName = formData.get('artistName') as string;
    const albumName = formData.get('albumName') as string;
    const albumImage = formData.get('albumImage') as string;
    const releaseDate = formData.get('releaseDate') as string;
    const description = formData.get('description') as string;
    const createdAt = formData.get('createdAt') as string;
    
    // Audio clip data
    const audioClipStart = formData.get('audioClipStart') as string;
    const audioClipEnd = formData.get('audioClipEnd') as string;
    const audioClipDuration = formData.get('audioClipDuration') as string;
    const trackUri = formData.get('trackUri') as string;

    if (!file || !uid || !username || !trackId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // SECURITY: Verify the user can only create covers for themselves
    if (uid !== authenticatedUid) {
      return NextResponse.json(
        { error: 'Unauthorized: Can only create covers for yourself' },
        { status: 403 }
      );
    }

    // Generate unique filename
    const timestamp = Date.now();
    const fileExtension = file.name.split('.').pop();
    const fileName = `covers/${username}/${trackId}_${timestamp}.${fileExtension}`;

    // Upload file to Firebase Storage
    const storageRef = ref(storage, fileName);
    const uploadResult = await uploadBytes(storageRef, file);
    const downloadURL = await getDownloadURL(uploadResult.ref);

    // Save cover data to Firestore (without analysis data initially)
    const coverData = {
      userId: uid,
      username,
      trackId,
      trackName,
      artistName,
      albumName,
      albumImage,
      releaseDate,
      description: description || '',
      imageUrl: downloadURL,
      fileName,
      createdAt,
      likes: 0,
      likedBy: [],
      // Audio clip data with track URI
      audioClip: trackUri ? {
        startTime: parseFloat(audioClipStart) || 0,
        endTime: parseFloat(audioClipEnd) || 15,
        duration: parseFloat(audioClipDuration) || 15,
        trackUri: trackUri
      } : null,
      // Add processing status
      processingStatus: 'pending'
    };

    const docRef = await addDoc(collection(db, 'covers'), coverData);

    // OPTIMIZATION: Start background processing without waiting
    // This makes the API return immediately while analysis happens in background
    setImmediate(() => {
      processImageAnalysisBackground(docRef.id, downloadURL);
    });

    return NextResponse.json({ 
      id: docRef.id,
      message: 'Cover uploaded successfully. Analysis processing in background.',
      imageUrl: downloadURL
    });
  } catch (error) {
    console.error('Error uploading cover:', error);
    return NextResponse.json({ error: 'Failed to upload cover' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const uid = searchParams.get('uid');
    const trackId = searchParams.get('trackId');

    let coversQuery;
    
    if (uid) {
      // Query by UID (preferred method)
      coversQuery = query(
        collection(db, 'covers'),
        where('userId', '==', uid)
      );
    } else if (username) {
      // Query by username (legacy support)
      coversQuery = query(
        collection(db, 'covers'),
        where('username', '==', username)
      );
    } else if (trackId) {
      // Remove orderBy to avoid needing composite index - we'll sort on client
      coversQuery = query(
        collection(db, 'covers'),
        where('trackId', '==', trackId)
      );
    } else {
      // Keep orderBy for general queries since it doesn't need composite index
      coversQuery = query(
        collection(db, 'covers'),
        orderBy('createdAt', 'desc')
      );
    }

    const snapshot = await getDocs(coversQuery);
    const covers = snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        // Properly handle Firestore timestamp conversion
        createdAt: data.createdAt?.toDate?.().toISOString() || data.createdAt || new Date().toISOString()
      };
    }) as Array<{ id: string; createdAt: string; [key: string]: unknown }>;

    // Sort on client side for uid/username/trackId queries
    if (uid || username || trackId) {
      covers.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return NextResponse.json(covers);
  } catch (error) {
    console.error('Error fetching covers:', error);
    return NextResponse.json({ error: 'Failed to fetch covers' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    // SECURITY: Require authentication
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const authenticatedUid = authHeader.split('Bearer ')[1];

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const uid = searchParams.get('uid');
    const username = searchParams.get('username');

    if (!id || (!uid && !username)) {
      return NextResponse.json({ error: 'Missing cover ID or user identifier' }, { status: 400 });
    }

    // Get cover data first to check ownership and get fileName for storage deletion
    const coverDoc = await getDoc(doc(db, 'covers', id));
    if (!coverDoc.exists()) {
      return NextResponse.json({ error: 'Cover not found' }, { status: 404 });
    }

    const coverData = coverDoc.data();
    
    // SECURITY: Verify authenticated user owns this cover
    if (coverData.userId !== authenticatedUid) {
      return NextResponse.json({ error: 'Unauthorized: Can only delete your own covers' }, { status: 403 });
    }

    // Delete from Storage if fileName exists
    if (coverData.fileName) {
      try {
        const storageRef = ref(storage, coverData.fileName);
        await deleteObject(storageRef);
      } catch (storageError) {
        console.error('Error deleting from storage:', storageError);
        // Continue with Firestore deletion even if storage deletion fails
      }
    }

    // Delete from Firestore
    await deleteDoc(doc(db, 'covers', id));

    return NextResponse.json({ message: 'Cover deleted successfully' });
  } catch (error) {
    console.error('Error deleting cover:', error);
    return NextResponse.json({ error: 'Failed to delete cover' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    // SECURITY: Require authentication
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const authenticatedUid = authHeader.split('Bearer ')[1];

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const body = await request.json();
    const { uid, username, description } = body;

    if (!id || (!uid && !username)) {
      return NextResponse.json({ error: 'Missing cover ID or user identifier' }, { status: 400 });
    }

    // Get cover data first to check ownership
    const coverDoc = await getDoc(doc(db, 'covers', id));
    if (!coverDoc.exists()) {
      return NextResponse.json({ error: 'Cover not found' }, { status: 404 });
    }

    const coverData = coverDoc.data();
    
    // SECURITY: Verify authenticated user owns this cover
    if (coverData.userId !== authenticatedUid) {
      return NextResponse.json({ error: 'Unauthorized: Can only modify your own covers' }, { status: 403 });
    }

    // Update the cover
    await updateDoc(doc(db, 'covers', id), {
      description: description || ''
    });

    return NextResponse.json({ message: 'Cover updated successfully' });
  } catch (error) {
    console.error('Error updating cover:', error);
    return NextResponse.json({ error: 'Failed to update cover' }, { status: 500 });
  }
} 