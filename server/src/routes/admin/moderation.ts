import { Router } from 'express';
import { z } from 'zod';
import { listAdmins } from '../../admin/adminAccounts.js';
import { requirePermission, requireRecentAuth } from '../../middleware/adminAuth.js';
import { bulkItems, extendItem, getItemDetail, listItems, removeItem, restoreItem } from '../../admin/services/items.js';
import { addNote } from '../../admin/services/notes.js';
import { applyReportAction, getReportDetail, listReports } from '../../admin/services/reports.js';
import {
  getUserDetail,
  listUsers,
  revealUserPhone,
  suspendUser,
  unsuspendUser,
} from '../../admin/services/users.js';
import { assertRecentAuth, ctxOf, parseBody, q } from './helpers.js';

export const moderationRouter = Router();

const reasonSchema = z.object({ reason: z.string().trim().min(5, 'دلیل الزامی است (حداقل ۵ نویسه).').max(300) });
const noteSchema = z.object({ body: z.string().trim().min(3, 'متن یادداشت کوتاه است.').max(1000) });

// ------------------------------ کاربران ------------------------------
moderationRouter.get('/users', requirePermission('users.view'), (req, res) => {
  res.json(listUsers(q(req), req.admin!.permissions.has('users.view_pii')));
});

moderationRouter.get('/users/:id', requirePermission('users.view'), (req, res) => {
  res.json(getUserDetail(String(req.params.id)));
});

moderationRouter.post('/users/:id/suspend', requirePermission('users.manage'), requireRecentAuth, (req, res) => {
  const { reason } = parseBody(reasonSchema, req.body);
  suspendUser(ctxOf(req), String(req.params.id), reason);
  res.json({ ok: true });
});

moderationRouter.post('/users/:id/unsuspend', requirePermission('users.manage'), requireRecentAuth, (req, res) => {
  const { reason } = parseBody(reasonSchema, req.body);
  unsuspendUser(ctxOf(req), String(req.params.id), reason);
  res.json({ ok: true });
});

moderationRouter.post('/users/:id/reveal-phone', requirePermission('users.view_pii'), requireRecentAuth, (req, res) => {
  const { reason } = parseBody(reasonSchema, req.body);
  res.json({ ok: true, phone: revealUserPhone(ctxOf(req), String(req.params.id), reason) });
});

moderationRouter.post('/users/:id/notes', requirePermission('users.manage'), (req, res) => {
  const { body } = parseBody(noteSchema, req.body);
  res.status(201).json({ ok: true, note: addNote(ctxOf(req), 'user', String(req.params.id), body) });
});

// ------------------------------ آگهی‌ها ------------------------------
moderationRouter.get('/items', requirePermission('items.view'), (req, res) => {
  res.json(listItems(q(req)));
});

const bulkSchema = z.object({
  action: z.enum(['remove', 'extend']),
  ids: z.array(z.string().min(1)).min(1, 'حداقل یک آگهی انتخاب کنید.').max(50, 'حداکثر ۵۰ آگهی در هر بار.'),
  reason: z.string().trim().min(5, 'دلیل الزامی است (حداقل ۵ نویسه).').max(300),
  days: z.number().int().min(1).max(7).optional(),
});

// مسیر ثابت «bulk» باید قبل از «:id» ثبت شود
moderationRouter.post('/items/bulk', requirePermission('items.moderate'), requireRecentAuth, (req, res) => {
  const body = parseBody(bulkSchema, req.body);
  res.json({ ok: true, ...bulkItems(ctxOf(req), body.action, body.ids, body.reason, body.days) });
});

moderationRouter.get('/items/:id', requirePermission('items.view'), (req, res) => {
  res.json(getItemDetail(String(req.params.id)));
});

moderationRouter.post('/items/:id/remove', requirePermission('items.moderate'), (req, res) => {
  const { reason } = parseBody(reasonSchema, req.body);
  removeItem(ctxOf(req), String(req.params.id), reason);
  res.json({ ok: true });
});

moderationRouter.post('/items/:id/restore', requirePermission('items.moderate'), (req, res) => {
  const { reason } = parseBody(reasonSchema, req.body);
  res.json({ ok: true, ...restoreItem(ctxOf(req), String(req.params.id), reason) });
});

const extendSchema = z.object({
  days: z.number().int().min(1, 'مدت تمدید ۱ تا ۷ روز است.').max(7, 'مدت تمدید ۱ تا ۷ روز است.'),
  reason: z.string().trim().min(5, 'دلیل الزامی است (حداقل ۵ نویسه).').max(300),
});

moderationRouter.post('/items/:id/extend', requirePermission('items.moderate'), (req, res) => {
  const body = parseBody(extendSchema, req.body);
  res.json({ ok: true, ...extendItem(ctxOf(req), String(req.params.id), body.days, body.reason) });
});

moderationRouter.post('/items/:id/notes', requirePermission('items.moderate'), (req, res) => {
  const { body } = parseBody(noteSchema, req.body);
  res.status(201).json({ ok: true, note: addNote(ctxOf(req), 'item', String(req.params.id), body) });
});

// ------------------------------ گزارش‌ها ------------------------------
moderationRouter.get('/reports', requirePermission('reports.view'), (req, res) => {
  res.json(listReports(q(req), req.admin!.id));
});

moderationRouter.get('/reports/assignees', requirePermission('reports.view'), (_req, res) => {
  res.json({
    ok: true,
    admins: listAdmins()
      .filter((a) => a.isActive && a.permissions.includes('reports.manage'))
      .map((a) => ({ id: a.id, username: a.username, displayName: a.displayName })),
  });
});

moderationRouter.get('/reports/:id', requirePermission('reports.view'), (req, res) => {
  res.json(getReportDetail(String(req.params.id)));
});

const reportActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start_review') }),
  z.object({ action: z.literal('needs_info') }),
  z.object({ action: z.literal('assign'), adminId: z.string().min(1) }),
  z.object({
    action: z.literal('resolve'),
    resolution: z.enum(['upheld', 'dismissed', 'closed']),
    note: z.string().trim().min(5, 'توضیح نتیجه الزامی است (حداقل ۵ نویسه).').max(400),
    removeItem: z.boolean().optional(),
    suspendUser: z.boolean().optional(),
  }),
]);

moderationRouter.post('/reports/:id/action', requirePermission('reports.manage'), (req, res) => {
  const body = parseBody(reportActionSchema, req.body);
  // اقدام روی آگهی یا حساب کاربر، عملیات حساس است و تأیید مجدد رمز می‌خواهد
  if (body.action === 'resolve' && (body.removeItem || body.suspendUser)) assertRecentAuth(req);
  applyReportAction(ctxOf(req), String(req.params.id), body);
  res.json({ ok: true });
});

moderationRouter.post('/reports/:id/notes', requirePermission('reports.manage'), (req, res) => {
  const { body } = parseBody(noteSchema, req.body);
  res.status(201).json({ ok: true, note: addNote(ctxOf(req), 'report', String(req.params.id), body) });
});
