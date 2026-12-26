# Smart Revenue Petition Management System (KKH-41)
All data is fictional.

## Run
Needs Node 22.13 or newer.

    cd backend && npm install && npm start

Open http://localhost:3000. The database is created and seeded (2,700 petitions, about 900 a month) on first run. Delete backend/data-v3.db to reset. Production uses the same command behind HTTPS; there is no build step.

## Demo logins
- Admin: admin / Admin@123
- Officer: officer1 to officer6 / Officer@123
- Citizen tracking: ID KKR/2026/000001, last 4 digits 0000

## Features
Submission with server-generated ID, allocation, forward-only status history, officer-only access, tracking, feedback, deadlines (SLA_DAYS, default 30), rule-based delay risk (not AI), leaderboard, village and category counts, printable acknowledgement.

## API
Public: POST /api/petitions, /api/track, /api/feedback, /api/login
Staff (Authorization header): GET /api/list, /api/stats, /api/p/:id; POST /api/p/:id/status, /api/logout
Admin: POST /api/p/:id/assign

Schema and seed are in backend/server.js.

## Not built yet
OCR, QR code, Tamil, officer reminders, report export, audit log screen (petition history is recorded), user/category/rule management, separate officer pages, date filters and sorting, advanced duplicate matching. Sessions reset on restart.

## SMS and email
The submit page verifies mobile and email with a code. With no keys, the code shows on screen (demo mode). Copy .env.example to .env and add:
- Gmail: turn on 2-step verification, create an App Password.
- SMS: a paid Twilio account (trial accounts only send Twilio's preset text).
The public API changes: POST /api/otp first, then POST /api/petitions with the code.

## GitHub
Create an empty repository on github.com, then:

    git init && git add . && git commit -m "Petition system"
    git branch -M main
    git remote add origin https://github.com/YOUR_NAME/YOUR_REPO.git
    git push -u origin main

## Live website
On render.com choose New, then Blueprint, and select the repository. Free hosting resets the database on restart. Keep it in demo mode with fictional data.

## Docker
    docker build -t petition-portal .
    docker run -p 3000:3000 -v petition-data:/data petition-portal

Open http://localhost:3000. Records stay in the petition-data volume. For SMS and email keys, add --env-file .env to the run command.
