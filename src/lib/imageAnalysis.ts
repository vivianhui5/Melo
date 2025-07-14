// Simplified Image Analysis Service (no TensorFlow.js dependency)

interface ImageAnalysisResult {
  features: string[];
  objects: string[];
  scenes: string[];
  colors: string[];
  brightness: number;
  contrast: number;
}

interface CoverWithImageAnalysis {
  imageAnalysis?: ImageAnalysisResult;
  [key: string]: unknown;
}

interface CoverWithSimilarityScore extends CoverWithImageAnalysis {
  similarityScore: number;
}

class ImageAnalysisService {
  async analyzeImage(imageUrl: string): Promise<ImageAnalysisResult> {
    try {
      // Create image element
      const img = new Image();
      img.crossOrigin = 'anonymous';
      
      return new Promise((resolve, reject) => {
        img.onload = async () => {
          try {
            // Create canvas to analyze the image
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d')!;
            
            // Resize for consistent analysis
            const size = 256;
            canvas.width = size;
            canvas.height = size;
            ctx.drawImage(img, 0, 0, size, size);
            
            const imageData = ctx.getImageData(0, 0, size, size);
            const analysis = this.extractFeatures(imageData);
            
            resolve(analysis);
          } catch (error) {
            reject(error);
          }
        };
        
        img.onerror = reject;
        img.src = imageUrl;
      });
    } catch (error) {
      console.error('Error analyzing image:', error);
      return this.getFallbackAnalysis();
    }
  }

  private extractFeatures(imageData: ImageData): ImageAnalysisResult {
    const features: string[] = [];
    const objects: string[] = [];
    const scenes: string[] = [];
    const colors: string[] = [];

    // Analyze colors
    const colorAnalysis = this.analyzeDominantColors(imageData);
    colors.push(...colorAnalysis.colors);

    // Analyze brightness
    const brightness = this.analyzeBrightness(imageData);
    const contrast = this.analyzeContrast(imageData);

    // Determine scene type based on brightness and colors
    if (brightness > 180) {
      scenes.push('bright', 'outdoor', 'day', 'light');
      features.push('bright', 'light');
    } else if (brightness < 80) {
      scenes.push('dark', 'night', 'indoor', 'moody');
      features.push('dark', 'moody');
    } else {
      scenes.push('balanced', 'neutral');
      features.push('balanced');
    }

    // Analyze color dominance for scene detection
    if (colors.includes('blue') && brightness > 120) {
      scenes.push('sky', 'ocean', 'water', 'beach');
      objects.push('water', 'sky');
    }
    
    if (colors.includes('green') && brightness > 100) {
      scenes.push('nature', 'forest', 'park', 'outdoor');
      objects.push('trees', 'plants');
    }

    if (colors.includes('red') || colors.includes('orange')) {
      if (brightness < 120) {
        scenes.push('sunset', 'warm', 'cozy');
        features.push('warm');
      } else {
        scenes.push('vibrant', 'energetic');
        features.push('vibrant');
      }
    }

    // Analyze contrast for style
    if (contrast > 80) {
      features.push('high-contrast', 'dramatic', 'bold');
      objects.push('stark');
    } else if (contrast < 30) {
      features.push('soft', 'muted', 'gentle', 'minimalist');
      objects.push('subtle');
    }

    // Color-based object detection
    if (colors.includes('white') && contrast > 50) {
      objects.push('clean', 'minimal', 'modern');
      features.push('clean', 'minimal');
    }

    if (colors.includes('black') && contrast > 60) {
      objects.push('dramatic', 'bold', 'artistic');
      features.push('dramatic', 'artistic');
    }

    // Multi-color analysis
    if (colors.length >= 3) {
      features.push('colorful', 'vibrant', 'diverse');
      objects.push('complex');
    } else if (colors.length <= 1) {
      features.push('monochrome', 'simple', 'uniform');
      objects.push('simple');
    }

    return {
      features,
      objects,
      scenes,
      colors,
      brightness,
      contrast
    };
  }

  private analyzeDominantColors(imageData: ImageData): { colors: string[], distribution: { [key: string]: number } } {
    const data = imageData.data;
    const colorCounts: { [key: string]: number } = {};
    
    // Sample every 16th pixel for performance
    for (let i = 0; i < data.length; i += 64) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const alpha = data[i + 3];
      
      // Skip transparent pixels
      if (alpha < 128) continue;
      
      const colorName = this.getColorName(r, g, b);
      colorCounts[colorName] = (colorCounts[colorName] || 0) + 1;
    }
    
    const sortedColors = Object.entries(colorCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 4);
    
    return {
      colors: sortedColors.map(([color]) => color),
      distribution: colorCounts
    };
  }

  private getColorName(r: number, g: number, b: number): string {
    const brightness = (r + g + b) / 3;
    
    // Handle grayscale
    if (Math.abs(r - g) < 20 && Math.abs(g - b) < 20 && Math.abs(r - b) < 20) {
      if (brightness < 60) return 'black';
      if (brightness > 190) return 'white';
      return 'gray';
    }
    
    // Determine dominant color channel
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    
    // Low saturation = grayscale
    if (saturation < 0.3) {
      if (brightness < 60) return 'black';
      if (brightness > 190) return 'white';
      return 'gray';
    }
    
    // High saturation = distinct colors
    if (r === max && r > g + 30 && r > b + 30) {
      if (g > b + 20) return 'orange';
      return 'red';
    }
    if (g === max && g > r + 30 && g > b + 30) {
      if (r > b + 20) return 'yellow';
      return 'green';
    }
    if (b === max && b > r + 30 && b > g + 30) {
      if (r > g + 20) return 'purple';
      return 'blue';
    }
    
    // Mixed colors
    if (r > 150 && g > 150 && b < 100) return 'yellow';
    if (r > 150 && g < 100 && b > 150) return 'purple';
    if (r < 100 && g > 150 && b > 150) return 'cyan';
    if (r > 100 && g > 50 && b < 50) return 'brown';
    
    return 'neutral';
  }

  private analyzeBrightness(imageData: ImageData): number {
    const data = imageData.data;
    let total = 0;
    let count = 0;
    
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const alpha = data[i + 3];
      
      if (alpha > 128) {
        total += (r * 0.299 + g * 0.587 + b * 0.114); // Luminance formula
        count++;
      }
    }
    
    return count > 0 ? total / count : 128;
  }

  private analyzeContrast(imageData: ImageData): number {
    const data = imageData.data;
    const brightness: number[] = [];
    
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const alpha = data[i + 3];
      
      if (alpha > 128) {
        brightness.push(r * 0.299 + g * 0.587 + b * 0.114);
      }
    }
    
    if (brightness.length < 2) return 0;
    
    const avg = brightness.reduce((a, b) => a + b) / brightness.length;
    const variance = brightness.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / brightness.length;
    
    return Math.sqrt(variance);
  }

  private getFallbackAnalysis(): ImageAnalysisResult {
    return {
      features: ['unknown'],
      objects: ['unknown'],
      scenes: ['unknown'],
      colors: ['unknown'],
      brightness: 128,
      contrast: 50
    };
  }

  // Text-to-image similarity search
  async searchSimilarImages(query: string, covers: CoverWithImageAnalysis[]): Promise<CoverWithSimilarityScore[]> {
    const queryFeatures = this.extractQueryFeatures(query.toLowerCase());
    
    const scoredCovers = covers.map(cover => {
      let score = 0;
      
      if (cover.imageAnalysis) {
        const { features, objects, scenes, colors } = cover.imageAnalysis;
        
        // Check for exact feature matches
        queryFeatures.forEach(feature => {
          if (features?.includes(feature)) score += 5;
          if (objects?.includes(feature)) score += 3;
          if (scenes?.includes(feature)) score += 3;
          if (colors?.includes(feature)) score += 2;
        });
        
        // Check for partial matches
        const allTerms = [...(features || []), ...(objects || []), ...(scenes || []), ...(colors || [])];
        queryFeatures.forEach(feature => {
          allTerms.forEach(term => {
            if (term.includes(feature) || feature.includes(term)) {
              score += 1;
            }
          });
        });
      }
      
      return { ...cover, similarityScore: score };
    });
    
    return scoredCovers
      .filter(cover => cover.similarityScore > 0)
      .sort((a, b) => b.similarityScore - a.similarityScore);
  }

  private extractQueryFeatures(query: string): string[] {
    const features: string[] = [];
    
    // Color terms
    const colors = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'black', 'white', 'gray', 'brown', 'cyan'];
    colors.forEach(color => {
      if (query.includes(color)) features.push(color);
    });
    
    // Scene/environment terms
    const scenes = [
      'beach', 'ocean', 'sea', 'water', 'lake', 'river',
      'mountain', 'hill', 'forest', 'tree', 'nature', 'park',
      'city', 'urban', 'building', 'street', 'road',
      'sky', 'cloud', 'sun', 'moon', 'star', 'night', 'day',
      'indoor', 'outdoor', 'room', 'house', 'home',
      'bright', 'dark', 'light', 'shadow', 'sunset', 'sunrise'
    ];
    scenes.forEach(scene => {
      if (query.includes(scene)) features.push(scene);
    });
    
    // Style and mood terms
    const styles = [
      'vintage', 'retro', 'modern', 'classic', 'minimalist', 'minimal',
      'abstract', 'realistic', 'artistic', 'creative', 'dramatic',
      'simple', 'complex', 'detailed', 'clean', 'busy',
      'soft', 'hard', 'gentle', 'bold', 'subtle',
      'warm', 'cool', 'vibrant', 'muted', 'colorful', 'monochrome',
      'high-contrast', 'moody', 'energetic', 'calm', 'peaceful'
    ];
    styles.forEach(style => {
      if (query.includes(style)) features.push(style);
    });
    
    return features;
  }
}

export const imageAnalysisService = new ImageAnalysisService(); 