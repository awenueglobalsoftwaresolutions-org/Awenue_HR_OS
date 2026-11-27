import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { notify } from '../../shared/notifications/notification.service.js';
import { approverUserIds } from '../../shared/approvals/approvers.js';
import * as documents from '../documents/document.service.js';
import { todayUTC } from '../leave/leave.dates.js';
import { expenseDateError, MAX_MINOR_UNITS, missingReceiptItems, totalMinor } from './expense.logic.js';

const can = (user, permission) => user.permissions.includes(permission);
const CLAIM_INCLUDE = {
  employee: { select: { id: true, userId: true, managerId: true, employeeCode: true, firstName: true, lastName: true } },
  items: {
    include: { category: true },
    orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
  },
};
const RECEIPT_SELECT = { id: true, title: true, fileName: true, mimeType: true, sizeBytes: true };

async function myEmployee(user) {
  const employee = await prisma.employee.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true, userId: true, managerId: true, firstName: true, lastName: true, isActive: true },
  });
  if (!employee) throw new HttpError(400, 'Your account is not linked to an employee record');
  return employee;
}

function assertExpenseDate(expenseDate) {
  const issue = expenseDateError(expenseDate, todayUTC());
  if (issue) throw new HttpError(400, issue);
}

function assertTotal(total) {
  if (!Number.isSafeInteger(total) || total > MAX_MINOR_UNITS) {
    throw new HttpError(400, 'The claim total exceeds the supported amount');
  }
}

async function recalculateTotal(tx, claimId) {
  const result = await tx.expenseItem.aggregate({ where: { claimId }, _sum: { amountMinor: true } });
  const total = result._sum.amountMinor ?? 0;
  assertTotal(total);
  await tx.expenseClaim.update({ where: { id: claimId }, data: { totalMinor: total } });
  return total;
}

async function lockDraft(tx, claimId, employeeId) {
  const locked = await tx.expenseClaim.updateMany({
    where: { id: claimId, employeeId, status: 'DRAFT' },
    data: { updatedAt: new Date() },
  });
  if (!locked.count) throw new HttpError(409, 'Only draft claims can be changed');
}

async function receiptMap(claims) {
  const ids = [...new Set(claims.flatMap((claim) => claim.items.map((item) => item.receiptDocumentId).filter(Boolean)))];
  if (!ids.length) return new Map();
  const rows = await prisma.document.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: RECEIPT_SELECT,
  });
  return new Map(rows.map((document) => [document.id, document]));
}

function presentClaim(claim, receipts, user, viewerEmployeeId) {
  const { userId, managerId, ...employee } = claim.employee;
  const isOwner = userId === user.id;
  return {
    ...claim,
    employee,
    isOwner,
    canEdit: isOwner && claim.status === 'DRAFT',
    canSubmit: isOwner && claim.status === 'DRAFT',
    canCancel: isOwner && ['DRAFT', 'SUBMITTED'].includes(claim.status),
    canRevise: isOwner && claim.status === 'REJECTED',
    canDecide: claim.status === 'SUBMITTED' && !isOwner && (can(user, 'expenses.manage') || (can(user, 'expenses.approve') && managerId === viewerEmployeeId)),
    canPay: can(user, 'expenses.manage') && claim.status === 'APPROVED',
    items: claim.items.map((item) => ({
      ...item,
      receipt: item.receiptDocumentId ? (receipts.get(item.receiptDocumentId) ?? null) : null,
    })),
  };
}

async function presentClaims(claims, user) {
  const receipts = await receiptMap(claims);
  const viewerEmployee = can(user, 'expenses.approve')
    ? await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } })
    : null;
  return claims.map((claim) => presentClaim(claim, receipts, user, viewerEmployee?.id));
}

async function findClaim(id) {
  return prisma.expenseClaim.findUnique({ where: { id }, include: CLAIM_INCLUDE });
}

async function getClaimForUser(id, user) {
  const claim = await findClaim(id);
  if (!claim) throw new HttpError(404, 'Expense claim not found');
  if (claim.employee.userId === user.id || can(user, 'expenses.manage')) return claim;
  if (can(user, 'expenses.approve')) {
    const employee = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
    if (employee && claim.employee.managerId === employee.id) return claim;
  }
  throw new HttpError(404, 'Expense claim not found');
}

async function getOwnedDraft(id, user) {
  const claim = await findClaim(id);
  if (!claim || claim.employee.userId !== user.id) throw new HttpError(404, 'Expense claim not found');
  if (claim.status !== 'DRAFT') throw new HttpError(409, 'Only draft claims can be changed');
  return claim;
}

async function requireActiveCategory(categoryId, tx = prisma) {
  const category = await tx.expenseCategory.findFirst({ where: { id: categoryId, isActive: true } });
  if (!category) throw new HttpError(400, 'Expense category not found or inactive');
  return category;
}

export async function listCategories(user) {
  return prisma.expenseCategory.findMany({
    where: can(user, 'expenses.manage') ? {} : { isActive: true },
    orderBy: { name: 'asc' },
  });
}

export async function createCategory(data, user, ip) {
  const row = await prisma.expenseCategory.create({ data });
  await audit({ actorId: user.id, action: 'EXPENSE_CATEGORY_CREATE', entity: 'ExpenseCategory', entityId: row.id, after: data, ip });
  return row;
}

export async function updateCategory(id, data, user, ip) {
  const before = await prisma.expenseCategory.findUnique({ where: { id } });
  if (!before) throw new HttpError(404, 'Expense category not found');
  const row = await prisma.expenseCategory.update({ where: { id }, data });
  await audit({
    actorId: user.id,
    action: 'EXPENSE_CATEGORY_UPDATE',
    entity: 'ExpenseCategory',
    entityId: id,
    before: Object.fromEntries(Object.keys(data).map((key) => [key, before[key]])),
    after: data,
    ip,
  });
  return row;
}

export async function listClaims(query, user) {
  const where = {};
  if (query.scope === 'mine') {
    where.employeeId = (await myEmployee(user)).id;
  } else if (query.scope === 'team') {
    if (!can(user, 'expenses.approve')) throw new HttpError(403, 'Forbidden');
    const employee = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
    where.employee = { managerId: employee?.id ?? '__no_employee__' };
  } else if (query.scope === 'all') {
    if (!can(user, 'expenses.manage')) throw new HttpError(403, 'Forbidden');
  }
  if (query.status) where.status = query.status;
  const [claims, total] = await Promise.all([
    prisma.expenseClaim.findMany({
      where,
      include: CLAIM_INCLUDE,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.expenseClaim.count({ where }),
  ]);
  return { items: await presentClaims(claims, user), total, page: query.page, limit: query.limit };
}

export async function getClaim(id, user) {
  const claim = await getClaimForUser(id, user);
  const receipts = await receiptMap([claim]);
  const viewerEmployee = can(user, 'expenses.approve')
    ? await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } })
    : null;
  return presentClaim(claim, receipts, user, viewerEmployee?.id);
}

export async function createClaim(data, user, ip) {
  const employee = await myEmployee(user);
  if (!employee.isActive) throw new HttpError(403, 'Inactive employees cannot submit expense claims');
  const claim = await prisma.$transaction(async (tx) => {
    const counter = await tx.counter.upsert({
      where: { key: 'expense-claim' },
      update: { value: { increment: 1 } },
      create: { key: 'expense-claim', value: 1 },
    });
    const claimNo = `EXP-${String(counter.value).padStart(6, '0')}`;
    return tx.expenseClaim.create({ data: { ...data, employeeId: employee.id, claimNo }, include: CLAIM_INCLUDE });
  });
  await audit({ actorId: user.id, action: 'EXPENSE_CLAIM_CREATE', entity: 'ExpenseClaim', entityId: claim.id, after: { claimNo: claim.claimNo, title: claim.title }, ip });
  return getClaim(claim.id, user);
}

export async function updateClaim(id, data, user, ip) {
  await getOwnedDraft(id, user);
  const updated = await prisma.expenseClaim.updateMany({
    where: { id, status: 'DRAFT', employee: { userId: user.id } },
    data: { ...data, updatedAt: new Date() },
  });
  if (!updated.count) throw new HttpError(409, 'Only draft claims can be changed');
  await audit({ actorId: user.id, action: 'EXPENSE_CLAIM_UPDATE', entity: 'ExpenseClaim', entityId: id, after: data, ip });
  return getClaim(id, user);
}

export async function addItem(claimId, data, user, ip) {
  const claim = await getOwnedDraft(claimId, user);
  assertExpenseDate(data.expenseDate);
  const category = await requireActiveCategory(data.categoryId);
  if (category.maxAmountMinor !== null && data.amountMinor > category.maxAmountMinor) {
    throw new HttpError(400, `This category has a per-item limit of ${category.maxAmountMinor} paise`);
  }
  const item = await prisma.$transaction(async (tx) => {
    await lockDraft(tx, claimId, claim.employeeId);
    const freshCategory = await requireActiveCategory(data.categoryId, tx);
    if (freshCategory.maxAmountMinor !== null && data.amountMinor > freshCategory.maxAmountMinor) {
      throw new HttpError(400, `This category has a per-item limit of ${freshCategory.maxAmountMinor} paise`);
    }
    const row = await tx.expenseItem.create({ data: { ...data, claimId } });
    await recalculateTotal(tx, claimId);
    return row;
  });
  await audit({ actorId: user.id, action: 'EXPENSE_ITEM_ADD', entity: 'ExpenseItem', entityId: item.id, after: { claimId, ...data }, ip });
  return getClaim(claimId, user);
}

export async function updateItem(claimId, itemId, data, user, ip) {
  const claim = await getOwnedDraft(claimId, user);
  if (data.expenseDate) assertExpenseDate(data.expenseDate);
  const currentItem = await prisma.expenseItem.findFirst({ where: { id: itemId, claimId } });
  if (!currentItem) throw new HttpError(404, 'Expense item not found');
  const category = data.categoryId
    ? await requireActiveCategory(data.categoryId)
    : await prisma.expenseCategory.findUnique({ where: { id: currentItem.categoryId } });
  if (!category) throw new HttpError(400, 'Expense category not found');
  if (category.maxAmountMinor !== null && (data.amountMinor ?? currentItem.amountMinor) > category.maxAmountMinor) {
    throw new HttpError(400, `This category has a per-item limit of ${category.maxAmountMinor} paise`);
  }
  await prisma.$transaction(async (tx) => {
    await lockDraft(tx, claimId, claim.employeeId);
    const existing = await tx.expenseItem.findFirst({ where: { id: itemId, claimId } });
    if (!existing) throw new HttpError(404, 'Expense item not found');
    const updatedCategory = data.categoryId
      ? await requireActiveCategory(data.categoryId, tx)
      : await tx.expenseCategory.findUnique({ where: { id: existing.categoryId } });
    if (!updatedCategory) throw new HttpError(400, 'Expense category not found');
    if (updatedCategory.maxAmountMinor !== null && (data.amountMinor ?? existing.amountMinor) > updatedCategory.maxAmountMinor) {
      throw new HttpError(400, `This category has a per-item limit of ${updatedCategory.maxAmountMinor} paise`);
    }
    await tx.expenseItem.update({ where: { id: itemId }, data });
    await recalculateTotal(tx, claimId);
  });
  await audit({ actorId: user.id, action: 'EXPENSE_ITEM_UPDATE', entity: 'ExpenseItem', entityId: itemId, after: data, ip });
  return getClaim(claimId, user);
}

async function removeReceiptDocument(tx, documentId, employeeId) {
  if (!documentId) return false;
  const result = await tx.document.updateMany({
    where: { id: documentId, employeeId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  return result.count > 0;
}

export async function removeItem(claimId, itemId, user, ip) {
  const claim = await getOwnedDraft(claimId, user);
  let removedDocumentId = null;
  await prisma.$transaction(async (tx) => {
    await lockDraft(tx, claimId, claim.employeeId);
    const item = await tx.expenseItem.findFirst({ where: { id: itemId, claimId } });
    if (!item) throw new HttpError(404, 'Expense item not found');
    if (await removeReceiptDocument(tx, item.receiptDocumentId, claim.employeeId)) removedDocumentId = item.receiptDocumentId;
    await tx.expenseItem.delete({ where: { id: itemId } });
    await recalculateTotal(tx, claimId);
  });
  if (removedDocumentId) await audit({ actorId: user.id, action: 'DOCUMENT_DELETE', entity: 'Document', entityId: removedDocumentId, before: { expenseItemId: itemId }, ip });
  await audit({ actorId: user.id, action: 'EXPENSE_ITEM_REMOVE', entity: 'ExpenseItem', entityId: itemId, after: { claimId }, ip });
  return getClaim(claimId, user);
}

export async function uploadReceipt(claimId, itemId, fileName, buffer, user, ip) {
  const claim = await getOwnedDraft(claimId, user);
  if (!claim.items.some((row) => row.id === itemId)) throw new HttpError(404, 'Expense item not found');
  const document = await documents.upload({
    fileName,
    title: `Receipt · ${claim.claimNo}`,
    category: 'OTHER',
    employeeId: claim.employeeId,
  }, buffer, user, ip);

  let replacedDocumentId = null;
  try {
    await prisma.$transaction(async (tx) => {
      await lockDraft(tx, claimId, claim.employeeId);
      const current = await tx.expenseItem.findFirst({ where: { id: itemId, claimId } });
      if (!current) throw new HttpError(404, 'Expense item not found');
      replacedDocumentId = current.receiptDocumentId;
      await tx.expenseItem.update({ where: { id: itemId }, data: { receiptDocumentId: document.id } });
    });
  } catch (error) {
    try {
      await documents.remove(document.id, user, ip);
    } catch (cleanupError) {
      console.error('Could not clean up an unlinked expense receipt:', cleanupError);
    }
    throw error;
  }
  if (replacedDocumentId) await documents.remove(replacedDocumentId, user, ip);
  await audit({ actorId: user.id, action: 'EXPENSE_RECEIPT_REPLACE', entity: 'ExpenseItem', entityId: itemId, after: { documentId: document.id }, ip });
  return getClaim(claimId, user);
}

export async function removeReceipt(claimId, itemId, user, ip) {
  const claim = await getOwnedDraft(claimId, user);
  let documentId = null;
  let removedDocument = false;
  await prisma.$transaction(async (tx) => {
    await lockDraft(tx, claimId, claim.employeeId);
    const item = await tx.expenseItem.findFirst({ where: { id: itemId, claimId } });
    if (!item) throw new HttpError(404, 'Expense item not found');
    documentId = item.receiptDocumentId;
    await tx.expenseItem.update({ where: { id: itemId }, data: { receiptDocumentId: null } });
    removedDocument = await removeReceiptDocument(tx, documentId, claim.employeeId);
  });
  if (removedDocument) await audit({ actorId: user.id, action: 'DOCUMENT_DELETE', entity: 'Document', entityId: documentId, before: { expenseItemId: itemId }, ip });
  await audit({ actorId: user.id, action: 'EXPENSE_RECEIPT_REMOVE', entity: 'ExpenseItem', entityId: itemId, ip });
  return getClaim(claimId, user);
}

export async function downloadReceipt(claimId, itemId, user, ip) {
  const claim = await getClaimForUser(claimId, user);
  const item = claim.items.find((row) => row.id === itemId);
  if (!item?.receiptDocumentId) throw new HttpError(404, 'Receipt not found');
  return documents.downloadLinkedExpenseReceipt(item.receiptDocumentId, claim.employeeId, user, ip);
}

export async function submitClaim(id, user, ip) {
  const draft = await getOwnedDraft(id, user);
  const now = new Date();
  const claim = await prisma.$transaction(async (tx) => {
    await lockDraft(tx, id, draft.employeeId);
    const current = await tx.expenseClaim.findUnique({ where: { id }, include: CLAIM_INCLUDE });
    if (!current) throw new HttpError(404, 'Expense claim not found');
    if (!current.items.length) throw new HttpError(400, 'Add at least one expense before submitting');
    const dateIssue = current.items.map((item) => expenseDateError(item.expenseDate, todayUTC())).find(Boolean);
    if (dateIssue) throw new HttpError(400, dateIssue);
    const receiptIds = current.items.map((item) => item.receiptDocumentId).filter(Boolean);
    const activeReceipts = receiptIds.length
      ? new Set((await tx.document.findMany({
        where: { id: { in: receiptIds }, employeeId: current.employeeId, deletedAt: null },
        select: { id: true },
      })).map((row) => row.id))
      : new Set();
    const missing = missingReceiptItems(current.items.map((item) => ({
      ...item,
      receiptAvailable: item.receiptDocumentId ? activeReceipts.has(item.receiptDocumentId) : false,
    })));
    if (missing.length) throw new HttpError(400, `${missing.length} expense item(s) require a receipt`);

    const updated = await tx.expenseClaim.updateMany({
      where: { id, employeeId: current.employeeId, status: 'DRAFT' },
      data: { status: 'SUBMITTED', submittedAt: now, decidedAt: null, decidedById: null, decisionNote: null, updatedAt: now },
    });
    if (!updated.count) throw new HttpError(409, 'Only draft claims can be submitted');
    return current;
  });
  await audit({ actorId: user.id, action: 'EXPENSE_CLAIM_SUBMIT', entity: 'ExpenseClaim', entityId: id, after: { totalMinor: claim.totalMinor }, ip });
  const approvers = await approverUserIds(claim.employee, 'expenses.manage');
  await notify(approvers, { title: 'Expense claim awaiting approval', body: `${claim.employee.firstName} ${claim.employee.lastName} submitted ${claim.claimNo}.`, link: '/expenses' });
  return getClaim(id, user);
}

export async function cancelClaim(id, user, ip) {
  const claim = await findClaim(id);
  if (!claim || claim.employee.userId !== user.id) throw new HttpError(404, 'Expense claim not found');
  if (!['DRAFT', 'SUBMITTED'].includes(claim.status)) throw new HttpError(409, `This claim cannot be cancelled while ${claim.status.toLowerCase()}`);
  const updated = await prisma.expenseClaim.updateMany({
    where: { id, employeeId: claim.employeeId, status: claim.status },
    data: { status: 'CANCELLED', updatedAt: new Date() },
  });
  if (!updated.count) throw new HttpError(409, 'This claim has already changed');
  await audit({ actorId: user.id, action: 'EXPENSE_CLAIM_CANCEL', entity: 'ExpenseClaim', entityId: id, before: { status: claim.status }, ip });
  if (claim.status === 'SUBMITTED') {
    await notify(await approverUserIds(claim.employee, 'expenses.manage'), { title: 'Expense claim withdrawn', body: `${claim.employee.firstName} ${claim.employee.lastName} withdrew ${claim.claimNo}.`, link: '/expenses' });
  }
  return getClaim(id, user);
}

export async function reviseClaim(id, user, ip) {
  const claim = await findClaim(id);
  if (!claim || claim.employee.userId !== user.id) throw new HttpError(404, 'Expense claim not found');
  if (claim.status !== 'REJECTED') throw new HttpError(409, 'Only rejected claims can be revised');
  const updated = await prisma.expenseClaim.updateMany({
    where: { id, employeeId: claim.employeeId, status: 'REJECTED' },
    data: { status: 'DRAFT', decidedAt: null, decidedById: null, decisionNote: null, submittedAt: null, updatedAt: new Date() },
  });
  if (!updated.count) throw new HttpError(409, 'This claim has already changed');
  await audit({ actorId: user.id, action: 'EXPENSE_CLAIM_REVISE', entity: 'ExpenseClaim', entityId: id, before: { status: 'REJECTED' }, after: { status: 'DRAFT' }, ip });
  return getClaim(id, user);
}

export async function decideClaim(id, action, note, user, ip) {
  const claim = await findClaim(id);
  if (!claim) throw new HttpError(404, 'Expense claim not found');
  if (claim.status !== 'SUBMITTED') throw new HttpError(409, `This claim is already ${claim.status.toLowerCase()}`);
  if (claim.employee.userId === user.id) throw new HttpError(403, 'You cannot decide your own expense claim');
  if (!can(user, 'expenses.manage')) {
    const manager = can(user, 'expenses.approve')
      ? await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } })
      : null;
    if (!manager || claim.employee.managerId !== manager.id) throw new HttpError(403, 'Only the reporting manager or HR can decide this claim');
  }
  const now = new Date();
  const updated = await prisma.expenseClaim.updateMany({
    where: { id, status: 'SUBMITTED' },
    data: { status: action, decidedAt: now, decidedById: user.id, decisionNote: note ?? null, updatedAt: now },
  });
  if (!updated.count) throw new HttpError(409, 'This claim has already been decided');
  await audit({
    actorId: user.id,
    action: action === 'APPROVED' ? 'EXPENSE_CLAIM_APPROVE' : 'EXPENSE_CLAIM_REJECT',
    entity: 'ExpenseClaim',
    entityId: id,
    after: { note: note ?? null, totalMinor: claim.totalMinor },
    ip,
  });
  await notify([claim.employee.userId], {
    title: `Expense claim ${action === 'APPROVED' ? 'approved' : 'rejected'}`,
    body: `${claim.claimNo} was ${action.toLowerCase()}.${note ? ` ${note}` : ''}`,
    link: '/expenses',
  });
  return getClaim(id, user);
}

export async function markPaid(id, paymentRef, user, ip) {
  const claim = await prisma.expenseClaim.findUnique({ where: { id }, include: CLAIM_INCLUDE });
  if (!claim) throw new HttpError(404, 'Expense claim not found');
  if (claim.status !== 'APPROVED') throw new HttpError(409, 'Only approved claims can be marked paid');
  const now = new Date();
  const updated = await prisma.expenseClaim.updateMany({
    where: { id, status: 'APPROVED' },
    data: { status: 'PAID', paidAt: now, paidById: user.id, paymentRef, updatedAt: now },
  });
  if (!updated.count) throw new HttpError(409, 'This claim has already changed');
  await audit({ actorId: user.id, action: 'EXPENSE_CLAIM_PAID', entity: 'ExpenseClaim', entityId: id, after: { paymentRef, totalMinor: claim.totalMinor }, ip });
  await notify([claim.employee.userId], { title: 'Expense claim paid', body: `${claim.claimNo} was paid. Reference: ${paymentRef}`, link: '/expenses' });
  return getClaim(id, user);
}
