# Awenue HR OS

Requires Node 20+ and PostgreSQL.

```bash
# server
cd server && cp .env.example .env      # edit DATABASE_URL, JWT_SECRET, SEED_ADMIN_PASSWORD
npm install
npx prisma validate && npm run db:push
npm run db:seed
npm run dev                            # http://localhost:4000/api/health

# client (new terminal)
cd client && npm install && npm run dev   # http://localhost:5173
```
Sign in with SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD. See PROJECT_STATUS.md for roadmap and status.

## Vercel deployment

The root `vercel.json` configures the Vite client and routes `/api/*` requests to `https://awenue-hr-os.onrender.com`. If the Vercel project Root Directory is set to `client`, `client/vercel.json` provides that API rewrite within the project root. Deploy the client to Vercel, then set `CLIENT_ORIGIN=https://awenue-hr-os.vercel.app` in the Render backend's environment variables so the API allows the deployed frontend origin. Keep `DATABASE_URL` and a production `JWT_SECRET` (at least 32 characters) configured on Render; `JWT_EXPIRES_IN` is optional.
