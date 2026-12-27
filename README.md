🏏 Krikbuzz Live
Real-Time Cricket Match Centre | Live Scores • Ball-by-Ball Commentary • AI Insights • Fan Community

Krikbuzz Live is a modern, mobile-first cricket platform designed to bring cricket fans closer to every moment of the game. It provides a real-time match experience with live score updates, ball-by-ball commentary, fan predictions, leaderboards, interactive chat, and AI-powered match insights.

The goal is to create an engaging cricket ecosystem where fans can follow every delivery, share their opinions, predict match outcomes, and interact with an intelligent match assistant.

📌 Table of Contents
Overview
Project Objectives
Key Features
Technology Stack
System Architecture
Project Structure
Getting Started
Environment Variables
Supabase Configuration
API Documentation
Real-Time Communication
Cricket Scoring System
Prediction System
AI Integration
Security
Deployment
Testing
Future Enhancements
Contributing
License
🚀 Overview

Cricket is one of the most popular sports in India, and millions of fans follow matches through their mobile devices.

Krikbuzz Live aims to provide a unified cricket experience where users can:

Follow live cricket matches.
Track every ball through real-time commentary.
View updated scores, wickets, overs, and run rates.
Make predictions before each over.
Compete with other fans through leaderboards.
Participate in live match discussions.
Ask AI-powered questions about match statistics.
Receive intelligent commentary and match insights.

The platform is designed with a mobile-first interface, real-time data delivery, and a scalable backend architecture.

🎯 Project Objectives
Deliver fast and accurate live cricket updates.
Provide reliable ball-by-ball match tracking.
Maintain match continuity when users disconnect.
Encourage fan engagement through predictions and chat.
Use AI to generate contextual commentary and match insights.
Provide a responsive and accessible user experience.
Build a scalable architecture capable of supporting large audiences.
✨ Key Features
🏏 Live Match Centre
Live cricket scoreboard.
Current innings information.
Total runs and wickets.
Overs and run rate.
Ball-by-ball match updates.
Live match status.
⚡ Real-Time Ball-by-Ball Commentary
Delivery-level match updates.
Sequential ball tracking.
Real-time event broadcasting.
Historical ball retrieval.
Reconnection support to retrieve missed deliveries.
🤖 AI-Powered Commentary
AI-generated commentary based on match events.
Contextual descriptions of deliveries.
Match highlights and insights.
Non-blocking commentary generation.
💬 Ask the Match

An AI-powered match assistant that allows users to ask questions about match data.

Example questions:

Who is the top scorer?
How many wickets have fallen?
What is the current run rate?
How many runs are required?
Which team is currently batting?

Answers should be grounded in stored match data rather than invented statistics.

🎯 Fan Predictions
Predict the runs scored in the next over.
Prediction categories:
0–5 runs
6–10 runs
11+ runs
One prediction per user per over.
Predictions lock when the over begins.
Automatic prediction scoring.
🏆 Leaderboard
Points-based ranking system.
Live leaderboard updates.
Prediction performance tracking.
Competitive fan engagement.
🗣️ Fan Chat
Match-specific discussion rooms.
Real-time messaging.
Message rate limiting.
AI-assisted content moderation.
👤 Authentication and User Management
User registration.
Secure login.
Authenticated user sessions.
Fan and administrator roles.
Protected application features.
🛠️ Technology Stack

The following technologies describe the intended architecture. Confirm the actual dependencies in the project before treating this table as the final implementation inventory.

Layer	Technology
Frontend	React / TypeScript
UI Styling	Tailwind CSS
Backend	API services
Database	Supabase / PostgreSQL
Authentication	Supabase Auth or implemented auth service
Real-Time	WebSockets / Supabase Realtime
AI Integration	Gemini / configured LLM provider
Hosting	Netlify / Bolt
Source Control	GitHub
Development	Node.js / npm
🏗️ System Architecture

Krikbuzz Live is designed around a real-time event-driven architecture.

Architecture Overview
mermaid
flowchart TD
    A[Cricket Fans] --> B[React Web Application]
    B --> C[Authentication]
    B --> D[API Services]
    B --> E[WebSocket Connection]

    D --> F[Application Backend]
    E --> G[Real-Time Event Hub]

    F --> H[Supabase PostgreSQL]
    G --> H

    F --> I[AI Services]
    I --> J[AI Commentary]
    I --> K[Ask the Match]
    I --> L[Content Moderation]

    M[Ball Simulator] --> F
    F --> G
    G --> B

Architecture Components

Frontend

Provides the responsive cricket interface, scoreboard, commentary feed, predictions, leaderboard, and chat.

Backend API

Handles authentication, match data, predictions, chat, and AI-powered requests.

Database

Stores users, match information, ball events, predictions, and chat messages.

Real-Time Communication

Distributes match events to connected users and supports replay of missed events after reconnection.

AI Services

Generate match commentary, answer questions using stored match data, and assist with chat moderation.

Ball Simulator

Generates demo match deliveries for continuous testing of live match functionality.

📁 Project Structure

The following is an illustrative structure. Replace it with the actual structure of the repository.

text
krikbuzz-live/
│
├── public/
│   ├── favicon.ico
│   └── assets/
│
├── src/
│   ├── components/
│   │   ├── scoreboard/
│   │   ├── commentary/
│   │   ├── predictions/
│   │   ├── leaderboard/
│   │   └── chat/
│   │
│   ├── pages/
│   ├── hooks/
│   ├── services/
│   ├── integrations/
│   │   └── supabase/
│   │
│   ├── lib/
│   ├── types/
│   ├── utils/
│   ├── App.tsx
│   └── main.tsx
│
├── supabase/
│   ├── migrations/
│   └── functions/
│
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md

💻 Getting Started
Prerequisites

Install the following tools:

Node.js (LTS recommended)
npm
Git
GitHub account
Supabase account
1. Clone the Repository
bash
git clone https://github.com/nilesh7643/Krikbuzz-Live.git

2. Navigate to the Project
bash
cd Krikbuzz-Live

3. Install Dependencies
bash
npm install

4. Configure Environment Variables

Create a .env file in the project root.

Add the environment variables required by the actual application.

5. Start the Development Server
bash
npm run dev


Open the local development URL displayed in your terminal.

6. Create a Production Build
bash
npm run build

7. Preview the Production Build
bash
npm run preview

🔐 Environment Variables

Krikbuzz Live may require environment variables for Supabase and other external services.

Example for a Vite-based Supabase application:

env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_publishable_or_anon_key


Additional server-side services may require variables such as:

env
GEMINI_API_KEY=your_ai_api_key


These are examples only. Use the exact variable names referenced by your source code.

Important Security Guidelines

Never commit .env files containing real credentials.
Never expose Supabase service-role or secret keys in frontend code.
Never place private AI API keys in VITE_ variables.
Use server-side environment variables for confidential credentials.
Keep .env listed in .gitignore.
🗄️ Supabase Configuration

Supabase provides PostgreSQL database functionality and can provide authentication and real-time capabilities.

Setup
Create a project in Supabase.
Open Project Settings.
Obtain the project URL.
Obtain the publishable key or legacy anon key.
Configure the corresponding environment variables.
Apply the database migrations required by the application.
Configure Row Level Security policies.
Verify database connectivity.
Suggested Database Entities
Table	Purpose
profiles	User profile information
matches	Cricket match information
balls	Ball-by-ball delivery records
predictions	User predictions
leaderboard	Prediction scores and rankings
chat_messages	Match chat messages

These are suggested entities; actual table names and schemas should match the implemented database.

🔌 API Documentation

The following API contract describes the required backend interface. Endpoints must be verified against the deployed backend before being considered operational.

Health Check
http
GET /api/health


Expected response:

json
{
  "status": "ok"
}

Authentication

Sign Up

http
POST /api/auth/signup


Request:

json
{
  "email": "fan@example.com",
  "password": "your-password",
  "name": "Cricket Fan"
}


Login

http
POST /api/auth/login


Request:

json
{
  "email": "fan@example.com",
  "password": "your-password"
}


Expected response structure:

json
{
  "token": "authentication-token",
  "user": {
    "id": "user-id",
    "name": "Cricket Fan",
    "email": "fan@example.com",
    "role": "fan"
  }
}

Match APIs
http
GET /api/matches


Retrieve available matches.

http
GET /api/matches/:id/balls?since=<seq>


Retrieve ball events after a specified sequence number.

Expected response:

json
{
  "balls": []
}

Prediction API
http
POST /api/matches/:id/predictions


Request:

json
{
  "innings": 1,
  "over": 5,
  "bucket": "6-10"
}


The supported prediction buckets are:

0-5
6-10
11+
Leaderboard API
http
GET /api/matches/:id/leaderboard


Returns prediction rankings.

Chat API
http
POST /api/matches/:id/chat


Request:

json
{
  "text": "What a great shot!"
}

Ask the Match API
http
POST /api/matches/:id/ask


Request:

json
{
  "question": "Who is the top scorer?"
}


Expected response:

json
{
  "answer": "Answer based on stored match data."
}

Match Simulation API
http
POST /api/matches/:id/simulate


This endpoint should be restricted to authorized administrators.

⚡ Real-Time Communication

Krikbuzz Live is designed to use WebSocket communication for delivering live match events.

WebSocket Connection
text
/ws?matchId=demo&since=0


The since parameter represents the last sequence number received by the client.

Example Ball Event
json
{
  "type": "ball",
  "seq": 101,
  "runs": 4,
  "over": 10,
  "ball": 2
}


This is an illustrative event structure. The actual event schema should match the backend implementation.

Reconnection Strategy

The intended reconnection workflow:

Client stores the sequence number of the last processed ball.
If the connection is lost, the client attempts to reconnect.
The client sends its last known sequence number.
The backend retrieves all missing deliveries.
Missing events are replayed in sequence order.
Live events continue after replay.

This approach helps prevent gaps in the ball-by-ball feed.

🏏 Cricket Scoring System

The scoreboard should calculate:

Total runs.
Wickets.
Overs completed.
Legal deliveries.
Current run rate.
Run Rate Formula
text
Run Rate = Total Runs / Overs Faced


Overs must be calculated using legal deliveries only.

For example:

If a team scores 75 runs in 10 overs:

text
Run Rate = 75 / 10
         = 7.50


Wides and no-balls do not count as legal deliveries.

🎯 Prediction System

Users can predict the total runs scored in the next over.

Prediction Categories
Bucket	Runs
0-5	0 to 5
6-10	6 to 10
11+	11 or more
Scoring Rules
Result	Points
Exact prediction	10
Adjacent prediction	3
Incorrect prediction	0
Prediction Workflow
User selects a prediction bucket.
Prediction is saved.
Prediction locks when the over begins.
The over is completed.
Actual runs are calculated.
Prediction points are awarded.
Leaderboard rankings are updated.
🤖 AI Integration

AI capabilities are intended to improve the cricket experience.

AI Commentary

The AI commentary service uses delivery information to generate short contextual commentary.

The live ball delivery should never wait for AI commentary generation.

Ask the Match

The match assistant should retrieve relevant statistics from the database before generating an answer.

Examples:

Who scored the most runs?
How many wickets have fallen?
What is the current score?
What is the current run rate?

The assistant should not invent statistics when the required information is unavailable.

AI Chat Moderation

The moderation service checks messages before publication.

Messages identified as abusive should be rejected according to the application's moderation policy.

🔒 Security

Security is an important part of Krikbuzz Live.

The application should follow these practices:

Secure user authentication.
Server-side role verification.
Protected administrative operations.
Supabase Row Level Security.
Secure handling of environment variables.
API input validation.
Chat rate limiting.
AI moderation.
No exposure of private service-role credentials.
Chat Rate Limiting

The intended chat limit is:

text
Maximum 5 messages per user
within 10 seconds.

Role Management

Two primary roles are expected:

Role	Permissions
Fan	View matches, chat and predict
Admin	Manage administrative match operations

Roles must be enforced by trusted backend logic, not only by frontend UI restrictions.

🌐 Deployment
Deploy Using Netlify

Krikbuzz Live can be deployed using Netlify with a connected GitHub repository.

Step 1: Connect GitHub
Sign in to Netlify.
Select Add new project.
Select Import an existing project.
Choose GitHub.
Authorize repository access.
Select nilesh7643/Krikbuzz-Live.
Step 2: Configure Build Settings

For a standard Vite application:

Setting	Value
Build command	npm run build
Publish directory	dist
Branch	main

Confirm the settings against the actual project configuration.

Step 3: Configure Environment Variables

Add the required environment variables under:

text
Netlify
→ Project configuration
→ Environment variables


Use the exact names from the project.

Step 4: Deploy

Click Deploy and wait for the production build to finish.

Netlify provides a public deployment URL.

Automatic Deployment

When GitHub integration is enabled:

Make changes to the project.
Commit and push changes to GitHub.
Netlify detects the new commit.
Netlify builds and deploys the latest version.

Note: Frontend hosting alone does not automatically host a separate Node.js API server, WebSocket server, or continuous ball simulator. If these are separate services, deploy them to an appropriate backend hosting platform and configure their URLs and environment variables.

Deploy Using Bolt

The application can also be published through Bolt's publishing functionality.

Bolt hosting and Netlify hosting are separate deployment environments. Environment variables and backend service configuration may need to be configured independently.

🧪 Testing

The following areas should be covered by automated or manual tests.

Area	Testing Objective
Authentication	Registration and login
Authorization	Fan/admin permission enforcement
Live scoreboard	Correct score calculation
Ball sequence	Increasing sequence numbers
Reconnection	Replay missed deliveries
WebSockets	Reliable event delivery
Predictions	Locking and scoring
Leaderboard	Correct ranking
Chat	Rate limiting and moderation
AI	Data-grounded answers
Responsive UI	Mobile and desktop compatibility
Deployment	Production build and API connectivity

Run the project's configured test commands from package.json.

🚀 Future Enhancements

Potential future improvements include:

Push notifications for wickets.
Progressive Web App support.
Offline scorecard access.
Voice-enabled Ask the Match.
AI-generated innings summaries.
Advanced player statistics.
Tournament leaderboards.
Redis-based WebSocket scaling.
Improved analytics and match insights.
Multi-match support.
Enhanced accessibility.
🤝 Contributing

Contributions and suggestions are welcome.

To contribute:

Fork the repository.
Create a new feature branch.
Make your changes.
Test your implementation.
Submit a pull request.
📄 License

Choose and add an appropriate open-source license before distributing this project.

If no license has been added, all rights remain reserved by the copyright holder by default.

👨‍💻 Project Information

Project Name: Krikbuzz Live

Category: Real-Time Cricket Platform

Primary Focus: Live Cricket Score, Ball-by-Ball Commentary, AI Insights and Fan Engagement

Repository: https://github.com/nilesh7643/Krikbuzz-Live

Deployment: Netlify / Bolt

🏏 Built for Cricket Fans

Every ball matters. Every run counts. Every fan is part of the game.

Krikbuzz Live — Experience Cricket in Real Time.
