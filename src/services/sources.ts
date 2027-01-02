import { createHash } from 'node:crypto';
import mongoose, { Types, type ClientSession } from 'mongoose';
import { gmailVisibility } from './gmailSourceAccess.js';
import { HouseholdModel } from '../models/Household.js';
import { SourceModel, submissionKinds, type Source } from '../models/Source.js';
import type { ManualSourceInput, SourcePage } from '../validation/source.js';

type SourceRecord = Source & { _id: Types.ObjectId };

function summary(source: SourceRecord) {
  return {
    id: source._id.toString(),
    kind: source.kind,
    ...(source.kind === 'gmail_email' ? {
      connectionId: source.gmail?.connectionId.toString(),
      receivedAt: source.gmail?.receivedAt,
      availability: source.gmail?.availability,
      contentApproved: !!source.contentApproval && source.contentApproval.revision === source.gmail?.monitoringRevision
    } : { title: source.title }),
    processingStatus: source.processingStatus,
    createdAt: source.createdAt
  };
}

function manualDedupeKey(input: ManualSourceInput): string {
  const normalized = input.text.replace(/\r\n?/g, '\n');
  return createHash('sha256')
    .update(JSON.stringify([input.kind, normalized]))
    .digest('hex');
}

export function isSourceDuplicate(error: unknown): boolean {
  return error instanceof mongoose.mongo.MongoServerError &&
    error.code === 11000 && error.keyPattern?.dedupeKey === 1;
}

export async function lockOwnedHousehold(householdId: string, userId: string, session: ClientSession) {
  // A snapshot read alone could let an insert commit after household deletion.
  const household = await HouseholdModel.updateOne(
    { _id: householdId, ownerUserId: userId },
    { $inc: { __v: 1 } },
    { session, timestamps: false }
  ).exec();
  return household.matchedCount > 0;
}

export async function createManualSource(
  householdId: string,
  userId: string,
  input: ManualSourceInput
) {
  const dedupeKey = manualDedupeKey(input);
  const submissionApprovedAt = new Date();
  // Wait for the compound unique index before the first transaction.
  await SourceModel.init();
  try {
    return await mongoose.connection.transaction(async (session) => {
      if (!await lockOwnedHousehold(householdId, userId, session)) {
        return { status: 'household-missing' } as const;
      }

      const source = new SourceModel({
        householdId,
        createdByUserId: userId,
        kind: input.kind,
        title: input.title,
        text: input.text,
        submissionApprovedAt,
        dedupeKey
      });
      await source.save({ session });
      return { status: 'created', source: summary(source) } as const;
    });
  } catch (error) {
    if (isSourceDuplicate(error)) return { status: 'duplicate' } as const;
    throw error;
  }
}

const gmailSummaryFields = 'gmail.connectionId gmail.receivedAt gmail.availability gmail.monitoringRevision contentApproval.revision';

async function visibleSources(householdId: string, userId?: string) {
  const manual = { kind: { $in: submissionKinds } };
  const gmail = userId ? await gmailVisibility({ householdId, userId }) : [];
  return gmail.length ? { householdId, $and: [{ $or: [manual, ...gmail] }] } : { householdId, ...manual };
}

export async function listSources(householdId: string, { limit, cursor }: SourcePage, userId?: string) {
  const submissions = await visibleSources(householdId, userId);
  const filter = cursor ? {
    ...submissions,
    $or: [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor.id } }
    ]
  } : submissions;
  const records = await SourceModel.find(filter)
    .select('kind title processingStatus createdAt attachments._id ' + gmailSummaryFields)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean()
    .exec();
  const last = records[limit - 1];
  const nextCursor = records.length > limit
    ? Buffer.from(`${last.createdAt.getTime()}:${last._id}`).toString('base64url')
    : null;
  return { sources: records.slice(0, limit).map(source => ({
    ...summary(source), attachmentCount: source.kind === 'gmail_email' ? null : source.attachments?.length ?? 0
  })), nextCursor };
}

export async function getSource(householdId: string, id: string, userId?: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) return null;
  const source = await SourceModel.findOne({ _id: id, ...await visibleSources(householdId, userId) })
    .select('kind title processingStatus createdAt text attachments ' + gmailSummaryFields)
    .lean()
    .exec();
  if (!source) return null;
  return {
    ...summary(source), text: source.kind === 'gmail_email' ? undefined : source.text,
    ...(source.kind !== 'gmail_email' && source.attachments?.length && {
      attachments: source.attachments.map(file => ({
        id: file._id.toString(), originalFilename: file.displayName, verifiedMimeType: file.contentType,
        sizeBytes: file.size, uploadStatus: file.uploadStatus
      }))
    })
  };
}
