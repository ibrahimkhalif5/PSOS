import { Types } from 'mongoose';
import { CalendarConnectionModel } from '../models/CalendarConnection.js';
import type { CalendarConnectionStatus } from '../models/CalendarConnection.js';
import { FamilyMemberModel } from '../models/FamilyMember.js';
import { GmailConnectionModel } from '../models/GmailConnection.js';
import type { GmailConnectionStatus } from '../models/GmailConnection.js';
import { HouseholdInvitationModel } from '../models/HouseholdInvitation.js';
import type { HouseholdInvitationStatus } from '../models/HouseholdInvitation.js';
import { HouseholdMembershipModel } from '../models/HouseholdMembership.js';
import { SummaryPreferencesModel } from '../models/SummaryPreferences.js';
import type { SummaryPreferences } from '../models/SummaryPreferences.js';
import { UserModel } from '../models/User.js';
import type { RegistrationMethod } from '../models/User.js';
import {
  type HouseholdAccess,
  resolveHouseholdAccess
} from './householdAccess.js';
import {
  DEFAULT_SUMMARY_PREFERENCES,
  getNextSummaryAt
} from './summaryPreferences.js';

type SummaryPreferenceFields = Pick<
  SummaryPreferences,
  'frequency' | 'deliveryTime' | 'timeZone' | 'weeklyDay' | 'enabled'
>;
type SummaryPreferenceRecord = SummaryPreferenceFields | null;
type DashboardStepStatus =
  | 'complete'
  | 'incomplete'
  | 'not_started'
  | 'reconnect_required';
type GmailSourceStatus =
  | 'complete'
  | 'incomplete'
  | 'not_connected'
  | 'reconnect_required';
type CalendarSetupStatus =
  | 'connected'
  | 'selection_incomplete'
  | 'not_connected'
  | 'reconnect_required';

interface DashboardUserRecord {
  _id: Types.ObjectId;
  firstName: string;
  lastName?: string;
  email: string;
  emailVerifiedAt: Date | null;
  registrationMethod: RegistrationMethod;
}

interface DashboardGmailConnection {
  _id: Types.ObjectId;
  status: GmailConnectionStatus;
  senderEmails?: string[];
  labelIds?: string[];
}

interface DashboardCalendarConnection {
  _id: Types.ObjectId;
  status: CalendarConnectionStatus;
  selectedCalendarIds?: string[];
}

interface OwnerCoParentStatus {
  membershipStatus: 'accepted' | 'removed' | 'not_joined';
  latestInvitation: {
    id: string;
    status: HouseholdInvitationStatus | 'expired';
    expiresAt: string;
  } | null;
}

export interface DashboardDependencies {
  findUser: (userId: string) => Promise<DashboardUserRecord | null>;
  resolveHouseholdAccess: (userId: string) => Promise<HouseholdAccess | null>;
  countFamilyMembers: (householdId: string) => Promise<number>;
  findGmailConnections: (
    userId: string
  ) => Promise<DashboardGmailConnection[]>;
  findCalendarConnections: (
    userId: string
  ) => Promise<DashboardCalendarConnection[]>;
  findSummaryPreferences: (
    userId: string
  ) => Promise<SummaryPreferenceRecord>;
  findOwnerCoParentStatus: (
    householdId: string,
    now: Date
  ) => Promise<OwnerCoParentStatus>;
}

const defaultDependencies: DashboardDependencies = {
  findUser: (userId) =>
    UserModel.findById(new Types.ObjectId(userId))
      .select('firstName lastName email emailVerifiedAt registrationMethod')
      .lean()
      .exec(),
  resolveHouseholdAccess,
  countFamilyMembers: (householdId) =>
    FamilyMemberModel.countDocuments({
      householdId: new Types.ObjectId(householdId)
    }).exec(),
  findGmailConnections: (userId) =>
    GmailConnectionModel.find({ user: new Types.ObjectId(userId) })
      .select('status senderEmails labelIds')
      .lean()
      .exec(),
  findCalendarConnections: (userId) =>
    CalendarConnectionModel.find({ user: new Types.ObjectId(userId) })
      .select('status selectedCalendarIds')
      .lean()
      .exec(),
  findSummaryPreferences: async (userId) =>
    SummaryPreferencesModel.findOne({
      user: new Types.ObjectId(userId)
    })
      .select('frequency deliveryTime timeZone weeklyDay enabled')
      .lean()
      .exec(),
  findOwnerCoParentStatus: async (householdId, now) => {
    const householdObjectId = new Types.ObjectId(householdId);
    const [membership, invitation] = await Promise.all([
      HouseholdMembershipModel.findOne({ householdId: householdObjectId })
        .select('status')
        .sort({ updatedAt: -1 })
        .lean()
        .exec(),
      HouseholdInvitationModel.findOne({ householdId: householdObjectId })
        .select('status expiresAt')
        .sort({ createdAt: -1 })
        .lean()
        .exec()
    ]);

    let invitationStatus = invitation?.status;
    if (
      invitation &&
      invitationStatus === 'pending' &&
      invitation.expiresAt.getTime() <= now.getTime()
    ) {
      invitationStatus = 'expired';
    }

    return {
      membershipStatus: membership?.status ?? 'not_joined',
      latestInvitation: invitation
        ? {
            id: invitation._id.toString(),
            status: invitationStatus ?? invitation.status,
            expiresAt: invitation.expiresAt.toISOString()
          }
        : null
    };
  }
};

interface SetupStep {
  id: string;
  title: string;
  status: DashboardStepStatus;
  required: boolean;
  actionable: boolean;
  navigationId: string;
}

function getConnectionStatus(
  connectedCount: number,
  reconnectRequiredCount: number
): DashboardStepStatus {
  if (reconnectRequiredCount > 0) return 'reconnect_required';
  if (connectedCount > 0) return 'complete';
  return 'not_started';
}

function getGmailSourceStatus(
  connections: DashboardGmailConnection[],
  connectedAccountCount: number,
  reconnectRequiredCount: number
): GmailSourceStatus {
  if (connectedAccountCount > 0) {
    const connected = connections.filter(
      (connection) => connection.status === 'connected'
    );
    return connected.every(
      (connection) =>
        (connection.senderEmails?.length ?? 0) > 0 ||
        (connection.labelIds?.length ?? 0) > 0
    )
      ? 'complete'
      : 'incomplete';
  }
  return reconnectRequiredCount > 0 ? 'reconnect_required' : 'not_connected';
}

function getCalendarSetupStatus(
  connections: DashboardCalendarConnection[],
  connectedAccountCount: number,
  reconnectRequiredCount: number
): CalendarSetupStatus {
  if (reconnectRequiredCount > 0) return 'reconnect_required';
  if (connectedAccountCount > 0) {
    const connected = connections.filter(
      (connection) =>
        connection.status === 'connected'
    );
    return connected.every(
      (connection) => (connection.selectedCalendarIds?.length ?? 0) > 0
    )
      ? 'connected'
      : 'selection_incomplete';
  }
  return reconnectRequiredCount > 0 ? 'reconnect_required' : 'not_connected';
}

function createSetupSteps(input: {
  accountVerified: boolean;
  hasHousehold: boolean;
  familyMemberCount: number;
  gmail: {
    connections: DashboardGmailConnection[];
    connectedAccountCount: number;
    reconnectRequiredCount: number;
    sourceSelectionStatus: GmailSourceStatus;
  };
  calendar: {
    connectedAccountCount: number;
    reconnectRequiredCount: number;
    setupStatus: CalendarSetupStatus;
  };
  hasSavedSummaryPreferences: boolean;
}): SetupStep[] {
  const gmailConnectionStatus = getConnectionStatus(
    input.gmail.connectedAccountCount,
    input.gmail.reconnectRequiredCount
  );
  const gmailSourcesStatus: DashboardStepStatus =
    input.gmail.sourceSelectionStatus === 'not_connected'
      ? 'not_started'
      : input.gmail.sourceSelectionStatus;
  const calendarStatus: DashboardStepStatus =
    input.calendar.setupStatus === 'not_connected'
      ? 'not_started'
      : input.calendar.setupStatus === 'connected'
        ? 'complete'
        : input.calendar.setupStatus === 'selection_incomplete'
          ? 'incomplete'
        : input.calendar.setupStatus;

  return [
    {
      id: 'account',
      title: 'ParentSOS account',
      status: input.accountVerified ? 'complete' : 'incomplete',
      required: true,
      actionable: !input.accountVerified,
      navigationId: 'account-settings'
    },
    {
      id: 'household',
      title: 'Create or join a household',
      status: input.hasHousehold ? 'complete' : 'not_started',
      required: true,
      actionable: true,
      navigationId: 'household-settings'
    },
    {
      id: 'family-members',
      title: 'Add family members',
      status: input.familyMemberCount > 0 ? 'complete' : 'not_started',
      required: false,
      actionable: input.hasHousehold,
      navigationId: 'family-members'
    },
    {
      id: 'gmail-connection',
      title: 'Connect Gmail',
      status: gmailConnectionStatus,
      required: false,
      actionable: true,
      navigationId: 'connected-accounts'
    },
    {
      id: 'gmail-sources',
      title: 'Select Gmail sources',
      status: gmailSourcesStatus,
      required: false,
      actionable: input.gmail.connectedAccountCount > 0,
      navigationId:
        input.gmail.sourceSelectionStatus === 'reconnect_required'
          ? 'connected-accounts'
          : 'gmail-source-selection'
    },
    {
      id: 'calendar-connection',
      title: 'Connect and select calendars',
      status: calendarStatus,
      required: false,
      actionable: true,
      navigationId: 'connected-accounts'
    },
    {
      id: 'summary-preferences',
      title: 'Choose summary preferences',
      status: input.hasSavedSummaryPreferences ? 'complete' : 'not_started',
      required: false,
      actionable: true,
      navigationId: 'summary-preferences'
    }
  ];
}

export async function getDashboardForUser(
  userId: string,
  dependencies: DashboardDependencies = defaultDependencies,
  now = new Date()
) {
  const user = await dependencies.findUser(userId);
  if (!user) return null;

  const [
    householdAccess,
    gmailConnections,
    calendarConnections,
    savedSummaryPreferences
  ] = await Promise.all([
    dependencies.resolveHouseholdAccess(userId),
    dependencies.findGmailConnections(userId),
    dependencies.findCalendarConnections(userId),
    dependencies.findSummaryPreferences(userId)
  ]);

  const familyMemberCount = householdAccess
    ? await dependencies.countFamilyMembers(householdAccess.household.id)
    : 0;
  const ownerCoParentStatus =
    householdAccess?.role === 'owner'
      ? await dependencies.findOwnerCoParentStatus(
          householdAccess.household.id,
          now
        )
      : null;

  const connectedGmailCount = gmailConnections.filter(
    (connection) => connection.status === 'connected'
  ).length;
  const reconnectRequiredGmailCount = gmailConnections.filter(
    (connection) => connection.status === 'reconnect_required'
  ).length;
  const selectedSenderCount = gmailConnections.reduce(
    (count, connection) => count + (connection.senderEmails?.length ?? 0),
    0
  );
  const selectedLabelCount = gmailConnections.reduce(
    (count, connection) => count + (connection.labelIds?.length ?? 0),
    0
  );
  const sourceSelectionStatus = getGmailSourceStatus(
    gmailConnections,
    connectedGmailCount,
    reconnectRequiredGmailCount
  );
  const gmail = {
    connectedAccountCount: connectedGmailCount,
    reconnectRequiredCount: reconnectRequiredGmailCount,
    connections: gmailConnections.map((connection) => ({
      id: connection._id.toString(),
      status: connection.status
    })),
    selectedSenderCount,
    selectedLabelCount,
    sourceSelectionComplete: sourceSelectionStatus === 'complete',
    sourceSelectionStatus
  };

  const connectedCalendarCount = calendarConnections.filter(
    (connection) => connection.status === 'connected'
  ).length;
  const reconnectRequiredCalendarCount = calendarConnections.filter(
    (connection) => connection.status === 'reconnect_required'
  ).length;
  const selectedCalendarCount = calendarConnections.reduce(
    (count, connection) =>
      count + (connection.selectedCalendarIds?.length ?? 0),
    0
  );
  const calendarSetupStatus = getCalendarSetupStatus(
    calendarConnections,
    connectedCalendarCount,
    reconnectRequiredCalendarCount
  );
  const calendar = {
    optional: true as const,
    connectedAccountCount: connectedCalendarCount,
    reconnectRequiredCount: reconnectRequiredCalendarCount,
    connections: calendarConnections.map((connection) => ({
      id: connection._id.toString(),
      status: connection.status,
      selectedCalendarCount: connection.selectedCalendarIds?.length ?? 0
    })),
    selectedCalendarCount,
    setupStatus: calendarSetupStatus
  };

  const summaryPreferences =
    savedSummaryPreferences ?? DEFAULT_SUMMARY_PREFERENCES;
  const nextSummaryAt = getNextSummaryAt(summaryPreferences, now);
  const summary = {
    ...summaryPreferences,
    configured: savedSummaryPreferences !== null,
    nextSummaryAt: nextSummaryAt?.toISOString() ?? null,
    deliverySchedulingActive: false as const
  };

  const setupSteps = createSetupSteps({
    accountVerified: Boolean(user.emailVerifiedAt),
    hasHousehold: householdAccess !== null,
    familyMemberCount,
    gmail: {
      connections: gmailConnections,
      connectedAccountCount: connectedGmailCount,
      reconnectRequiredCount: reconnectRequiredGmailCount,
      sourceSelectionStatus
    },
    calendar: {
      connectedAccountCount: connectedCalendarCount,
      reconnectRequiredCount: reconnectRequiredCalendarCount,
      setupStatus: calendarSetupStatus
    },
    hasSavedSummaryPreferences: savedSummaryPreferences !== null
  });
  const requiredSteps = setupSteps.filter((step) => step.required);
  const setupComplete =
    requiredSteps.length > 0 &&
    requiredSteps.every((step) => step.status === 'complete');
  const incompleteSteps = setupSteps
    .filter((step) => step.actionable && step.status !== 'complete')
    .slice(0, 5);

  return {
    account: {
      id: user._id.toString(),
      displayName: [user.firstName, user.lastName].filter(Boolean).join(' '),
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      registrationMethod: user.registrationMethod
    },
    household: {
      id: householdAccess?.household.id ?? null,
      name: householdAccess?.household.name ?? null,
      role: householdAccess?.role ?? null,
      familyMemberCount,
      coParent: householdAccess
        ? householdAccess.role === 'owner'
          ? ownerCoParentStatus
          : { membershipStatus: 'accepted' as const }
        : null
    },
    gmail,
    calendar,
    summaryPreferences: summary,
    setup: {
      complete: setupComplete,
      steps: setupSteps,
      incompleteSteps
    },
    sections: {
      recentlyFound: { status: 'not_implemented' as const, items: [] },
      needsAttention: { status: 'not_implemented' as const, items: [] },
      suggestedActions: { status: 'not_implemented' as const, items: [] },
      recentSummaries: { status: 'not_implemented' as const, items: [] }
    }
  };
}
