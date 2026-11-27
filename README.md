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
