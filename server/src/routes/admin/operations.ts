import { Router } from 'express';
import { z } from 'zod';
import { requirePermission, requireRecentAuth } from '../../middleware/adminAuth.js';
import {
  broadcastNotification,
  cancelAlert,
  extendAlert,
  getAlertDetail,
  listAlerts,
  listRecentNotifications,
  notificationOverview,
  sendNotificationToUser,
} from '../../admin/services/alerts.js';
import {
  getClaimDetail,
  getDeliveryDetail,
  listClaims,
  listDeliveries,
  revealClaimAnswers,
} from '../../admin/services/claims.js';
import { addNote } from '../../admin/services/notes.js';
import { ctxOf, parseBody, q } from './helpers.js';

export const operationsRouter = Router();

const reasonSchema = z.object({ reason: z.string().trim().min(5, 'دلیل الزامی است (حداقل ۵ نویسه).').max(300) });
const noteSchema = z.object({
  body: z.string().trim().min(3, 'متن یادداشت کوتاه است.').max(1000),
  kind: z.enum(['note', 'issue']).optional(),
});

// ------------------------------ احراز مالکیت ------------------------------
operationsRouter.get('/claims', requirePermission('claims.view'), (req, res) => {
  res.json(listClaims(q(req)));
});

operationsRouter.get('/claims/:id', requirePermission('claims.view'), (req, res) => {
  res.json(getClaimDetail(String(req.params.id)));
});

const revealSchema = z.object({ reason: z.string().trim().min(10, 'دلیل دیدن اطلاعات حساس الزامی است (حداقل ۱۰ نویسه).').max(300) });

operationsRouter.post('/claims/:id/reveal-answers', requirePermission('claims.reveal_sensitive'), requireRecentAuth, (req, res) => {
  const { reason } = parseBody(revealSchema, req.body);
  res.json({ ok: true, answers: revealClaimAnswers(ctxOf(req), String(req.params.id), reason) });
});

operationsRouter.post('/claims/:id/notes', requirePermission('claims.view'), (req, res) => {
  const body = parseBody(noteSchema, req.body);
  res.status(201).json({ ok: true, note: addNote(ctxOf(req), 'claim', String(req.params.id), body.body) });
});

// ------------------------------ تحویل ------------------------------
operationsRouter.get('/deliveries', requirePermission('deliveries.view'), (req, res) => {
  res.json(listDeliveries(q(req)));
});

operationsRouter.get('/deliveries/:id', requirePermission('deliveries.view'), (req, res) => {
  res.json(getDeliveryDetail(String(req.params.id)));
});

// مدیر فقط «یادداشت» یا «ثبت مشکل» می‌گذارد؛ هیچ مسیری برای دور زدن کد یک‌بارمصرف یا تأیید طرفین وجود ندارد
operationsRouter.post('/deliveries/:id/notes', requirePermission('deliveries.manage'), (req, res) => {
  const body = parseBody(noteSchema, req.body);
  res.status(201).json({ ok: true, note: addNote(ctxOf(req), 'delivery', String(req.params.id), body.body, body.kind ?? 'note') });
});

// ------------------------------ هشدارهای گمشده ------------------------------
operationsRouter.get('/alerts', requirePermission('alerts.view'), (req, res) => {
  res.json(listAlerts(q(req)));
});

operationsRouter.get('/alerts/:id', requirePermission('alerts.view'), (req, res) => {
  res.json(getAlertDetail(String(req.params.id)));
});

operationsRouter.post('/alerts/:id/cancel', requirePermission('alerts.manage'), (req, res) => {
  const { reason } = parseBody(reasonSchema, req.body);
  cancelAlert(ctxOf(req), String(req.params.id), reason);
  res.json({ ok: true });
});

const extendSchema = z.object({
  days: z.number().int().min(1, 'مدت تمدید معتبر نیست.').max(5, 'مدت تمدید حداکثر ۵ روز است.'),
  reason: z.string().trim().min(5, 'دلیل الزامی است (حداقل ۵ نویسه).').max(300),
});

operationsRouter.post('/alerts/:id/extend', requirePermission('alerts.manage'), (req, res) => {
  const body = parseBody(extendSchema, req.body);
  res.json({ ok: true, ...extendAlert(ctxOf(req), String(req.params.id), body.days, body.reason) });
});

operationsRouter.post('/alerts/:id/notes', requirePermission('alerts.manage'), (req, res) => {
  const body = parseBody(noteSchema, req.body);
  res.status(201).json({ ok: true, note: addNote(ctxOf(req), 'alert', String(req.params.id), body.body) });
});

// ------------------------------ اعلان‌ها ------------------------------
operationsRouter.get('/notifications/overview', requirePermission('notifications.view'), (_req, res) => {
  res.json(notificationOverview());
});

operationsRouter.get('/notifications', requirePermission('notifications.view'), (req, res) => {
  res.json(listRecentNotifications(q(req)));
});

const sendSchema = z.object({
  userId: z.string().min(1, 'کاربر مقصد را مشخص کنید.'),
  title: z.string().trim().min(3, 'عنوان باید حداقل ۳ نویسه باشد.').max(80),
  body: z.string().trim().min(5, 'متن پیام باید حداقل ۵ نویسه باشد.').max(500),
});

operationsRouter.post('/notifications/send', requirePermission('notifications.send'), (req, res) => {
  const body = parseBody(sendSchema, req.body);
  res.status(201).json({ ok: true, ...sendNotificationToUser(ctxOf(req), body.userId, body.title, body.body) });
});

const broadcastSchema = z.object({
  title: z.string().trim().min(3, 'عنوان باید حداقل ۳ نویسه باشد.').max(80),
  body: z.string().trim().min(5, 'متن پیام باید حداقل ۵ نویسه باشد.').max(500),
  confirm: z.literal('SEND-ALL', { errorMap: () => ({ message: 'برای ارسال به همه، عبارت تأیید را وارد کنید.' }) }),
});

operationsRouter.post('/notifications/broadcast', requirePermission('notifications.broadcast'), requireRecentAuth, (req, res) => {
  const body = parseBody(broadcastSchema, req.body);
  res.status(201).json({ ok: true, ...broadcastNotification(ctxOf(req), body.title, body.body) });
});
