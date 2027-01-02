import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose, { Types, type ClientSession } from 'mongoose';

const mocks = vi.hoisted(() => ({
  StorageObjectModel: { updateMany: vi.fn() },
  CalendarConnectionModel: { deleteMany: vi.fn() },
  EmailVerificationTokenModel: { deleteMany: vi.fn() },
  FamilyMemberModel: { deleteMany: vi.fn() },
  GmailConnectionModel: { deleteMany: vi.fn() },
  HouseholdInvitationModel: { deleteMany: vi.fn() },
  HouseholdMembershipModel: { deleteMany: vi.fn() },
  HouseholdModel: { deleteOne: vi.fn() },
  PasswordResetTokenModel: { deleteMany: vi.fn() },
  SourceModel: { deleteMany: vi.fn() },
  SummaryPreferencesModel: { deleteMany: vi.fn() },
  UserModel: { deleteOne: vi.fn() }
}));

vi.mock('../models/CalendarConnection.js', () => ({
  CalendarConnectionModel: mocks.CalendarConnectionModel
}));
vi.mock('../models/EmailVerificationToken.js', () => ({
  EmailVerificationTokenModel: mocks.EmailVerificationTokenModel
}));
vi.mock('../models/FamilyMember.js', () => ({
  FamilyMemberModel: mocks.FamilyMemberModel
}));
vi.mock('../models/GmailConnection.js', () => ({
  GmailConnectionModel: mocks.GmailConnectionModel
}));
vi.mock('../models/HouseholdInvitation.js', () => ({
  HouseholdInvitationModel: mocks.HouseholdInvitationModel
}));
vi.mock('../models/HouseholdMembership.js', () => ({
  HouseholdMembershipModel: mocks.HouseholdMembershipModel
}));
vi.mock('../models/Household.js', () => ({
  HouseholdModel: mocks.HouseholdModel
}));
vi.mock('../models/PasswordResetToken.js', () => ({
  PasswordResetTokenModel: mocks.PasswordResetTokenModel
}));
vi.mock('../models/SummaryPreferences.js', () => ({
  SummaryPreferencesModel: mocks.SummaryPreferencesModel
}));
vi.mock('../models/Source.js', () => ({ SourceModel: mocks.SourceModel }));
vi.mock('../models/StorageObject.js', () => ({ StorageObjectModel: mocks.StorageObjectModel }));
vi.mock('../models/User.js', () => ({
  UserModel: mocks.UserModel
}));

import { createMongoOperations } from './accountDeletion.js';

function deletionQuery(result: unknown = { deletedCount: 1 }) {
  return {
    exec: vi.fn().mockResolvedValue(result)
  };
}

describe('account deletion Mongo operations', () => {
  const userId = new Types.ObjectId('65f1a4b2c3d4e5f678901234');
  const householdId = new Types.ObjectId('65f1a4b2c3d4e5f678901235');
  const session = {} as ClientSession;
  const sessionDeleteMany = vi.fn().mockResolvedValue({ deletedCount: 1 });

  beforeEach(() => {
    for (const model of Object.values(mocks)) {
      for (const method of Object.values(model)) {
        method.mockReset();
      }
    }
    mocks.UserModel.deleteOne.mockReturnValue(deletionQuery());
    mocks.EmailVerificationTokenModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.PasswordResetTokenModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.GmailConnectionModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.CalendarConnectionModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.SummaryPreferencesModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.HouseholdMembershipModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.HouseholdInvitationModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.FamilyMemberModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.SourceModel.deleteMany.mockReturnValue(deletionQuery());
    mocks.HouseholdModel.deleteOne.mockReturnValue(deletionQuery());
    sessionDeleteMany.mockReset();
    sessionDeleteMany.mockResolvedValue({ deletedCount: 1 });
    vi.spyOn(mongoose.connection, 'collection').mockReturnValue({
      deleteMany: sessionDeleteMany
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('removes user, credentials, integrations, tokens, memberships, and sessions', async () => {
    const operations = createMongoOperations(session);

    await expect(operations.deleteAccountData(userId)).resolves.toBe(true);

    expect(mocks.UserModel.deleteOne).toHaveBeenCalledWith(
      { _id: userId },
      { session }
    );
    expect(mocks.EmailVerificationTokenModel.deleteMany).toHaveBeenCalledWith(
      { user: userId },
      { session }
    );
    expect(mocks.PasswordResetTokenModel.deleteMany).toHaveBeenCalledWith(
      { user: userId },
      { session }
    );
    expect(mocks.GmailConnectionModel.deleteMany).toHaveBeenCalledWith(
      { user: userId },
      { session }
    );
    expect(mocks.CalendarConnectionModel.deleteMany).toHaveBeenCalledWith(
      { user: userId },
      { session }
    );
    expect(mocks.SummaryPreferencesModel.deleteMany).toHaveBeenCalledWith(
      { user: userId },
      { session }
    );
    expect(mocks.HouseholdMembershipModel.deleteMany).toHaveBeenCalledWith(
      { userId },
      { session }
    );
    expect(mocks.HouseholdInvitationModel.deleteMany).toHaveBeenCalledWith(
      { invitedBy: userId },
      { session }
    );
    const [sessionFilter, sessionOptions] = sessionDeleteMany.mock.calls[0];
    expect(sessionOptions).toEqual({ session });
    expect(
      sessionFilter.session.test(
        JSON.stringify({ userId: userId.toString() })
      )
    ).toBe(true);
    expect(
      sessionFilter.session.test(
        JSON.stringify({ userId: new Types.ObjectId().toString() })
      )
    ).toBe(false);
  });

  it('includes only the deleted household’s sources in the same transaction', async () => {
    const operations = createMongoOperations(session);

    await operations.deleteOwnedHousehold(householdId, userId);

    expect(mocks.StorageObjectModel.updateMany).toHaveBeenCalledWith(
      { householdId, state: 'pending' }, { $set: { state: 'cleanup' } }, { session }
    );
    expect(mocks.StorageObjectModel.updateMany).toHaveBeenCalledWith(
      { householdId, state: { $in: ['attached', 'staged'] } },
      { $set: { state: 'cleanup', dueAt: expect.any(Date) } }, { session }
    );
    expect(mocks.SourceModel.deleteMany).toHaveBeenCalledWith(
      { householdId },
      { session }
    );
    expect(mocks.FamilyMemberModel.deleteMany).toHaveBeenCalledWith(
      { householdId },
      { session }
    );
    expect(mocks.HouseholdInvitationModel.deleteMany).toHaveBeenCalledWith(
      { householdId },
      { session }
    );
    expect(mocks.HouseholdMembershipModel.deleteMany).toHaveBeenCalledWith(
      { householdId },
      { session }
    );
    expect(mocks.HouseholdModel.deleteOne).toHaveBeenCalledWith(
      { _id: householdId, ownerUserId: userId },
      { session }
    );
  });

  it('propagates source cleanup failure to abort the deletion transaction', async () => {
    mocks.SourceModel.deleteMany.mockReturnValue({
      exec: vi.fn().mockRejectedValue(new Error('Source cleanup failed'))
    });
    await expect(createMongoOperations(session).deleteOwnedHousehold(householdId, userId))
      .rejects.toThrow('Source cleanup failed');
    expect(mocks.HouseholdModel.deleteOne).not.toHaveBeenCalled();
  });

  it('aborts before removing sources when durable cleanup cannot be recorded', async () => {
    mocks.StorageObjectModel.updateMany.mockRejectedValueOnce(new Error('Queue unavailable'));
    await expect(createMongoOperations(session).deleteOwnedHousehold(householdId, userId))
      .rejects.toThrow('Queue unavailable');
    expect(mocks.SourceModel.deleteMany).not.toHaveBeenCalled();
    expect(mocks.HouseholdModel.deleteOne).not.toHaveBeenCalled();
  });

  it('does not remove related records if the user was already deleted', async () => {
    mocks.UserModel.deleteOne.mockReturnValue(deletionQuery({ deletedCount: 0 }));
    const operations = createMongoOperations(session);

    await expect(operations.deleteAccountData(userId)).resolves.toBe(false);
    expect(mocks.EmailVerificationTokenModel.deleteMany).not.toHaveBeenCalled();
    expect(mocks.GmailConnectionModel.deleteMany).not.toHaveBeenCalled();
    expect(sessionDeleteMany).not.toHaveBeenCalled();
  });
});
