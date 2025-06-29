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

export interface Cover {
  id: string;
  username: string;
  trackId: string;
  trackName: string;
  artistName: string;
  albumName: string;
  albumImage: string;
  releaseDate: string;
  description: string;
  imageUrl: string;
  fileName: string;
  createdAt: string;
  likes: number;
  likedBy: string[];
  audioClip?: AudioClip | null;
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