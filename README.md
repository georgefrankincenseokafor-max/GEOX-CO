# GEO X (GEOX CO.) — Digital Services & Freelancing Marketplace

## Project Description
GEO X (GEOX CO.) is a Nigeria-focused digital services, freelancing, and job marketplace built during the Shrivastav Web Studio Web Development Internship (Project 01) and extended with a Node.js, Express, and SQLite backend priced in Nigerian Naira (₦ / NGN, stored as integer kobo).

## Developer Name
- Developer: [YOUR FULL NAME]
- Location: Nigeria

## Technology Stack
- Frontend: HTML5, CSS3, Vanilla JavaScript
- Backend: Node.js (20+), Express, Helmet, express-rate-limit, dotenv
- Database: SQLite (`better-sqlite3`, schema in `schema.sql`)
- Payment verification: Paystack server-side verify & HMAC-SHA512 webhook handler

## Key Features
- Multi-page responsive frontend (`index.html`, `about.html`, `services.html`, `gallery.html`, `contact.html`, `privacy.html`, `listing.html`)
- 23 digital service categories, client/freelancer/admin roles, and scrypt password hashing
- Job postings, proposals, 3-tier service packages (Basic / Standard / Premium), and proof-based micro-tasks
- Integer-kobo wallet ledger with explicit client approval and configurable 10% commission (`₦10,000` -> `₦1,000` commission + `₦9,000` freelancer earnings)
- Project-scoped messaging, notifications, dual-sided verified reviews, dispute handling, and admin CSV transaction export

## Installation
1. Clone the repository:
   `git clone https://github.com[YOUR GITHUB USERNAME]/geox-co.git`
2. Move into the project folder:
   `cd geox-co`
3. Install dependencies:
   `npm install express better-sqlite3 dotenv helmet express-rate-limit`
4. Copy `.env.example` to `.env` and fill in your own secret values locally.

## Local Run Steps
1. Run `node server.js` inside the project folder.
2. Open `http://localhost:3000/index.html` in your browser.

## Deployment Process
- Static frontend preview (`index.html`, `about.html`, `services.html`, `gallery.html`, `contact.html`, `privacy.html`, `listing.html`, `style.css`, `script.js`) can be hosted on GitHub Pages, Netlify, or Vercel.
- Full backend deployment (`server.js` + `schema.sql`) requires a Node.js host with persistent disk storage for SQLite (or migration to managed PostgreSQL) and environment variables configured in the host dashboard.

## AI Tools Used
- Used an AI coding assistant during planning, code explanations, debugging checklists, and documentation drafting; all files are reviewed and tested locally before submission.

## Licences
- Project code: MIT Licence (educational internship project; draft legal policies in `privacy.html` require legal review before commercial use).
- Fonts (`Inter` and `Poppins`): SIL Open Font License via Google Fonts.
