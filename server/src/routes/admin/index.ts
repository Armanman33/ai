import { Router } from 'express';
import { attachAdmin, requireAdmin, requireCsrf, requireSameOrigin } from '../../middleware/adminAuth.js';
import { adminAuthRouter } from './auth.js';
import { insightsRouter } from './insights.js';
import { moderationRouter } from './moderation.js';
import { operationsRouter } from './operations.js';
import { operatorsRouter } from './operators.js';
import { rahbarAdminRouter } from './rahbar.js';

export const adminRouter = Router();

// هیچ پاسخی از API مدیریت نباید در مرورگر یا پروکسی کش شود
adminRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
});

adminRouter.use(attachAdmin);
adminRouter.use(requireSameOrigin);

// احراز هویت (ورود بدون نیاز به نشست؛ بقیه‌ی مسیرها خودشان requireAdmin دارند)
adminRouter.use('/auth', adminAuthRouter);

// از این‌جا به بعد: نشست معتبر مدیر + توکن CSRF برای درخواست‌های تغییردهنده الزامی است
adminRouter.use(requireAdmin, requireCsrf);
adminRouter.use('/operators', operatorsRouter);
adminRouter.use('/rahbar', rahbarAdminRouter);
adminRouter.use(moderationRouter);
adminRouter.use(operationsRouter);
adminRouter.use(insightsRouter);
