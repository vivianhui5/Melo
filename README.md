<img src="src/app/icon.svg" width="64" alt="Melo icon">

# Melo

A social app for reviewing songs and albums, built around their cover art.

Live: https://melo-i8g9.vercel.app

- Browse album covers and write reviews
- Connect Spotify to play music and get recommendations
- Search covers by meaning, using text embeddings
- Follow friends, see their reviews, and get notifications
- Public profile pages

## Stack

- Next.js 15, React 19, TypeScript, Tailwind CSS
- Firebase Auth and Firestore
- Spotify Web API, Google Cloud Vision, Vertex AI embeddings
- Jest and Selenium end-to-end tests

## Run locally

- `npm install`
- Add your Firebase, Spotify and Google Cloud keys to `.env.local`
- `npm run dev`
