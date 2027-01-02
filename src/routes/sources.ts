import { Router, type ErrorRequestHandler, type Response } from 'express';
import { logger } from '../lib/logger.js';
import { requireAuthorizedOrigin } from '../lib/requestOrigin.js';
import { resolveHouseholdAccess } from '../services/householdAccess.js';
import { createManualSource, getSource, listSources } from '../services/sources.js';
import { validateManualSource, validateSourcePage } from '../validation/source.js';
import { contentApproval, gmailContent } from './gmailContent.js';
import { downloadAttachment, uploadSource } from './sourceFiles.js';

export const sourcesRouter = Router();

function householdMissing(res: Response) {
  return res.status(404).json({
    error: { code: 'HOUSEHOLD_NOT_FOUND', message: 'No household is associated with this account.' }
  });
}

function invalidInput(res: Response, details: Record<string, string>) {
  return res.status(400).json({
    error: { code: 'VALIDATION_ERROR', message: 'Invalid source request.', details }
  });
}

sourcesRouter.use(requireAuthorizedOrigin, async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const userId = req.session.userId;
  if (!userId || !/^[a-f\d]{24}$/i.test(userId)) {
    return res.status(401).json({
      error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' }
    });
  }
  const access = await resolveHouseholdAccess(userId);
  if (!access) return householdMissing(res);
  if (access.role !== 'owner') {
    return res.status(403).json({
      error: { code: 'HOUSEHOLD_OWNER_REQUIRED', message: 'Only the household owner can access sources.' }
    });
  }
  res.locals.sourceAccess = { householdId: access.household.id, userId };
  next();
});

sourcesRouter.post('/upload', uploadSource);
sourcesRouter.post('/:id/content-approval', contentApproval);
sourcesRouter.get('/:id/content', gmailContent);
sourcesRouter.get('/:id/attachments/:attachmentId/download', (req, res) =>
  req.params.attachmentId.startsWith('g_') ? gmailContent(req, res) : downloadAttachment(req, res));

sourcesRouter.post('/', async (req, res) => {
  const validation = validateManualSource(req.body);
  if (!validation.success) return invalidInput(res, validation.errors);

  const { householdId, userId } = res.locals.sourceAccess;
  const result = await createManualSource(householdId, userId, validation.value);
  if (result.status === 'household-missing') return householdMissing(res);
  if (result.status === 'duplicate') {
    return res.status(409).json({
      error: { code: 'SOURCE_DUPLICATE', message: 'This source already exists.' }
    });
  }
  return res.status(201).json({ data: { source: result.source } });
});

sourcesRouter.get('/', async (req, res) => {
  const page = validateSourcePage(req.query);
  if (!page.success) return invalidInput(res, page.errors);
  const data = await listSources(res.locals.sourceAccess.householdId, page.value, res.locals.sourceAccess.userId);
  return res.status(200).json({ data });
});

sourcesRouter.get('/:id', async (req, res) => {
  const source = await getSource(res.locals.sourceAccess.householdId, req.params.id, res.locals.sourceAccess.userId);
  if (!source) {
    return res.status(404).json({
      error: { code: 'SOURCE_NOT_FOUND', message: 'The source could not be found.' }
    });
  }
  return res.status(200).json({ data: { source } });
});

const sourceError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof URIError) return invalidInput(res, { id: 'Invalid source ID.' });
  // Driver errors may include source text or duplicate keys.
  logger.error('Source request failed');
  return res.status(500).json({
    error: { code: 'SOURCE_REQUEST_FAILED', message: 'The source request failed.' }
  });
};

sourcesRouter.use(sourceError);
