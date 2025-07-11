import { ImageAnnotatorClient } from '@google-cloud/vision';
import type { google } from '@google-cloud/vision/build/protos/protos';

interface VisionCaption {
  description: string;
  confidence: number;
}

interface GoogleVisionResult {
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
}

class GoogleVisionService {
  private client: ImageAnnotatorClient;

  constructor() {
    // Initialize Google Vision client with environment variables or fallback credentials
    const credentials = {
      type: "service_account",
      project_id: process.env.GOOGLE_CLOUD_PROJECT_ID || "daring-spirit-462521-v5",
      private_key_id: process.env.GOOGLE_CLOUD_PRIVATE_KEY_ID || "b8be33d5852f7c3eb3e11d9548283ac44ec09abb",
      private_key: process.env.GOOGLE_CLOUD_PRIVATE_KEY || "REDACTED\n",
      client_email: process.env.GOOGLE_CLOUD_CLIENT_EMAIL || "melo-65@daring-spirit-462521-v5.iam.gserviceaccount.com",
      client_id: process.env.GOOGLE_CLOUD_CLIENT_ID || "100636596895511107879",
      auth_uri: "https://accounts.google.com/o/oauth2/auth",
      token_uri: "https://oauth2.googleapis.com/token",
      auth_provider_x509_cert_url: "https://www.googleapis.com/oauth2/v1/certs",
      client_x509_cert_url: "https://www.googleapis.com/robot/v1/metadata/x509/melo-65%40daring-spirit-462521-v5.iam.gserviceaccount.com",
      universe_domain: "googleapis.com"
    };

    this.client = new ImageAnnotatorClient({
      credentials: credentials,
      projectId: credentials.project_id
    });
  }

  async captionImage(imageUrl: string): Promise<GoogleVisionResult> {
    try {
      console.log('🔍 Analyzing image with Google Vision (Enhanced):', imageUrl);

      // Perform comprehensive analysis
      const [
        labelResponse,
        objectResponse,
        textResponse,
        landmarkResponse,
        faceResponse,
        imagePropertiesResponse
      ] = await Promise.all([
        this.client.labelDetection?.({ image: { source: { imageUri: imageUrl } } }),
        this.client.objectLocalization?.({ image: { source: { imageUri: imageUrl } } }),
        this.client.textDetection?.({ image: { source: { imageUri: imageUrl } } }),
        this.client.landmarkDetection?.({ image: { source: { imageUri: imageUrl } } }),
        this.client.faceDetection?.({ image: { source: { imageUri: imageUrl } } }),
        this.client.imageProperties?.({ image: { source: { imageUri: imageUrl } } })
      ]);

      // Extract labels with confidence
      const labels = labelResponse?.[0]?.labelAnnotations?.map(label => ({
        description: label.description || '',
        confidence: label.score || 0
      })) || [];

      // Extract objects with confidence
      const objects = objectResponse?.[0]?.localizedObjectAnnotations?.map(obj => ({
        description: obj.name || '',
        confidence: obj.score || 0
      })) || [];

      // Extract text
      const texts = textResponse?.[0]?.textAnnotations?.map(text => 
        text.description || ''
      ).filter(text => text.length > 0) || [];

      // Extract landmarks
      const landmarks = landmarkResponse?.[0]?.landmarkAnnotations?.map(landmark => 
        landmark.description || ''
      ) || [];

      // Extract face information
      const faces = this.extractFaceInfo(faceResponse?.[0]?.faceAnnotations || []);

      // Extract emotions from faces
      const emotions = this.extractEmotions(faceResponse?.[0]?.faceAnnotations || []);

      // Extract dominant colors
      const colors = this.extractColors(imagePropertiesResponse?.[0]?.imagePropertiesAnnotation?.dominantColors?.colors || []);

      // Determine atmosphere/mood
      const atmosphere = this.determineAtmosphere(labels, objects, colors, emotions);

      // Generate enhanced caption
      const caption = this.generateEnhancedCaption(labels, objects, texts, landmarks, faces, emotions, colors, atmosphere);
      
      // Calculate overall confidence
      const allConfidences = [...labels, ...objects].map(item => item.confidence);
      const avgConfidence = allConfidences.length > 0 
        ? allConfidences.reduce((sum, conf) => sum + conf, 0) / allConfidences.length
        : 0;

      const result: GoogleVisionResult = {
        caption,
        labels: labels.slice(0, 15).map(l => l.description),
        objects: objects.slice(0, 10).map(o => o.description),
        texts: texts.slice(0, 5),
        landmarks,
        faces,
        emotions,
        colors,
        atmosphere,
        confidence: avgConfidence
      };

      console.log('✅ Enhanced Google Vision analysis complete:', {
        caption: result.caption,
        labelsCount: result.labels.length,
        objectsCount: result.objects.length,
        facesCount: result.faces.length,
        emotionsCount: result.emotions.length,
        colorsCount: result.colors.length,
        atmosphereCount: result.atmosphere.length,
        confidence: Math.round(result.confidence * 100) + '%'
      });

      return result;

    } catch (error) {
      console.error('❌ Google Vision API error:', error);
      
      // Return fallback result
      return {
        caption: 'Unable to generate caption for this image',
        labels: [],
        objects: [],
        texts: [],
        landmarks: [],
        faces: [],
        emotions: [],
        colors: [],
        atmosphere: [],
        confidence: 0
      };
    }
  }

  private extractFaceInfo(faceAnnotations: google.cloud.vision.v1.IFaceAnnotation[]): string[] {
    const faceInfo: string[] = [];
    
    if (faceAnnotations.length === 0) return faceInfo;
    
    const faceCount = faceAnnotations.length;
    if (faceCount === 1) {
      faceInfo.push('portrait');
    } else if (faceCount > 1) {
      faceInfo.push('group photo');
    }
    
    // Analyze face characteristics
    for (const face of faceAnnotations.slice(0, 3)) { // Limit to first 3 faces
      if (face.headwearLikelihood === 'VERY_LIKELY' || face.headwearLikelihood === 'LIKELY') {
        faceInfo.push('wearing headwear');
      }
      if (face.blurredLikelihood === 'VERY_UNLIKELY') {
        faceInfo.push('sharp focus');
      }
    }
    
    return [...new Set(faceInfo)];
  }

  private extractEmotions(faceAnnotations: google.cloud.vision.v1.IFaceAnnotation[]): string[] {
    const emotions: string[] = [];
    
    for (const face of faceAnnotations) {
      if (face.joyLikelihood === 'VERY_LIKELY' || face.joyLikelihood === 'LIKELY') {
        emotions.push('joyful');
      }
      if (face.sorrowLikelihood === 'VERY_LIKELY' || face.sorrowLikelihood === 'LIKELY') {
        emotions.push('melancholic');
      }
      if (face.angerLikelihood === 'VERY_LIKELY' || face.angerLikelihood === 'LIKELY') {
        emotions.push('intense');
      }
      if (face.surpriseLikelihood === 'VERY_LIKELY' || face.surpriseLikelihood === 'LIKELY') {
        emotions.push('surprised');
      }
    }
    
    return [...new Set(emotions)];
  }

  private extractColors(colorInfo: google.cloud.vision.v1.IColorInfo[]): string[] {
    const colors: string[] = [];
    
    for (const color of colorInfo.slice(0, 5)) {
      const { red = 0, green = 0, blue = 0 } = color.color || {};
      const colorName = this.getColorName(red || 0, green || 0, blue || 0);
      if (colorName) colors.push(colorName);
    }
    
    return [...new Set(colors)];
  }

  private getColorName(r: number, g: number, b: number): string {
    // Determine dominant color characteristics
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const brightness = (r + g + b) / 3;
    const saturation = max - min;
    
    if (brightness < 50) return 'dark tones';
    if (brightness > 200) return 'bright tones';
    if (saturation < 30) return 'muted colors';
    
    // Determine hue
    if (r > g && r > b) return 'warm tones';
    if (g > r && g > b) return 'green tones';
    if (b > r && b > g) return 'cool tones';
    
    return 'balanced colors';
  }

  private determineAtmosphere(
    labels: VisionCaption[], 
    objects: VisionCaption[], 
    colors: string[], 
    emotions: string[]
  ): string[] {
    const atmosphere = [];
    const allDescriptors = [...labels, ...objects].map(item => item.description.toLowerCase());
    
    // Music/Performance atmosphere
    if (allDescriptors.some(d => ['microphone', 'stage', 'concert', 'performance', 'music', 'instrument'].includes(d))) {
      atmosphere.push('musical');
    }
    
    // Lighting atmosphere
    if (allDescriptors.some(d => ['spotlight', 'stage lighting', 'neon', 'lighting'].includes(d))) {
      atmosphere.push('dramatic lighting');
    }
    
    // Urban/Street atmosphere
    if (allDescriptors.some(d => ['street', 'urban', 'city', 'building', 'graffiti'].includes(d))) {
      atmosphere.push('urban');
    }
    
    // Nature atmosphere
    if (allDescriptors.some(d => ['nature', 'outdoor', 'sky', 'tree', 'water', 'landscape'].includes(d))) {
      atmosphere.push('natural');
    }
    
    // Artistic atmosphere
    if (allDescriptors.some(d => ['art', 'design', 'creative', 'abstract', 'artistic'].includes(d))) {
      atmosphere.push('artistic');
    }
    
    // Vintage/Retro atmosphere
    if (allDescriptors.some(d => ['vintage', 'retro', 'old', 'classic'].includes(d))) {
      atmosphere.push('vintage');
    }
    
    // Moody atmosphere based on colors
    if (colors.includes('dark tones')) {
      atmosphere.push('moody');
    }
    if (colors.includes('bright tones')) {
      atmosphere.push('vibrant');
    }
    if (colors.includes('warm tones')) {
      atmosphere.push('warm');
    }
    if (colors.includes('cool tones')) {
      atmosphere.push('cool');
    }
    
    // Emotional atmosphere
    if (emotions.includes('joyful')) {
      atmosphere.push('uplifting');
    }
    if (emotions.includes('melancholic')) {
      atmosphere.push('contemplative');
    }
    if (emotions.includes('intense')) {
      atmosphere.push('intense');
    }
    
    return [...new Set(atmosphere)];
  }

  private generateEnhancedCaption(
    labels: VisionCaption[], 
    objects: VisionCaption[], 
    texts: string[], 
    landmarks: string[],
    faces: string[],
    emotions: string[],
    colors: string[],
    atmosphere: string[]
  ): string {
    // Start with the most confident elements
    const topLabels = labels.slice(0, 5).map(l => l.description.toLowerCase());
    const topObjects = objects.slice(0, 5).map(o => o.description.toLowerCase());
    
    let caption = '';
    const vibeWords: string[] = [];
    
    // Add atmosphere and emotional context
    if (atmosphere.length > 0) {
      vibeWords.push(...atmosphere.slice(0, 2));
    }
    if (emotions.length > 0) {
      vibeWords.push(...emotions.slice(0, 2));
    }
    if (colors.length > 0) {
      vibeWords.push(...colors.slice(0, 2));
    }
    
    // Check for landmarks first
    if (landmarks.length > 0) {
      const vibePrefix = vibeWords.length > 0 ? `${vibeWords.join(', ')} ` : '';
      caption = `${vibePrefix}image of ${landmarks[0]}`;
      if (topLabels.length > 0) {
        caption += ` featuring ${topLabels.slice(0, 2).join(' and ')}`;
      }
      return this.capitalizeFirst(caption) + '.';
    }

    // Check for text content
    if (texts.length > 0 && texts[0].length > 3) {
      const mainText = texts[0].substring(0, 50).replace(/\n/g, ' ').trim();
      if (mainText.length > 3) {
        const vibePrefix = vibeWords.length > 0 ? `${vibeWords.join(', ')} ` : '';
        caption = `${vibePrefix}image with text "${mainText}"`;
        if (topLabels.length > 0) {
          caption += ` featuring ${topLabels.slice(0, 2).join(' and ')}`;
        }
        return this.capitalizeFirst(caption) + '.';
      }
    }

    // Check for faces/portraits
    if (faces.length > 0) {
      const vibePrefix = vibeWords.length > 0 ? `${vibeWords.join(', ')} ` : '';
      caption = `${vibePrefix}${faces.join(', ')}`;
      if (topLabels.length > 0) {
        caption += ` with ${topLabels.slice(0, 3).join(', ')}`;
      }
      return this.capitalizeFirst(caption) + '.';
    }

    // Use objects and labels to create enhanced description
    const allDescriptors = [...new Set([...topObjects, ...topLabels])];
    
    if (allDescriptors.length === 0) {
      const vibePrefix = vibeWords.length > 0 ? `${vibeWords.join(', ')} ` : '';
      return this.capitalizeFirst(`${vibePrefix}image with various visual elements`) + '.';
    }

    // Create more descriptive caption
    const vibePrefix = vibeWords.length > 0 ? `${vibeWords.join(', ')} ` : '';
    
    if (allDescriptors.length === 1) {
      caption = `${vibePrefix}image featuring ${allDescriptors[0]}`;
    } else if (allDescriptors.length === 2) {
      caption = `${vibePrefix}image showing ${allDescriptors[0]} and ${allDescriptors[1]}`;
    } else {
      // Group related descriptors for better flow
      const mainElements = allDescriptors.slice(0, 3);
      caption = `${vibePrefix}image featuring ${mainElements.join(', ')}`;
    }

    return this.capitalizeFirst(caption) + '.';
  }

  private capitalizeFirst(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  async captionMultipleImages(imageUrls: string[]): Promise<{ [imageUrl: string]: GoogleVisionResult }> {
    console.log(`🔍 Starting enhanced batch caption analysis for ${imageUrls.length} images...`);
    
    const results: { [imageUrl: string]: GoogleVisionResult } = {};
    
    // Process images in batches to avoid rate limiting
    const batchSize = 3; // Reduced batch size for enhanced analysis
    for (let i = 0; i < imageUrls.length; i += batchSize) {
      const batch = imageUrls.slice(i, i + batchSize);
      
      const batchPromises = batch.map(async (imageUrl) => {
        try {
          const result = await this.captionImage(imageUrl);
          return { imageUrl, result };
        } catch (error) {
          console.error(`❌ Error captioning image ${imageUrl}:`, error);
          return {
            imageUrl,
            result: {
              caption: 'Failed to generate caption',
              labels: [],
              objects: [],
              texts: [],
              landmarks: [],
              faces: [],
              emotions: [],
              colors: [],
              atmosphere: [],
              confidence: 0
            }
          };
        }
      });

      const batchResults = await Promise.all(batchPromises);
      
      batchResults.forEach(({ imageUrl, result }) => {
        results[imageUrl] = result;
      });

      // Add delay between batches to respect rate limits
      if (i + batchSize < imageUrls.length) {
        console.log(`⏳ Processed ${i + batchSize}/${imageUrls.length} images, pausing...`);
        await new Promise(resolve => setTimeout(resolve, 1500)); // Increased delay for enhanced analysis
      }
    }

    console.log(`✅ Completed enhanced batch caption analysis for ${imageUrls.length} images`);
    return results;
  }
}

export const googleVisionService = new GoogleVisionService(); 