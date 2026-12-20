import type { Request, Response } from 'express';
import { Router } from 'express';
import { logger } from '../lib/logger.js';
import { requireAuthorizedOrigin } from '../lib/requestOrigin.js';
import { resolveHouseholdAccess } from '../services/householdAccess.js';
import {
  acceptHouseholdInvitation,
  cancelHouseholdInvitation,
  createHouseholdInvitation,
  listHouseholdInvitationStatus,
  removeHouseholdCoParent
} from '../services/householdInvitations.js';
import {
  validateAcceptHouseholdInvitationInput,
  validateCreateHouseholdInvitationInput
} from '../validation/householdInvitation.js';

export const householdInvitationsRouter = Router();

interface OwnerHousehold {
  userId: string;
  householdId: string;
  householdName?: string;
}

function getAuthenticatedUserId(req: Request, res: Response): string | null {
  const userId = req.session.userId;
  if (!userId || !/^[a-f\d]{24}$/i.test(userId)) {
    res.status(401).json({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Authentication is required.'
      }
    });
    return null;
  }
  return userId;
}

function sendHouseholdNotFound(res: Response): null {
  res.status(404).json({
    error: {
      code: 'HOUSEHOLD_NOT_FOUND',
      message: 'No household is associated with this account.'
    }
  });
  return null;
}

function sendOwnerRequired(res: Response): null {
  res.status(403).json({
    error: {
      code: 'OWNER_REQUIRED',
      message: 'Only the household owner may manage co-parent access.'
    }
  });
  return null;
}

async function getOwnerHousehold(
  req: Request,
  res: Response
): Promise<OwnerHousehold | null> {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) return null;

  const access = await resolveHouseholdAccess(userId);
  if (!access) return sendHouseholdNotFound(res);
  if (access.role !== 'owner') return sendOwnerRequired(res);

  return {
    userId,
    householdId: access.household.id,
    householdName: access.household.name
  };
}

householdInvitationsRouter.post(
  '/api/households/invitations',
  requireAuthorizedOrigin,
  async (req, res) => {
    try {
      const owner = await getOwnerHousehold(req, res);
      if (!owner) return;

      const validation = validateCreateHouseholdInvitationInput(req.body);
      if (!validation.success) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invitation details are invalid.',
            details: validation.errors
          }
        });
      }

      const result = await createHouseholdInvitation(
        owner.userId,
        owner.householdId,
        validation.value.email,
        owner.householdName
      );
      if (result.status === 'self-invitation') {
        return res.status(400).json({
          error: {
            code: 'SELF_INVITATION_NOT_ALLOWED',
            message:
              "You cannot invite yourself. Please enter another parent's email address."
          }
        });
      }
      if (result.status === 'conflict') {
        return res.status(409).json({
          error: {
            code: 'HOUSEHOLD_INVITATION_CONFLICT',
            message:
              'This household or account already has an active household invitation or membership.'
          }
        });
      }
      if (result.status === 'email-failed') {
        return res.status(503).json({
          error: {
            code: 'INVITATION_EMAIL_UNAVAILABLE',
            message: 'The invitation email could not be sent.'
          }
        });
      }

      return res.status(201).json({
        data: { invitation: result.invitation }
      });
    } catch {
      logger.error('Household invitation creation failed');
      return res.status(500).json({
        error: {
          code: 'HOUSEHOLD_INVITATION_FAILED',
          message: 'The household invitation could not be created.'
        }
      });
    }
  }
);

householdInvitationsRouter.get(
  '/api/households/invitations',
  async (req, res) => {
    try {
      const owner = await getOwnerHousehold(req, res);
      if (!owner) return;

      const status = await listHouseholdInvitationStatus(owner.householdId);
      return res.status(200).json({ data: status });
    } catch {
      logger.error('Household invitation status request failed');
      return res.status(500).json({
        error: {
          code: 'HOUSEHOLD_INVITATIONS_LOOKUP_FAILED',
          message: 'Household invitation status could not be retrieved.'
        }
      });
    }
  }
);

householdInvitationsRouter.post(
  '/api/household-invitations/accept',
  requireAuthorizedOrigin,
  async (req, res) => {
    const userId = getAuthenticatedUserId(req, res);
    if (!userId) return;

    const validation = validateAcceptHouseholdInvitationInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invitation token is invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const result = await acceptHouseholdInvitation(
        userId,
        validation.value.token
      );
      if (result.status === 'invalid-token') {
        return res.status(400).json({
          error: {
            code: 'INVALID_INVITATION_TOKEN',
            message:
              'This household invitation is invalid, expired, cancelled, or already used.'
          }
        });
      }
      if (result.status === 'email-not-verified') {
        return res.status(403).json({
          error: {
            code: 'EMAIL_NOT_VERIFIED',
            message: 'Verify your ParentSOS email address before accepting.'
          }
        });
      }
      if (result.status === 'email-mismatch') {
        return res.status(403).json({
          error: {
            code: 'INVITATION_EMAIL_MISMATCH',
            message: 'Sign in with the email address that received this invitation.'
          }
        });
      }
      if (result.status === 'membership-conflict') {
        return res.status(409).json({
          error: {
            code: 'HOUSEHOLD_MEMBERSHIP_CONFLICT',
            message: 'This account or household already belongs to another adult.'
          }
        });
      }

      return res.status(200).json({
        message: 'Household invitation accepted.',
        data: { accepted: true }
      });
    } catch {
      logger.error('Household invitation acceptance failed');
      return res.status(500).json({
        error: {
          code: 'HOUSEHOLD_INVITATION_ACCEPTANCE_FAILED',
          message: 'The household invitation could not be accepted.'
        }
      });
    }
  }
);

householdInvitationsRouter.delete(
  '/api/households/invitations/:id',
  requireAuthorizedOrigin,
  async (req, res) => {
    try {
      const owner = await getOwnerHousehold(req, res);
      if (!owner) return;
      if (typeof req.params.id !== 'string') {
        return res.status(404).json({
          error: {
            code: 'HOUSEHOLD_INVITATION_NOT_FOUND',
            message: 'The invitation could not be found.'
          }
        });
      }

      const result = await cancelHouseholdInvitation(
        owner.householdId,
        req.params.id
      );
      if (result.status === 'not-found') {
        return res.status(404).json({
          error: {
            code: 'HOUSEHOLD_INVITATION_NOT_FOUND',
            message: 'The invitation could not be found.'
          }
        });
      }
      if (result.status === 'not-pending') {
        return res.status(409).json({
          error: {
            code: 'INVITATION_NOT_PENDING',
            message: 'Only a pending invitation can be cancelled.'
          }
        });
      }
      return res.status(204).end();
    } catch {
      logger.error('Household invitation cancellation failed');
      return res.status(500).json({
        error: {
          code: 'HOUSEHOLD_INVITATION_CANCELLATION_FAILED',
          message: 'The invitation could not be cancelled.'
        }
      });
    }
  }
);

householdInvitationsRouter.delete(
  '/api/households/co-parent',
  requireAuthorizedOrigin,
  async (req, res) => {
    try {
      const owner = await getOwnerHousehold(req, res);
      if (!owner) return;

      const removed = await removeHouseholdCoParent(owner.householdId);
      if (!removed) {
        return res.status(404).json({
          error: {
            code: 'COPARENT_NOT_FOUND',
            message: 'No co-parent is currently connected to this household.'
          }
        });
      }
      return res.status(204).end();
    } catch {
      logger.error('Household co-parent removal failed');
      return res.status(500).json({
        error: {
          code: 'COPARENT_REMOVAL_FAILED',
          message: 'The co-parent could not be removed.'
        }
      });
    }
  }
);
