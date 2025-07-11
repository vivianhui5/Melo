import { GoogleAuth } from 'google-auth-library';

interface EmbeddingResult {
  embedding: number[];
  text: string;
}

interface SimilaritySearchResult {
  id: string;
  trackName: string;
  artistName: string;
  imageUrl: string;
  caption: string;
  similarity: number;
  matchedText: string;
  likes?: number; // Add likes field
}

class GoogleEmbeddingsService {
  private auth: GoogleAuth;
  private projectId: string;
  private location: string;

  constructor() {
    // Use the EMBEDDINGS-SPECIFIC service account credentials (melo-text-788)
    const credentials = {
      type: "service_account",
      project_id: process.env.GOOGLE_CLOUD_PROJECT_ID || "daring-spirit-462521-v5",
      private_key_id: process.env.GOOGLE_CLOUD_PRIVATE_KEY_ID || "305122ae9676c6c76512cf98f4b4a8120dcefd9a",
      private_key: process.env.GOOGLE_CLOUD_PRIVATE_KEY || "REDACTED\n",
      client_email: process.env.GOOGLE_CLOUD_CLIENT_EMAIL || "melo-text-788@daring-spirit-462521-v5.iam.gserviceaccount.com", // EMBEDDINGS service account
      client_id: process.env.GOOGLE_CLOUD_CLIENT_ID || "103305962978562693025",
      auth_uri: "https://accounts.google.com/o/oauth2/auth",
      token_uri: "https://oauth2.googleapis.com/token",
      auth_provider_x509_cert_url: "https://www.googleapis.com/oauth2/v1/certs",
      client_x509_cert_url: "https://www.googleapis.com/robot/v1/metadata/x509/melo-text-788%40daring-spirit-462521-v5.iam.gserviceaccount.com",
      universe_domain: "googleapis.com"
    };

    this.projectId = credentials.project_id;
    this.location = 'us-central1';

    this.auth = new GoogleAuth({
      credentials: credentials,
      scopes: ['https://www.googleapis.com/auth/cloud-platform']
    });
  }

  async generateEmbedding(text: string): Promise<number[]> {
    try {
      console.log('🔤 Generating embedding for text:', text.substring(0, 100) + '...');
      console.log('🔧 Using project ID:', this.projectId);
      console.log('🔧 Using location:', this.location);

      // Get access token
      console.log('🔑 Getting authentication client...');
      const client = await this.auth.getClient();
      console.log('🔑 Client obtained, getting access token...');
      const accessToken = await client.getAccessToken();

      if (!accessToken.token) {
        console.error('❌ Failed to get access token - token is null or undefined');
        throw new Error('Failed to get access token');
      }
      console.log('✅ Access token obtained successfully (length:', accessToken.token.length, 'chars)');

      // FIXED: Use the correct current text embedding model name
      const endpoint = `https://${this.location}-aiplatform.googleapis.com/v1/projects/${this.projectId}/locations/${this.location}/publishers/google/models/text-embedding-004:predict`;
      console.log('🌐 API Endpoint:', endpoint);

      const requestBody = {
        instances: [
          {
            content: text,
            task_type: 'SEMANTIC_SIMILARITY'
          }
        ]
      };
      console.log('📝 Request body:', JSON.stringify(requestBody, null, 2));

      console.log('🚀 Making API request...');
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });

      console.log('📡 Response status:', response.status, response.statusText);
      console.log('📡 Response headers:', Object.fromEntries(response.headers.entries()));

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ API request failed with status:', response.status);
        console.error('❌ Response status text:', response.statusText);
        console.error('❌ Error response body:', errorText);
        throw new Error(`API request failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      console.log('✅ API request successful, parsing response...');
      const data = await response.json();
      console.log('📄 Full API response:', JSON.stringify(data, null, 2));
      
      if (data.predictions && data.predictions.length > 0) {
        const prediction = data.predictions[0];
        console.log('🔍 First prediction:', JSON.stringify(prediction, null, 2));
        
        const embedding = prediction.embeddings?.values || [];
        
        if (embedding.length > 0) {
          console.log('✅ Generated embedding with', embedding.length, 'dimensions');
          console.log('🔢 First 5 embedding values:', embedding.slice(0, 5));
          return embedding;
        } else {
          console.error('❌ Embedding array is empty - embeddings.values:', prediction.embeddings);
          return [];
        }
      } else {
        console.error('❌ No predictions in response');
        console.error('❌ Data structure:', JSON.stringify(data, null, 2));
        return [];
      }
    } catch (error) {
      console.error('❌ Error generating embedding:', error);
      if (error instanceof Error) {
        console.error('❌ Error name:', error.name);
        console.error('❌ Error message:', error.message);
        console.error('❌ Error stack:', error.stack);
      }
      return [];
    }
  }

  async generateEmbeddingForCover(
    caption: string,
    labels: string[],
    objects: string[],
    faces: string[],
    emotions: string[],
    colors: string[],
    atmosphere: string[]
  ): Promise<EmbeddingResult> {
    // Combine all text elements into a comprehensive description
    const allElements = [
      caption,
      ...labels.slice(0, 10), // Top 10 labels
      ...objects.slice(0, 5), // Top 5 objects
      ...faces.slice(0, 3), // Top 3 face descriptions
      ...emotions.slice(0, 3), // Top 3 emotions
      ...colors.slice(0, 3), // Top 3 colors
      ...atmosphere.slice(0, 5) // Top 5 atmosphere elements
    ].filter(Boolean);

    const combinedText = allElements.join(', ');
    const embedding = await this.generateEmbedding(combinedText);

    return {
      embedding,
      text: combinedText
    };
  }

  // Calculate cosine similarity between two embeddings
  calculateSimilarity(embedding1: number[], embedding2: number[]): number {
    if (embedding1.length !== embedding2.length || embedding1.length === 0) {
      return 0;
    }

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < embedding1.length; i++) {
      dotProduct += embedding1[i] * embedding2[i];
      norm1 += embedding1[i] * embedding1[i];
      norm2 += embedding2[i] * embedding2[i];
    }

    const magnitude = Math.sqrt(norm1) * Math.sqrt(norm2);
    return magnitude === 0 ? 0 : dotProduct / magnitude;
  }

  // Search for similar covers based on query embedding
  async searchSimilarCovers(
    queryEmbedding: number[],
    allCovers: Array<{
      id: string;
      trackName: string;
      artistName: string;
      imageUrl: string;
      likes?: number; // Add likes field
      googleVisionCaption?: {
        caption: string;
        labels: string[];
        objects: string[];
        faces: string[];
        emotions: string[];
        colors: string[];
        atmosphere: string[];
        embedding?: number[];
        embeddingText?: string;
      };
    }>,
    limit: number = 10
  ): Promise<SimilaritySearchResult[]> {
    const results: SimilaritySearchResult[] = [];

    for (const cover of allCovers) {
      if (!cover.googleVisionCaption?.embedding) {
        continue;
      }

      const similarity = this.calculateSimilarity(
        queryEmbedding,
        cover.googleVisionCaption.embedding
      );

      if (similarity > 0.1) { // Minimum similarity threshold
        results.push({
          id: cover.id,
          trackName: cover.trackName,
          artistName: cover.artistName,
          imageUrl: cover.imageUrl,
          caption: cover.googleVisionCaption.caption,
          similarity,
          matchedText: cover.googleVisionCaption.embeddingText || cover.googleVisionCaption.caption,
          likes: cover.likes || 0 // Include likes in results
        });
      }
    }

    // Sort by similarity (highest first) and return top results
    return results
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }

  // Generate embeddings for multiple covers in batch
  async generateEmbeddingsForCovers(
    covers: Array<{
      id: string;
      googleVisionCaption: {
        caption: string;
        labels: string[];
        objects: string[];
        faces: string[];
        emotions: string[];
        colors: string[];
        atmosphere: string[];
      };
    }>
  ): Promise<{ [coverId: string]: EmbeddingResult }> {
    console.log(`🔤 Generating embeddings for ${covers.length} covers...`);
    
    const results: { [coverId: string]: EmbeddingResult } = {};
    
    // Process covers in batches to avoid rate limiting
    const batchSize = 5;
    for (let i = 0; i < covers.length; i += batchSize) {
      const batch = covers.slice(i, i + batchSize);
      
      const batchPromises = batch.map(async (cover) => {
        try {
          const embeddingResult = await this.generateEmbeddingForCover(
            cover.googleVisionCaption.caption,
            cover.googleVisionCaption.labels,
            cover.googleVisionCaption.objects,
            cover.googleVisionCaption.faces,
            cover.googleVisionCaption.emotions,
            cover.googleVisionCaption.colors,
            cover.googleVisionCaption.atmosphere
          );
          return { coverId: cover.id, embeddingResult };
        } catch (error) {
          console.error(`❌ Error generating embedding for cover ${cover.id}:`, error);
          return { coverId: cover.id, embeddingResult: null };
        }
      });

      const batchResults = await Promise.all(batchPromises);
      
      batchResults.forEach(({ coverId, embeddingResult }) => {
        if (embeddingResult) {
          results[coverId] = embeddingResult;
        }
      });

      // Add delay between batches to respect rate limits
      if (i + batchSize < covers.length) {
        console.log(`⏳ Processed ${i + batchSize}/${covers.length} embeddings, pausing...`);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    console.log(`✅ Generated embeddings for ${Object.keys(results).length} covers`);
    return results;
  }
}

export const googleEmbeddingsService = new GoogleEmbeddingsService(); 