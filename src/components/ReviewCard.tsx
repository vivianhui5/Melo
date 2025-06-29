'use client';

import { useState, useEffect } from 'react';
import { StarIcon, HeartIcon, UserCircleIcon } from '@heroicons/react/24/solid';
import { HeartIcon as HeartOutlineIcon } from '@heroicons/react/24/outline';
import { useRouter } from 'next/navigation';
import { doc, updateDoc, getDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Review } from '@/types';

interface ReviewCardProps {
  review: Review;
  currentUsername: string;
}

interface ReviewerInfo {
  username: string;
  spotifyImage?: string;
}

export default function ReviewCard({ review, currentUsername }: ReviewCardProps) {
  const router = useRouter();
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(review.likes || 0);
  const [reviewerInfo, setReviewerInfo] = useState<ReviewerInfo>({ username: review.username });

  useEffect(() => {
    const fetchReviewerInfo = async () => {
      try {
        const response = await fetch(`/api/users/${review.username}`);
        if (response.ok) {
          const userData = await response.json();
          setReviewerInfo({
            username: userData.username,
            spotifyImage: userData.spotifyImage
          });
        }
      } catch (error) {
        console.error('Error fetching reviewer info:', error);
      }
    };

    fetchReviewerInfo();
  }, [review.username]);

  useEffect(() => {
    const fetchReviewData = async () => {
      try {
        const reviewDoc = await getDoc(doc(db, 'reviews', review.id));
        if (reviewDoc.exists()) {
          const data = reviewDoc.data();
          
          // Initialize likes and likedBy fields if they don't exist (for existing reviews)
          if (data.likes === undefined || data.likedBy === undefined) {
            await updateDoc(doc(db, 'reviews', review.id), {
              likes: 0,
              likedBy: []
            });
            setLikeCount(0);
            setIsLiked(false);
          } else {
            const likedByUsers = data.likedBy || [];
            setLikeCount(data.likes || 0);
            setIsLiked(likedByUsers.includes(currentUsername));
          }
        }
      } catch (error) {
        console.error('Error fetching review data:', error);
        // Fallback: initialize with 0 likes if there's an error
        setLikeCount(0);
        setIsLiked(false);
      }
    };

    if (currentUsername) {
      fetchReviewData();
    }
  }, [review.id, currentUsername]);

  const handleLike = async () => {
    if (!currentUsername) return;

    try {
      const reviewRef = doc(db, 'reviews', review.id);
      
      if (isLiked) {
        // Unlike: remove user from likedBy array and decrement likes count
        await updateDoc(reviewRef, {
          likedBy: arrayRemove(currentUsername),
          likes: Math.max(0, likeCount - 1) // Ensure likes don't go below 0
        });
        setIsLiked(false);
        setLikeCount(prev => Math.max(0, prev - 1));
      } else {
        // Like: add user to likedBy array and increment likes count
        await updateDoc(reviewRef, {
          likedBy: arrayUnion(currentUsername),
          likes: likeCount + 1
        });
        setIsLiked(true);
        setLikeCount(prev => prev + 1);
      }
    } catch (error) {
      console.error('Error toggling like:', error);
    }
  };

  const renderStars = (rating: number) => {
    return [...Array(5)].map((_, index) => (
      <StarIcon
        key={index}
        className={`w-4 h-4 ${
          index < rating ? 'text-white' : 'text-zinc-600'
        }`}
      />
    ));
  };

  return (
    <div className="p-4 bg-black/20 rounded-lg">
      {/* Reviewer info at the top */}
      <div className="flex items-center space-x-3 mb-4">
        <button
          onClick={() => router.push(`/profile/${reviewerInfo.username}`)}
          className="flex items-center space-x-3 hover:opacity-80 transition-opacity"
        >
          {reviewerInfo.spotifyImage ? (
            <img
              src={reviewerInfo.spotifyImage}
              alt={reviewerInfo.username}
              className="w-10 h-10 rounded-full object-cover"
            />
          ) : (
            <UserCircleIcon className="w-10 h-10 text-zinc-500" />
          )}
          <div className="text-left">
            <p className="text-sm font-medium text-white">{reviewerInfo.username}</p>
            <p className="text-xs text-zinc-500">
              {new Date(review.createdAt).toLocaleDateString()}
            </p>
          </div>
        </button>
      </div>

      {/* Song info and review content */}
      <div className="flex items-start space-x-4">
        <img
          src={review.albumImage}
          alt={review.albumName}
          className="w-16 h-16 object-cover rounded"
        />
        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-start mb-2">
            <div>
              <h3 className="font-light text-white">{review.trackName}</h3>
              <p className="text-sm text-zinc-400">{review.artistName}</p>
              <p className="text-xs text-zinc-600">{review.albumName}</p>
            </div>
            <button
              onClick={handleLike}
              className="flex items-center space-x-1 text-sm text-zinc-400 hover:text-white transition-colors"
            >
              {isLiked ? (
                <HeartIcon className="w-5 h-5 text-red-500" />
              ) : (
                <HeartOutlineIcon className="w-5 h-5" />
              )}
              <span>{likeCount}</span>
            </button>
          </div>
          <div className="flex items-center space-x-1 mb-2">
            {renderStars(review.rating)}
          </div>
          <p className="text-sm text-zinc-300">{review.comment}</p>
        </div>
      </div>
    </div>
  );
} 