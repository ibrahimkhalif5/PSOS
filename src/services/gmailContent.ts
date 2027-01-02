import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import mongoose, { Types } from 'mongoose';
import { GmailConnectionModel } from '../models/GmailConnection.js';
import { HouseholdModel } from '../models/Household.js';
import { SourceModel } from '../models/Source.js';
import { fileLimit } from '../storage/fileStorage.js';
import { UploadError, validateUpload } from '../validation/upload.js';
import type { MalwareScanner } from './attachmentLifecycle.js';
import { contentProvider } from './gmailContentProvider.js';
import { DiscoveryFailure, parseCandidate } from './gmailDiscovery.js';
import { gmailDisplay } from './gmailDisplay.js';
import { isGmailMessageEligible } from './gmailEligibility.js';
import { decodePart, readMessage } from './gmailMime.js';
import { prepareGmailMessages } from './gmailProvider.js';
import { accessFields, authorizedSource, connectionGuard, type SourceOwner } from './gmailSourceAccess.js';
import { lockOwnedHousehold } from './sources.js';

const errors = {
  SOURCE_NOT_FOUND: [404, 'The source is unavailable.'],
  CONTENT_APPROVAL_REQUIRED: [403, 'Explicit approval is required for this message.'],
  GMAIL_MESSAGE_UNAVAILABLE: [410, 'The original message is unavailable.'],
  ATTACHMENT_NOT_FOUND: [404, 'The attachment is unavailable.'],
  GMAIL_CONTENT_LIMIT: [429, 'Too many active content requests.']
} as const;
export class ContentFailure extends Error {
  constructor(readonly code: keyof typeof errors) { super(errors[code][1]); }
  get status() { return errors[this.code][0]; }
}

function sourceFilter(owner: SourceOwner, id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new ContentFailure('SOURCE_NOT_FOUND');
  return { _id: id, householdId: owner.householdId, createdByUserId: owner.userId, kind: 'gmail_email' as const };
}

export async function approveContent(owner: SourceOwner, id: string, approved: boolean) {
  const filter = sourceFilter(owner, id);
  return mongoose.connection.transaction(async session => {
    const source = await SourceModel.findOne(filter).select('gmail').session(session).lean();
    if (!source?.gmail) throw new ContentFailure('SOURCE_NOT_FOUND');
    const gmail = source.gmail;
    if (approved) {
      const connection = await GmailConnectionModel.findOneAndUpdate(
        connectionGuard(owner, gmail), { $inc: { __v: 1 } }, { session, timestamps: false }
      ).select(accessFields);
      if (!connection || !authorizedSource(owner, connection, gmail)) throw new ContentFailure('SOURCE_NOT_FOUND');
      if (gmail.availability !== 'referenced') throw new ContentFailure('GMAIL_MESSAGE_UNAVAILABLE');
    }
    if (!await lockOwnedHousehold(owner.householdId, owner.userId, session)) throw new ContentFailure('SOURCE_NOT_FOUND');
    const change = approved ? { $set: { contentApproval: {
      _id: new Types.ObjectId(), approvedAt: new Date(), revision: gmail.monitoringRevision
    } } } : { $unset: { contentApproval: 1 } };
    const result = await SourceModel.updateOne(filter, change, { session, runValidators: true });
    if (!result.matchedCount) throw new ContentFailure('SOURCE_NOT_FOUND');
    return { id: source._id.toString(), contentApproved: approved };
  });
}

async function scan(bytes: Buffer, scanner: MalwareScanner | undefined, signal: AbortSignal) {
  if (!scanner) throw new UploadError('SCANNER_UNAVAILABLE');
  const metadata = { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  const input = Readable.from([bytes]);
  let abort: () => void;
  const stopped = new Promise<'error'>(resolve => {
    abort = () => { input.destroy(); resolve('error'); };
    signal.addEventListener('abort', abort, { once: true });
  });
  let verdict;
  try {
    verdict = await Promise.race([scanner.scan(input, metadata), stopped]);
  } catch {
    throw new UploadError('SCANNER_UNAVAILABLE');
  } finally {
    signal.removeEventListener('abort', abort!);
    input.destroy();
  }
  if (signal.aborted) throw new DiscoveryFailure('timeout');
  if (verdict === 'rejected') throw new UploadError('FILE_UNSAFE');
  if (verdict !== 'clean') throw new UploadError('SCANNER_UNAVAILABLE');
}

const duration = 45000;
export async function readGmailContent(
  owner: SourceOwner, id: string, signal: AbortSignal,
  download?: { attachmentId: string; scanner?: MalwareScanner }
) {
  const filter = sourceFilter(owner, id);
  const source = await SourceModel.findOne(filter).select('gmail contentApproval').lean();
  if (!source?.gmail) throw new ContentFailure('SOURCE_NOT_FOUND');
  const { gmail, contentApproval } = source;
  const guard = connectionGuard(owner, gmail);
  const connection = await GmailConnectionModel.findOne(guard).select(
    accessFields + ' encryptedAccessToken encryptedRefreshToken accessTokenExpiresAt'
  );
  if (!connection || !authorizedSource(owner, connection, gmail)) throw new ContentFailure('SOURCE_NOT_FOUND');
  if (!contentApproval || contentApproval.revision !== gmail.monitoringRevision) {
    throw new ContentFailure('CONTENT_APPROVAL_REQUIRED');
  }
  if (gmail.availability !== 'referenced') throw new ContentFailure('GMAIL_MESSAGE_UNAVAILABLE');
  const context = {
    householdId: owner.householdId, ownerUserId: owner.userId,
    connectionId: String(gmail.connectionId), revision: gmail.monitoringRevision
  };
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(duration)]);
  const check = async () => {
    if (deadline.aborted) throw new DiscoveryFailure('timeout');
    const current = await GmailConnectionModel.findOne(guard).select(accessFields);
    if (!current || !authorizedSource(owner, current, gmail) ||
        !await HouseholdModel.exists({ _id: owner.householdId, ownerUserId: owner.userId }) ||
        !await SourceModel.exists({ ...filter, 'contentApproval._id': contentApproval._id,
          'contentApproval.revision': gmail.monitoringRevision, 'gmail.availability': 'referenced' })) {
      throw new DiscoveryFailure('changed');
    }
    if (deadline.aborted) throw new DiscoveryFailure('timeout');
  };

  try {
    await check();
    const messages = await prepareGmailMessages(connection, () => guard, deadline, duration);
    const provider = contentProvider(messages, gmail.messageId, deadline, check);
    const verify = async () => {
      const metadata = await provider.metadata();
      if (!metadata) throw new ContentFailure('GMAIL_MESSAGE_UNAVAILABLE');
      const candidate = parseCandidate(gmail.messageId, metadata, {
        from: gmail.receivedAt, until: new Date(gmail.receivedAt.getTime() + 1)
      });
      if (!candidate || !isGmailMessageEligible(connection, context, candidate)) throw new DiscoveryFailure('changed');
      return candidate;
    };
    const candidate = await verify();
    const full = await provider.full();
    if (!full) throw new ContentFailure('GMAIL_MESSAGE_UNAVAILABLE');
    if (full.id !== gmail.messageId || !full.payload) throw new DiscoveryFailure('provider_unavailable');
    const labelIds = full.labelIds ?? [];
    if (labelIds.includes('SPAM') || labelIds.includes('TRASH') ||
        !isGmailMessageEligible(connection, context, { ...candidate, labelIds })) throw new DiscoveryFailure('changed');
    const message = readMessage(full.payload, source._id.toString());
    if (!download) {
      const text = await message.bodyText(partId => provider.part(partId, 400 * 1024));
      const result = {
        id: source._id.toString(), text, attachments: message.attachments.map(part => part.info),
        display: gmailDisplay(full.payload, candidate.senderEmail, gmail)
      };
      await verify();
      await check();
      return { content: result } as const;
    }

    const file = message.attachments.find(part => part.info.id === download.attachmentId);
    if (!file || file.info.status === 'unavailable') throw new ContentFailure('ATTACHMENT_NOT_FOUND');
    if (file.info.status === 'too_large') throw new UploadError('PAYLOAD_TOO_LARGE');
    if (file.info.status !== 'unverified') throw new UploadError('UNSUPPORTED_FILE_TYPE');
    if (!download.scanner) throw new UploadError('SCANNER_UNAVAILABLE');
    const body = file.body.attachmentId ? await provider.part(file.body.attachmentId) : file.body;
    if (!body) throw new ContentFailure('ATTACHMENT_NOT_FOUND');
    const bytes = decodePart(body, fileLimit);
    if (file.info.sizeBytes !== null && bytes.length !== file.info.sizeBytes) throw new UploadError('FILE_UNREADABLE');
    const { displayName, contentType } = file.info;
    await validateUpload({ bytes, displayName, contentType });
    await check();
    await scan(bytes, download.scanner, deadline);
    await verify();
    await check();
    return { file: { bytes, displayName, contentType } } as const;
  } catch (error) {
    if (error instanceof DiscoveryFailure && error.reason === 'reconnect_required') {
      await GmailConnectionModel.updateOne(guard, {
        $set: { status: 'reconnect_required', reconnectReason: error.reconnectReason }, $inc: { monitoringRevision: 1 },
        $unset: { monitoringApproval: 1, syncState: 1 }
      });
    }
    throw error;
  }
}
