export interface Review {
  id: string;
  username: string;
  trackName: string;
  artistName: string;
  albumName: string;
  albumImage: string;
  rating: number;
  comment: string;
  createdAt: string;
  likes?: number;
  likedBy?: string[];
}

export interface AudioClip {
  startTime: number;
  endTime: number;
  duration: number;
  trackUri: string;
}

export interface ImageAnalysis {
  embedding: number[];
  features: string[];
  objects: string[];
  scenes: string[];
  colors: string[];
  analyzedAt: string;
}

export interface GoogleVisionResult {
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

export interface Cover {
  id: string;
  username: string;
  trackId: string;
  trackName: string;
  artistName: string;
  imageUrl: string;
  description?: string;
  createdAt: string;
  likes?: number;
  likedBy?: string[];
  audioClip?: {
    startTime: number;
    endTime: number;
    duration: number;
  };
  imageAnalysis?: {
    features: string[];
    objects: string[];
    scenes: string[];
    colors: string[];
    brightness: number;
    contrast: number;
    analyzedAt: string;
  };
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
  };
  similarityScore?: number; // For search results
}

export interface User {
  username: string;
  createdAt: string;
  spotifyId?: string;
  spotifyDisplayName?: string;
  spotifyImage?: string;
  spotifyAccessToken?: string;
  spotifyRefreshToken?: string;
  spotifyConnectedAt?: string;
}

export interface Friend {
  username: string;
  status: string;
} 