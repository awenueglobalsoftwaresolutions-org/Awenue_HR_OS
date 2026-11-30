import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { sessionKey } from './middleware/limits.js';
import { env } from './config/env.js';
import { notFound, errorHandler } from './middleware/error.js';
import authRoutes from './modules/auth/auth.routes.js';
import orgRoutes from './modules/organization/org.routes.js';
import employeeRoutes from './modules/employees/employee.routes.js';
import accessRoutes from './modules/access/access.routes.js';
import settingsRoutes from './modules/settings/settings.routes.js';
import leaveRoutes from './modules/leave/leave.routes.js';
import notificationRoutes from './modules/notifications/notification.routes.js';
import attendanceRoutes from './modules/attendance/attendance.routes.js';
import { shiftRouter, scheduleRouter } from './modules/shifts/shift.routes.js';
import onboardingRoutes from './modules/onboarding/onboarding.routes.js';
import announcementRoutes from './modules/announcements/announcement.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import selfServiceRoutes from './modules/selfservice/selfservice.routes.js';
import documentRoutes from './modules/documents/document.routes.js';
import expenseRoutes from './modules/expenses/expense.routes.js';
import recruitmentRoutes from './modules/recruitment/recruitment.routes.js';
import chatRoutes from './modules/chat/chat.routes.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
const allowedOrigins = env.clientOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
}));
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 1200, keyGenerator: sessionKey, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please slow down for a moment.' } }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/org', orgRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/access', accessRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/leave', leaveRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/shifts', shiftRouter);
app.use('/api/schedule', scheduleRouter);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/self', selfServiceRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/recruitment', recruitmentRoutes);
app.use('/api/chat', chatRoutes);

app.use(notFound);
app.use(errorHandler);
export default app;
