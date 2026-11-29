import type { Request, Response } from 'express';
import { Router } from 'express';
import { logger } from '../lib/logger.js';
import { resolveHouseholdAccess } from '../services/householdAccess.js';
import {
  createFamilyMember,
  deleteFamilyMember,
  getFamilyMember,
  listFamilyMembers,
  updateFamilyMember
} from '../services/familyMembers.js';
import {
  validateCreateFamilyMemberInput,
  validateUpdateFamilyMemberInput
} from '../validation/familyMember.js';

export const familyMembersRouter = Router();

function sendUnauthorized(res: Response): null {
  res.status(401).json({
    error: {
      code: 'UNAUTHENTICATED',
      message: 'Authentication is required.'
    }
  });
  return null;
}

function sendHouseholdNotFound(res: Response): null {
  res.status(404).json({
    error: {
      code: 'HOUSEHOLD_NOT_FOUND',
      message: 'Create a household before managing family members.'
    }
  });
  return null;
}

function sendMemberNotFound(res: Response): null {
  res.status(404).json({
    error: {
      code: 'FAMILY_MEMBER_NOT_FOUND',
      message: 'The family member could not be found.'
    }
  });
  return null;
}

async function resolveCurrentHouseholdId(
  req: Request,
  res: Response
): Promise<string | null> {
  const userId = req.session.userId;
  if (!userId || !/^[a-f\d]{24}$/i.test(userId)) {
    return sendUnauthorized(res);
  }

  const access = await resolveHouseholdAccess(userId);
  if (!access) return sendHouseholdNotFound(res);
  return access.household.id;
}

function isValidMemberId(memberId: string): boolean {
  return /^[a-f\d]{24}$/i.test(memberId);
}

familyMembersRouter.post('/api/family-members', async (req, res) => {
  try {
    const householdId = await resolveCurrentHouseholdId(req, res);
    if (!householdId) return;

    const validation = validateCreateFamilyMemberInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Family member details are invalid.',
          details: validation.errors
        }
      });
    }

    const familyMember = await createFamilyMember(
      householdId,
      validation.value
    );
    return res.status(201).json({ data: { familyMember } });
  } catch {
    logger.error('Family member creation failed');
    return res.status(500).json({
      error: {
        code: 'FAMILY_MEMBER_CREATION_FAILED',
        message: 'The family member could not be created.'
      }
    });
  }
});

familyMembersRouter.get('/api/family-members', async (req, res) => {
  try {
    const householdId = await resolveCurrentHouseholdId(req, res);
    if (!householdId) return;

    const familyMembers = await listFamilyMembers(householdId);
    return res.status(200).json({ data: { familyMembers } });
  } catch {
    logger.error('Family member list request failed');
    return res.status(500).json({
      error: {
        code: 'FAMILY_MEMBERS_LIST_FAILED',
        message: 'Family members could not be retrieved.'
      }
    });
  }
});

familyMembersRouter.get('/api/family-members/:id', async (req, res) => {
  try {
    const householdId = await resolveCurrentHouseholdId(req, res);
    if (!householdId) return;
    if (!isValidMemberId(req.params.id)) return sendMemberNotFound(res);

    const familyMember = await getFamilyMember(householdId, req.params.id);
    if (!familyMember) return sendMemberNotFound(res);
    return res.status(200).json({ data: { familyMember } });
  } catch {
    logger.error('Family member lookup failed');
    return res.status(500).json({
      error: {
        code: 'FAMILY_MEMBER_LOOKUP_FAILED',
        message: 'The family member could not be retrieved.'
      }
    });
  }
});

familyMembersRouter.patch('/api/family-members/:id', async (req, res) => {
  try {
    const householdId = await resolveCurrentHouseholdId(req, res);
    if (!householdId) return;
    if (!isValidMemberId(req.params.id)) return sendMemberNotFound(res);

    const validation = validateUpdateFamilyMemberInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Family member updates are invalid.',
          details: validation.errors
        }
      });
    }

    const familyMember = await updateFamilyMember(
      householdId,
      req.params.id,
      validation.value
    );
    if (!familyMember) return sendMemberNotFound(res);
    return res.status(200).json({ data: { familyMember } });
  } catch {
    logger.error('Family member update failed');
    return res.status(500).json({
      error: {
        code: 'FAMILY_MEMBER_UPDATE_FAILED',
        message: 'The family member could not be updated.'
      }
    });
  }
});

familyMembersRouter.delete('/api/family-members/:id', async (req, res) => {
  try {
    const householdId = await resolveCurrentHouseholdId(req, res);
    if (!householdId) return;
    if (!isValidMemberId(req.params.id)) return sendMemberNotFound(res);

    const deleted = await deleteFamilyMember(householdId, req.params.id);
    if (!deleted) return sendMemberNotFound(res);
    return res.status(204).end();
  } catch {
    logger.error('Family member deletion failed');
    return res.status(500).json({
      error: {
        code: 'FAMILY_MEMBER_DELETION_FAILED',
        message: 'The family member could not be deleted.'
      }
    });
  }
});
