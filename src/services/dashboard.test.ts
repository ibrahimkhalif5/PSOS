import { describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import type { DashboardDependencies } from './dashboard.js';
import { getDashboardForUser } from './dashboard.js';

const ownerId = '65f1a4b2c3d4e5f678901234';
const coParentId = '65f1a4b2c3d4e5f678901235';
const householdId = '65f1a4b2c3d4e5f678901236';
const now = new Date('2026-11-23T12:00:00.000Z');

function user(userId = ownerId) {
  return {
    _id: new Types.ObjectId(userId),
    firstName: userId === ownerId ? 'Maya' : 'Alex',
    lastName: 'Chen',
    email: userId === ownerId ? 'maya@example.test' : 'alex@example.test',
    emailVerifiedAt: new Date('2026-11-20T12:00:00.000Z'),
    registrationMethod: 'email_password' as const
  };
}

function householdAccess(role: 'owner' | 'coparent' = 'owner') {
  return {
    household: {
      id: householdId,
      name: 'Chen Household',
      cityProvince: 'Toronto, Ontario',
      postalCode: 'M1L 0C4',
      createdAt: new Date('2026-11-01T12:00:00.000Z'),
      updatedAt: new Date('2026-11-01T12:00:00.000Z')
    },
    role
  };
}

function makeDependencies(
  overrides: Partial<DashboardDependencies> = {}
): DashboardDependencies {
  return {
    findUser: vi.fn(async () => user()),
    resolveHouseholdAccess: vi.fn(async () => householdAccess()),
    countFamilyMembers: vi.fn(async () => 2),
    findGmailConnections: vi.fn(async () => [
      {
        _id: new Types.ObjectId(),
        status: 'connected' as const,
        senderEmails: ['office@school.example'],
        labelIds: ['INBOX']
      }
    ]),
    findCalendarConnections: vi.fn(async () => [
      {
        _id: new Types.ObjectId(),
        status: 'connected' as const,
        selectedCalendarIds: ['primary']
      }
    ]),
    findSummaryPreferences: vi.fn(async () => ({
      frequency: 'weekly' as const,
      deliveryTime: '18:00',
      timeZone: 'America/Toronto',
      weeklyDay: 'sunday' as const,
      enabled: true
    })),
    findOwnerCoParentStatus: vi.fn(async () => ({
      membershipStatus: 'accepted' as const,
      latestInvitation: {
        id: '65f1a4b2c3d4e5f678901237',
        status: 'accepted' as const,
        expiresAt: '2026-12-01T12:00:00.000Z'
      }
    })),
    ...overrides
  };
}

describe('dashboard aggregation', () => {
  it('returns a fully configured owner dashboard from persisted summaries', async () => {
    const dependencies = makeDependencies();
    const dashboard = await getDashboardForUser(
      ownerId,
      dependencies,
      now
    );

    expect(dashboard).toMatchObject({
      account: {
        id: ownerId,
        displayName: 'Maya Chen',
        emailVerified: true,
        registrationMethod: 'email_password'
      },
      household: {
        id: householdId,
        name: 'Chen Household',
        role: 'owner',
        familyMemberCount: 2,
        coParent: {
          membershipStatus: 'accepted',
          latestInvitation: { status: 'accepted' }
        }
      },
      gmail: {
        connectedAccountCount: 1,
        reconnectRequiredCount: 0,
        selectedSenderCount: 1,
        selectedLabelCount: 1,
        sourceSelectionComplete: true,
        sourceSelectionStatus: 'complete'
      },
      calendar: {
        optional: true,
        connectedAccountCount: 1,
        selectedCalendarCount: 1,
        setupStatus: 'connected'
      },
      summaryPreferences: {
        frequency: 'weekly',
        weeklyDay: 'sunday',
        enabled: true,
        configured: true,
        nextSummaryAt: '2026-11-29T23:00:00.000Z',
        deliverySchedulingActive: false
      },
      setup: { complete: true, incompleteSteps: [] },
      sections: {
        recentlyFound: { status: 'not_implemented', items: [] },
        needsAttention: { status: 'not_implemented', items: [] },
        suggestedActions: { status: 'not_implemented', items: [] },
        recentSummaries: { status: 'not_implemented', items: [] }
      }
    });
    expect(dependencies.findUser).toHaveBeenCalledWith(ownerId);
    expect(dashboard?.setup.steps.filter((step) => step.required).map((step) => step.id))
      .toEqual(['account', 'household']);
    expect(dependencies.findGmailConnections).toHaveBeenCalledWith(ownerId);
    expect(dependencies.findCalendarConnections).toHaveBeenCalledWith(ownerId);
    expect(dependencies.findOwnerCoParentStatus).toHaveBeenCalledWith(
      householdId,
      now
    );
  });

  it('returns a valid new-user dashboard with incomplete optional steps', async () => {
    const dependencies = makeDependencies({
      resolveHouseholdAccess: vi.fn(async () => null),
      findGmailConnections: vi.fn(async () => []),
      findCalendarConnections: vi.fn(async () => []),
      findSummaryPreferences: vi.fn(async () => null)
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard).not.toBeNull();
    expect(dashboard?.household).toMatchObject({
      id: null,
      name: null,
      role: null,
      familyMemberCount: 0,
      coParent: null
    });
    expect(dashboard?.setup.complete).toBe(false);
    expect(
      dashboard?.setup.steps.find((step) => step.id === 'account')
    ).toMatchObject({ status: 'complete', required: true });
    expect(
      dashboard?.setup.steps.find((step) => step.id === 'household')
    ).toMatchObject({ status: 'not_started', required: true });
    expect(dashboard?.summaryPreferences).toMatchObject({
      frequency: 'weekly',
      deliveryTime: '18:00',
      timeZone: 'America/Toronto',
      weeklyDay: 'monday',
      enabled: false,
      configured: false,
      nextSummaryAt: null
    });
    expect(dashboard?.setup.incompleteSteps.map((step) => step.id)).toEqual([
      'household',
      'gmail-connection',
      'calendar-connection',
      'summary-preferences'
    ]);
    expect(dependencies.countFamilyMembers).not.toHaveBeenCalled();
    expect(dependencies.findOwnerCoParentStatus).not.toHaveBeenCalled();
  });

  it('completes required setup with a verified account associated with a household', async () => {
    const dependencies = makeDependencies({
      countFamilyMembers: vi.fn(async () => 0),
      findGmailConnections: vi.fn(async () => []),
      findCalendarConnections: vi.fn(async () => []),
      findSummaryPreferences: vi.fn(async () => null)
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard?.setup.complete).toBe(true);
    expect(dashboard?.setup.steps.filter((step) => step.required).map((step) => ({
      id: step.id,
      status: step.status
    }))).toEqual([
      { id: 'account', status: 'complete' },
      { id: 'household', status: 'complete' }
    ]);
    expect(
      dashboard?.setup.steps
        .filter((step) => !step.required)
        .every((step) => step.status !== 'complete')
    ).toBe(true);
  });

  it('keeps required setup incomplete until the account is verified', async () => {
    const unverifiedUser = { ...user(), emailVerifiedAt: null };
    const dependencies = makeDependencies({
      findUser: vi.fn(async () => unverifiedUser),
      findGmailConnections: vi.fn(async () => []),
      findCalendarConnections: vi.fn(async () => []),
      findSummaryPreferences: vi.fn(async () => null)
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard?.setup.complete).toBe(false);
    expect(
      dashboard?.setup.steps.find((step) => step.id === 'account')
    ).toMatchObject({ status: 'incomplete', required: true });
    expect(
      dashboard?.setup.steps.find((step) => step.id === 'household')
    ).toMatchObject({ status: 'complete', required: true });
  });

  it('formats the account display name when the optional last name is absent', async () => {
    const { lastName: _lastName, ...firstNameOnlyUser } = user();
    const dependencies = makeDependencies({
      findUser: vi.fn(async () => firstNameOnlyUser)
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard?.account.displayName).toBe('Maya');
  });

  it('marks connected Gmail with no selected sources as incomplete', async () => {
    const dependencies = makeDependencies({
      findGmailConnections: vi.fn(async () => [
        {
          _id: new Types.ObjectId(),
          status: 'connected' as const,
          senderEmails: [],
          labelIds: []
        }
      ])
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard?.gmail.sourceSelectionComplete).toBe(false);
    expect(dashboard?.gmail.sourceSelectionStatus).toBe('incomplete');
    expect(
      dashboard?.setup.steps.find((step) => step.id === 'gmail-sources')
        ?.status
    ).toBe('incomplete');
  });

  it('requires source selections on every connected Gmail account', async () => {
    const dependencies = makeDependencies({
      findGmailConnections: vi.fn(async () => [
        {
          _id: new Types.ObjectId(),
          status: 'connected' as const,
          senderEmails: ['office@school.example'],
          labelIds: []
        },
        {
          _id: new Types.ObjectId(),
          status: 'connected' as const,
          senderEmails: [],
          labelIds: []
        }
      ])
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard?.gmail.connectedAccountCount).toBe(2);
    expect(dashboard?.gmail.selectedSenderCount).toBe(1);
    expect(dashboard?.gmail.sourceSelectionComplete).toBe(false);
    expect(dashboard?.gmail.sourceSelectionStatus).toBe('incomplete');
  });

  it('reports reconnect-required Gmail and retains its saved source counts', async () => {
    const dependencies = makeDependencies({
      findGmailConnections: vi.fn(async () => [
        {
          _id: new Types.ObjectId(),
          status: 'reconnect_required' as const,
          senderEmails: ['office@school.example'],
          labelIds: ['INBOX']
        }
      ])
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard?.gmail).toMatchObject({
      connectedAccountCount: 0,
      reconnectRequiredCount: 1,
      selectedSenderCount: 1,
      selectedLabelCount: 1,
      sourceSelectionComplete: false,
      sourceSelectionStatus: 'reconnect_required'
    });
    expect(
      dashboard?.setup.steps.find((step) => step.id === 'gmail-connection')
        ?.status
    ).toBe('reconnect_required');
  });

  it('keeps unconnected Calendar optional', async () => {
    const dependencies = makeDependencies({
      findCalendarConnections: vi.fn(async () => [])
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);
    const calendarStep = dashboard?.setup.steps.find(
      (step) => step.id === 'calendar-connection'
    );

    expect(dashboard?.calendar).toMatchObject({
      optional: true,
      connectedAccountCount: 0,
      reconnectRequiredCount: 0,
      selectedCalendarCount: 0,
      setupStatus: 'not_connected'
    });
    expect(calendarStep).toMatchObject({
      status: 'not_started',
      required: false
    });
    expect(dashboard?.setup.complete).toBe(true);
  });

  it('surfaces Calendar reconnection separately from preserved selections', async () => {
    const dependencies = makeDependencies({
      findCalendarConnections: vi.fn(async () => [
        {
          _id: new Types.ObjectId(),
          status: 'reconnect_required' as const,
          selectedCalendarIds: ['primary']
        }
      ])
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard?.calendar).toMatchObject({
      connectedAccountCount: 0,
      reconnectRequiredCount: 1,
      selectedCalendarCount: 1,
      setupStatus: 'reconnect_required'
    });
  });

  it('allows an accepted co-parent to see shared household data and their own integrations', async () => {
    const dependencies = makeDependencies({
      findUser: vi.fn(async () => user(coParentId)),
      resolveHouseholdAccess: vi.fn(async () => householdAccess('coparent')),
      findGmailConnections: vi.fn(async () => []),
      findCalendarConnections: vi.fn(async () => []),
      findSummaryPreferences: vi.fn(async () => null)
    });

    const dashboard = await getDashboardForUser(
      coParentId,
      dependencies,
      now
    );

    expect(dashboard?.household).toMatchObject({
      id: householdId,
      role: 'coparent',
      familyMemberCount: 2,
      coParent: { membershipStatus: 'accepted' }
    });
    expect(dashboard?.gmail.connections).toEqual([]);
    expect(dashboard?.calendar.connections).toEqual([]);
    expect(dashboard?.summaryPreferences.configured).toBe(false);
    expect(dashboard?.setup.complete).toBe(true);
    expect(
      dashboard?.setup.steps.find((step) => step.id === 'household')
    ).toMatchObject({ status: 'complete', required: true });
    expect(dependencies.countFamilyMembers).toHaveBeenCalledWith(householdId);
    expect(dependencies.findOwnerCoParentStatus).not.toHaveBeenCalled();
  });

  it('isolates personal Gmail, Calendar, and summary data between household adults', async () => {
    const ownerConnectionId = new Types.ObjectId();
    const coParentConnectionId = new Types.ObjectId();
    const dependencies = makeDependencies({
      findUser: vi.fn(async (userId) => user(userId)),
      resolveHouseholdAccess: vi.fn(async (userId) =>
        householdAccess(userId === ownerId ? 'owner' : 'coparent')
      ),
      findGmailConnections: vi.fn(async (userId) => [
        {
          _id: userId === ownerId ? ownerConnectionId : coParentConnectionId,
          status: 'connected' as const,
          senderEmails: userId === ownerId ? ['owner@school.example'] : [],
          labelIds: userId === ownerId ? ['INBOX'] : []
        }
      ]),
      findCalendarConnections: vi.fn(async (userId) => [
        {
          _id:
            userId === ownerId
              ? new Types.ObjectId()
              : new Types.ObjectId('65f1a4b2c3d4e5f678901238'),
          status: 'connected' as const,
          selectedCalendarIds: userId === ownerId ? ['primary'] : []
        }
      ]),
      findSummaryPreferences: vi.fn(async (userId) =>
        userId === ownerId
          ? {
              frequency: 'daily' as const,
              deliveryTime: '08:00',
              timeZone: 'America/Toronto',
              weeklyDay: null,
              enabled: true
            }
          : null
      )
    });

    const ownerDashboard = await getDashboardForUser(
      ownerId,
      dependencies,
      now
    );
    const coParentDashboard = await getDashboardForUser(
      coParentId,
      dependencies,
      now
    );

    expect(ownerDashboard?.gmail.connections[0].id).toBe(
      ownerConnectionId.toString()
    );
    expect(coParentDashboard?.gmail.connections[0].id).toBe(
      coParentConnectionId.toString()
    );
    expect(ownerDashboard?.gmail.selectedSenderCount).toBe(1);
    expect(coParentDashboard?.gmail.selectedSenderCount).toBe(0);
    expect(ownerDashboard?.calendar.selectedCalendarCount).toBe(1);
    expect(coParentDashboard?.calendar.selectedCalendarCount).toBe(0);
    expect(ownerDashboard?.summaryPreferences.frequency).toBe('daily');
    expect(coParentDashboard?.summaryPreferences.frequency).toBe('weekly');
    expect(dependencies.findGmailConnections).toHaveBeenNthCalledWith(
      1,
      ownerId
    );
    expect(dependencies.findGmailConnections).toHaveBeenNthCalledWith(
      2,
      coParentId
    );
  });

  it('does not expose a household to a removed co-parent', async () => {
    const dependencies = makeDependencies({
      findUser: vi.fn(async () => user(coParentId)),
      resolveHouseholdAccess: vi.fn(async () => null)
    });

    const dashboard = await getDashboardForUser(
      coParentId,
      dependencies,
      now
    );

    expect(dashboard?.household).toMatchObject({
      id: null,
      name: null,
      role: null,
      familyMemberCount: 0,
      coParent: null
    });
    expect(dashboard?.setup.steps.find((step) => step.id === 'household'))
      .toMatchObject({ status: 'not_started' });
    expect(dependencies.countFamilyMembers).not.toHaveBeenCalled();
    expect(dependencies.findOwnerCoParentStatus).not.toHaveBeenCalled();
  });

  it('returns default summary settings when the user has not saved preferences', async () => {
    const dependencies = makeDependencies({
      findSummaryPreferences: vi.fn(async () => null)
    });

    const dashboard = await getDashboardForUser(ownerId, dependencies, now);

    expect(dashboard?.summaryPreferences).toMatchObject({
      frequency: 'weekly',
      deliveryTime: '18:00',
      timeZone: 'America/Toronto',
      weeklyDay: 'monday',
      enabled: false,
      configured: false,
      nextSummaryAt: null,
      deliverySchedulingActive: false
    });
  });
});
