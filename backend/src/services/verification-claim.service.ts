import { Types } from 'mongoose';
import path from 'node:path';
import { privateUploadDirectory } from '../config/uploads';
import {
  AdminActivityModel,
  CarbonAssessmentModel,
  NotificationModel,
  ProductModel,
  RegistrationApplicationModel,
  SupplierCompanyProfileModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
  VerificationClaimModel,
  VerificationClaim,
  VerificationRecordModel,
} from '../models';
import { ensureAcceptedProductQr } from './qr.service';
import { submitProduct } from './supplier.service';

type ClaimStatus =
  | 'PENDING_ASSIGNMENT'
  | 'ASSIGNED'
  | 'IN_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'RESUBMITTED';

const activeStatuses: ClaimStatus[] = ['PENDING_ASSIGNMENT', 'ASSIGNED', 'IN_REVIEW'];

function serviceError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

function oid(value: string): Types.ObjectId {
  return new Types.ObjectId(value);
}

function errorCode(error: unknown): number | undefined {
  return typeof error === 'object' && error !== null && 'code' in error &&
    typeof error.code === 'number' ? error.code : undefined;
}

async function notify(input: {
  recipientUserId: Types.ObjectId;
  type: 'registration' | 'product' | 'verification' | 'system';
  title: string;
  message: string;
  claimId: Types.ObjectId;
  productId: Types.ObjectId;
  key: string;
}) {
  try {
    await NotificationModel.findOneAndUpdate(
      { dedupeKey: input.key },
      {
        $setOnInsert: {
          recipientUserId: input.recipientUserId,
          type: input.type,
          title: input.title,
          message: input.message,
          verificationClaimId: input.claimId,
          productId: input.productId,
          dedupeKey: input.key,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (errorCode(error) !== 11000) throw error;
  }
}

async function notifyAdmins(input: {
  title: string;
  message: string;
  claimId: Types.ObjectId;
  productId: Types.ObjectId;
  key: string;
}) {
  const admins = await UserModel.find({ role: 'ORGANIZATION_ADMIN', accountStatus: 'APPROVED' })
    .select('_id')
    .lean();
  await Promise.all(admins.map((admin) => notify({
    recipientUserId: admin._id,
    type: 'verification',
    ...input,
    key: `${input.key}:${admin._id.toString()}`,
  })));
}

async function eligibleVerifierUsers() {
  const users = await UserModel.find({ role: 'THIRD_PARTY_VERIFIER', accountStatus: 'APPROVED' })
    .select('_id fullName email companyName createdByAdminId')
    .lean();
  if (!users.length) return [];
  const ids = users.map((user) => user._id);
  const [applications, managedActivityIds] = await Promise.all([
    RegistrationApplicationModel.find({
      applicantUserId: { $in: ids },
      requestedRole: 'THIRD_PARTY_VERIFIER',
    }).select('applicantUserId status').lean(),
    AdminActivityModel.distinct('targetUserId', {
      targetUserId: { $in: ids },
      type: 'VERIFIER_CREATED',
    }),
  ]);
  const applicationByUser = new Map(applications.map((application) => [
    application.applicantUserId.toString(),
    application.status,
  ]));
  const managedIds = new Set(managedActivityIds.map((id) => id.toString()));
  return users.filter((user) => {
    const applicationStatus = applicationByUser.get(user._id.toString());
    if (applicationStatus) return applicationStatus === 'APPROVED';
    return Boolean(user.createdByAdminId) || managedIds.has(user._id.toString());
  });
}

async function notifyEligibleVerifiers(input: {
  claimId: Types.ObjectId;
  productId: Types.ObjectId;
  cycle: number;
  productName: string;
  supplierName: string;
  submittedAt: Date;
}) {
  const verifiers = await eligibleVerifierUsers();
  await Promise.all(verifiers.map((verifier) => notify({
    recipientUserId: verifier._id,
    type: 'verification',
    title: 'New product verification request',
    message: `Product ${input.productName} (claim ${input.claimId.toString()}) from ${input.supplierName} was submitted for verification on ${input.submittedAt.toISOString()}. Open the assigned-claims page to review the request.`,
    claimId: input.claimId,
    productId: input.productId,
    key: `claim:${input.claimId.toString()}:cycle:${input.cycle}:submitted:verifier:${verifier._id.toString()}`,
  })));
}

function assessmentEvidenceIds(assessment: {
  electricity: { evidenceDocumentIds: Types.ObjectId[] };
  fuels: Array<{ evidenceDocumentIds: Types.ObjectId[] }>;
  materials: Array<{ evidenceDocumentIds: Types.ObjectId[] }>;
  transportation: Array<{ evidenceDocumentIds: Types.ObjectId[] }>;
  waste: { evidenceDocumentIds: Types.ObjectId[] };
  water: { evidenceDocumentIds: Types.ObjectId[] };
}): Types.ObjectId[] {
  return [
    ...assessment.electricity.evidenceDocumentIds,
    ...assessment.fuels.flatMap((item) => item.evidenceDocumentIds),
    ...assessment.materials.flatMap((item) => item.evidenceDocumentIds),
    ...assessment.transportation.flatMap((item) => item.evidenceDocumentIds),
    ...assessment.waste.evidenceDocumentIds,
    ...assessment.water.evidenceDocumentIds,
  ];
}

export async function submitVerificationClaim(supplierId: string, productId: string) {
  const product = await ProductModel.findOne({ _id: productId, supplierId });
  if (!product) throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');

  const previous = await VerificationClaimModel.findOne({ productId, supplierId })
    .sort({ cycle: -1 })
    .lean();
  if (previous && activeStatuses.includes(previous.status)) {
    throw serviceError(409, 'CLAIM_ALREADY_ACTIVE', 'This product already has an active verification claim.');
  }
  if (previous?.status === 'VERIFIED') {
    throw serviceError(409, 'CLAIM_ALREADY_VERIFIED', 'This product has already completed verification.');
  }

  const previousProductStatus = product.status;
  const submission = await submitProduct(supplierId, productId);
  const assessment = await CarbonAssessmentModel.findOne({
    _id: submission.carbonAssessment._id,
    productId,
    supplierId,
  }).lean();
  if (!assessment) {
    throw serviceError(409, 'CARBON_ASSESSMENT_REQUIRED', 'The submitted product assessment could not be resolved.');
  }
  const sustainabilityClaims = await SustainabilityClaimModel.find({ productId, supplierId }).select('evidenceDocumentIds').lean();
  const allEvidenceIds = [...new Set([
    ...submission.documentIds,
    ...sustainabilityClaims.flatMap((claim) => claim.evidenceDocumentIds.map((id) => id.toString())),
    ...assessmentEvidenceIds(assessment).map((id) => id.toString()),
  ])];
  const evidenceDocuments = allEvidenceIds.length
    ? await UploadedDocumentModel.find({
      _id: { $in: allEvidenceIds },
      productId,
      supplierId,
      kind: 'EVIDENCE',
    }).select('_id').lean()
    : [];
  const claimId = new Types.ObjectId();
  const cycle = (previous?.cycle ?? 0) + 1;
  try {
    const claim = await VerificationClaimModel.create({
      _id: claimId,
      productId,
      supplierId,
      carbonAssessmentId: assessment._id,
      evidenceDocumentIds: evidenceDocuments.map((document) => document._id),
      status: 'PENDING_ASSIGNMENT',
      cycle,
      submittedAt: new Date(),
      history: [{
        action: previous ? 'RESUBMITTED' : 'SUBMITTED',
        actorUserId: oid(supplierId),
        fromStatus: previous?.status,
        toStatus: 'PENDING_ASSIGNMENT',
        at: new Date(),
      }],
    });
    const linked = await ProductModel.updateOne(
      { _id: productId, supplierId, status: 'PENDING', verificationClaimId: { $exists: false } },
      { $set: { verificationClaimId: claim._id } },
    );
    if (linked.matchedCount !== 1) {
      await claim.deleteOne();
      throw serviceError(409, 'PRODUCT_SUBMISSION_CHANGED', 'The product changed while its verification claim was being submitted. Reload and retry.');
    }

    const supplier = await UserModel.findById(supplierId).select('fullName companyName').lean();
    const submittedAt = claim.submittedAt;
    await Promise.all([
      notify({
        recipientUserId: oid(supplierId),
        type: 'verification',
        title: 'Verification claim submitted',
        message: `${product.name} was submitted for administrator assignment.`,
        claimId: claim._id,
        productId: product._id,
        key: `claim:${claim.id}:cycle:${cycle}:submitted:supplier:${supplierId}`,
      }),
      notifyAdmins({
        title: 'New verification claim',
        message: `${product.name} is awaiting verifier assignment.`,
        claimId: claim._id,
        productId: product._id,
        key: `claim:${claim.id}:cycle:${cycle}:submitted:admin`,
      }),
      notifyEligibleVerifiers({
        claimId: claim._id,
        productId: product._id,
        cycle,
        productName: product.name,
        supplierName: supplier?.companyName ?? supplier?.fullName ?? 'Supplier unavailable',
        submittedAt,
      }),
    ]);
    return getSupplierVerificationClaim(supplierId, claim.id);
  } catch (error) {
    await ProductModel.updateOne(
      { _id: productId, supplierId, status: 'PENDING', verificationClaimId: { $exists: false } },
      { $set: { status: previousProductStatus }, $unset: { submittedAt: 1 } },
    );
    if (errorCode(error) !== 11000) throw error;
    throw serviceError(409, 'CLAIM_ALREADY_ACTIVE', 'This product already has an active verification claim.');
  }
}

export async function resubmitVerificationClaim(supplierId: string, claimId: string) {
  const claim = await VerificationClaimModel.findOne({ _id: claimId, supplierId });
  if (!claim) throw serviceError(404, 'VERIFICATION_CLAIM_NOT_FOUND', 'Verification claim not found.');
  if (claim.status !== 'REJECTED') {
    throw serviceError(409, 'CLAIM_NOT_RESUBMITTABLE', 'Only a rejected verification claim can be resubmitted.');
  }
  const claimed = await VerificationClaimModel.findOneAndUpdate(
    { _id: claim._id, supplierId, status: 'REJECTED' },
    {
      $set: { status: 'RESUBMITTED' },
      $push: {
        history: {
          action: 'RESUBMITTED',
          actorUserId: oid(supplierId),
          fromStatus: 'REJECTED',
          toStatus: 'RESUBMITTED',
          at: new Date(),
        },
      },
      $unset: { assignedVerifierId: 1, assignedByAdminId: 1, assignedAt: 1, review: 1 },
      $inc: { cycle: 1 },
    },
    { new: true },
  );
  if (!claimed) throw serviceError(409, 'CLAIM_NOT_RESUBMITTABLE', 'The claim was updated by another request. Reload and try again.');

  try {
    await ProductModel.updateOne({ _id: claim.productId, supplierId, status: 'REJECTED' }, { $set: { status: 'REVISION_REQUIRED' } });
    await submitProduct(supplierId, claim.productId.toString(), { allowVerificationClaimResubmission: true });
    const updated = await VerificationClaimModel.findOneAndUpdate(
      { _id: claim._id, supplierId, status: 'RESUBMITTED' },
      {
        $set: {
          status: 'PENDING_ASSIGNMENT',
          submittedAt: new Date(),
          evidenceDocumentIds: await getCurrentEvidenceIds(claim.productId.toString(), supplierId, claim.carbonAssessmentId.toString()),
        },
        $push: {
          history: {
            action: 'RESUBMITTED',
            actorUserId: oid(supplierId),
            fromStatus: 'RESUBMITTED',
            toStatus: 'PENDING_ASSIGNMENT',
            at: new Date(),
          },
        },
      },
      { new: true },
    );
    if (!updated) throw serviceError(409, 'CLAIM_RESUBMIT_FAILED', 'The claim could not be returned to the assignment queue.');
    const product = await ProductModel.findOne({ _id: claim.productId, supplierId }).select('name').lean();
    if (product) {
      const supplier = await UserModel.findById(supplierId).select('fullName companyName').lean();
      await Promise.all([
        notify({
          recipientUserId: oid(supplierId),
          type: 'verification',
          title: 'Verification claim resubmitted',
          message: `${product.name} was returned to the verifier review queue.`,
          claimId: updated._id,
          productId: updated.productId,
          key: `claim:${updated.id}:cycle:${updated.cycle}:resubmitted:supplier:${supplierId}`,
        }),
        notifyAdmins({
          title: 'Verification claim resubmitted',
          message: `${product.name} is awaiting verifier review.`,
          claimId: updated._id,
          productId: updated.productId,
          key: `claim:${updated.id}:cycle:${updated.cycle}:resubmitted:admin`,
        }),
        notifyEligibleVerifiers({
          claimId: updated._id,
          productId: updated.productId,
          cycle: updated.cycle,
          productName: product.name,
          supplierName: supplier?.companyName ?? supplier?.fullName ?? 'Supplier unavailable',
          submittedAt: updated.submittedAt,
        }),
      ]);
    }
    return getSupplierVerificationClaim(supplierId, claim.id);
  } catch (error) {
    await VerificationClaimModel.updateOne(
      { _id: claim._id, supplierId, status: 'RESUBMITTED' },
      {
        $set: { status: 'REJECTED', ...(claim.review ? { review: claim.review } : {}) },
      },
    );
    await ProductModel.updateOne({ _id: claim.productId, supplierId, status: 'PENDING' }, { $set: { status: 'REJECTED' } });
    throw error;
  }
}

async function getCurrentEvidenceIds(productId: string, supplierId: string, assessmentId: string): Promise<Types.ObjectId[]> {
  const [product, assessment, claims] = await Promise.all([
    ProductModel.findOne({ _id: productId, supplierId }).select('documentIds').lean(),
    CarbonAssessmentModel.findOne({ _id: assessmentId, productId, supplierId }).lean(),
    SustainabilityClaimModel.find({ productId, supplierId }).select('evidenceDocumentIds').lean(),
  ]);
  if (!product || !assessment) throw serviceError(409, 'CLAIM_EVIDENCE_UNAVAILABLE', 'Product evidence or Carbon Assessment is unavailable.');
  const ids = [...new Set([
    ...product.documentIds.map(String),
    ...claims.flatMap((claim) => claim.evidenceDocumentIds.map(String)),
    ...assessmentEvidenceIds(assessment).map(String),
  ])];
  if (!ids.length) return [];
  const documents = await UploadedDocumentModel.find({
    _id: { $in: ids },
    productId,
    supplierId,
    kind: 'EVIDENCE',
  }).select('_id').lean();
  return documents.map((document) => document._id);
}

export async function listSupplierVerificationClaims(supplierId: string) {
  const claims = await VerificationClaimModel.find({ supplierId }).sort({ updatedAt: -1 }).lean();
  return summarizeClaims(claims);
}

export async function getSupplierVerificationClaim(supplierId: string, claimId: string) {
  const claim = await VerificationClaimModel.findOne({ _id: claimId, supplierId }).lean();
  if (!claim) throw serviceError(404, 'VERIFICATION_CLAIM_NOT_FOUND', 'Verification claim not found.');
  return getClaimDetails(claim);
}

export async function listAdminVerificationClaims(status?: ClaimStatus) {
  const claims = await VerificationClaimModel.find(status ? { status } : {}).sort({ updatedAt: -1 }).limit(500).lean();
  return summarizeClaims(claims);
}

export async function getAdminVerificationClaim(claimId: string) {
  const claim = await VerificationClaimModel.findById(claimId).lean();
  if (!claim) throw serviceError(404, 'VERIFICATION_CLAIM_NOT_FOUND', 'Verification claim not found.');
  return getClaimDetails(claim);
}

export async function listAssignedVerificationClaims(verifierId: string, status?: ClaimStatus) {
  const claims = await VerificationClaimModel.find({
    $or: [
      { status: 'PENDING_ASSIGNMENT' },
      { assignedVerifierId: verifierId, status: { $in: ['ASSIGNED', 'IN_REVIEW', 'VERIFIED', 'REJECTED'] } },
    ],
    ...(status ? { status } : {}),
  }).sort({ updatedAt: -1 }).limit(500).lean();
  return summarizeClaims(claims);
}

export async function getAssignedVerificationClaim(verifierId: string, claimId: string) {
  const claim = await VerificationClaimModel.findOne({
    _id: claimId,
    $or: [
      { status: 'PENDING_ASSIGNMENT' },
      { assignedVerifierId: verifierId, status: { $in: ['ASSIGNED', 'IN_REVIEW', 'VERIFIED', 'REJECTED'] } },
    ],
  }).lean();
  if (!claim) throw serviceError(404, 'VERIFICATION_CLAIM_NOT_FOUND', 'Assigned verification claim not found.');
  return getClaimDetails(claim);
}

export async function startAssignedClaimReview(verifierId: string, claimId: string) {
  const current = await VerificationClaimModel.findById(claimId).lean();
  if (!current) throw serviceError(404, 'VERIFICATION_CLAIM_NOT_FOUND', 'Verification claim not found.');
  const fromStatus = current.status;
  const canStartPending = fromStatus === 'PENDING_ASSIGNMENT' && !current.assignedVerifierId;
  const canStartLegacyAssignment = fromStatus === 'ASSIGNED' && current.assignedVerifierId?.toString() === verifierId;
  if (!canStartPending && !canStartLegacyAssignment) {
    throw serviceError(409, 'CLAIM_NOT_REVIEWABLE', 'This claim has already been opened for review or is no longer available.');
  }
  const now = new Date();
  const claim = await VerificationClaimModel.findOneAndUpdate(
    {
      _id: claimId,
      status: fromStatus,
      ...(canStartPending ? { assignedVerifierId: { $exists: false } } : { assignedVerifierId: oid(verifierId) }),
    },
    {
      $set: {
        status: 'IN_REVIEW',
        assignedVerifierId: oid(verifierId),
        assignedAt: now,
      },
      $push: {
        history: {
          action: 'STARTED',
          actorUserId: oid(verifierId),
          fromStatus,
          toStatus: 'IN_REVIEW',
          at: now,
        },
      },
    },
    { new: true },
  );
  if (!claim) throw serviceError(409, 'CLAIM_NOT_REVIEWABLE', 'Another verifier opened this claim first. Refresh your assigned-claims list.');
  return getClaimDetails(claim.toObject());
}

export async function decideAssignedClaim(input: {
  verifierId: string;
  claimId: string;
  decision: 'VERIFIED' | 'REJECTED';
  comments: string;
  rejectionReason?: string;
}) {
  const claim = await VerificationClaimModel.findOne({
    _id: input.claimId,
    assignedVerifierId: input.verifierId,
    status: 'IN_REVIEW',
  }).lean();
  if (!claim) throw serviceError(409, 'CLAIM_NOT_REVIEWABLE', 'Only a claim currently assigned to you and in review can receive a decision.');
  const product = await ProductModel.findOne({ _id: claim.productId, supplierId: claim.supplierId });
  if (!product) throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Claim product not found.');
  const [supplier, verifier] = await Promise.all([
    UserModel.findById(claim.supplierId).select('fullName companyName').lean(),
    UserModel.findById(input.verifierId).select('fullName').lean(),
  ]);
  if (!supplier) throw serviceError(404, 'SUPPLIER_NOT_FOUND', 'Claim supplier not found.');
  if (!verifier) throw serviceError(404, 'VERIFIER_NOT_FOUND', 'Assigned verifier account was not found.');

  const decisionRecord = await VerificationRecordModel.create({
    productId: product._id,
    productName: product.name,
    supplierId: claim.supplierId,
    supplierName: supplier.companyName ?? supplier.fullName,
    verifierId: oid(input.verifierId),
    decision: input.decision === 'VERIFIED' ? 'ACCEPTED' : 'REJECTED',
    claimDecisions: [],
    remarks: input.comments,
    decidedAt: new Date(),
  });
  const now = new Date();
  const updated = await VerificationClaimModel.findOneAndUpdate(
    { _id: claim._id, assignedVerifierId: input.verifierId, status: 'IN_REVIEW' },
    {
      $set: {
        status: input.decision,
        review: {
          verifierId: oid(input.verifierId),
          comments: input.comments,
          ...(input.rejectionReason ? { rejectionReason: input.rejectionReason } : {}),
          decidedAt: now,
        },
      },
      $push: {
        history: {
          action: input.decision,
          actorUserId: oid(input.verifierId),
          fromStatus: 'IN_REVIEW',
          toStatus: input.decision,
          verifierId: oid(input.verifierId),
          comments: input.comments,
          ...(input.rejectionReason ? { reason: input.rejectionReason } : {}),
          at: now,
        },
      },
    },
    { new: true },
  );
  if (!updated) {
    await VerificationRecordModel.deleteOne({ _id: decisionRecord._id });
    throw serviceError(409, 'CLAIM_ALREADY_DECIDED', 'The claim was already decided or reassigned.');
  }
  product.status = input.decision === 'VERIFIED' ? 'ACCEPTED' : 'REJECTED';
  product.verificationHistory ??= [];
  product.verificationHistory.push(decisionRecord._id);
  try {
    await product.save();
  } catch (error) {
    await VerificationClaimModel.updateOne(
      { _id: updated._id, status: input.decision, 'review.verifierId': oid(input.verifierId) },
      { $set: { status: 'IN_REVIEW' }, $unset: { review: 1 }, $pull: { history: { actorUserId: oid(input.verifierId), at: now } } },
    );
    await VerificationRecordModel.deleteOne({ _id: decisionRecord._id });
    throw error;
  }
  if (input.decision === 'VERIFIED') await ensureAcceptedProductQr(product.id);

  const productName = product.name;
  const notifyWork = [
    notify({
      recipientUserId: oid(claim.supplierId.toString()),
      type: 'verification',
      title: input.decision === 'VERIFIED' ? 'Product verification complete' : 'Verification claim rejected',
      message: input.decision === 'VERIFIED'
        ? `${productName} was verified. ${input.comments}`
        : `${productName} was rejected. Reason: ${input.rejectionReason}. ${input.comments}`,
      claimId: updated._id,
      productId: updated.productId,
      key: `claim:${updated.id}:cycle:${updated.cycle}:decision:supplier:${input.decision}`,
    }),
    notifyAdmins({
      title: input.decision === 'VERIFIED' ? 'Verification claim verified' : 'Verification claim rejected',
      message: `${productName} was ${input.decision.toLowerCase()} by ${verifier.fullName}.`,
      claimId: updated._id,
      productId: updated.productId,
      key: `claim:${updated.id}:cycle:${updated.cycle}:decision:admin:${input.decision}`,
    }),
  ];
  await Promise.all(notifyWork);
  return getClaimDetails(updated.toObject());
}

export async function getAssignedClaimDocument(verifierId: string, claimId: string, documentId: string) {
  const claim = await VerificationClaimModel.findOne({
    _id: claimId,
    $or: [
      { status: 'PENDING_ASSIGNMENT' },
      { assignedVerifierId: verifierId, status: { $in: ['ASSIGNED', 'IN_REVIEW', 'VERIFIED', 'REJECTED'] } },
    ],
    evidenceDocumentIds: oid(documentId),
  }).lean();
  if (!claim) throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Evidence document is not available for this assigned claim.');
  const document = await UploadedDocumentModel.findOne({
    _id: documentId,
    productId: claim.productId,
    supplierId: claim.supplierId,
    kind: 'EVIDENCE',
  }).lean();
  if (!document) throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Evidence document not found.');
  return {
    fileName: document.fileName,
    contentType: document.contentType,
    absolutePath: path.join(privateUploadDirectory, document.storageKey),
  };
}

export async function getAdminClaimDocument(claimId: string, documentId: string) {
  const claim = await VerificationClaimModel.findOne({
    _id: claimId,
    evidenceDocumentIds: oid(documentId),
  }).lean();
  if (!claim) throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Evidence document is not linked to this verification claim.');
  const document = await UploadedDocumentModel.findOne({
    _id: documentId,
    productId: claim.productId,
    supplierId: claim.supplierId,
    kind: 'EVIDENCE',
  }).lean();
  if (!document) throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Evidence document not found.');
  return {
    fileName: document.fileName,
    contentType: document.contentType,
    absolutePath: path.join(privateUploadDirectory, document.storageKey),
  };
}

export async function listNotifications(userId: string) {
  const notifications = await NotificationModel.find({ recipientUserId: userId }).sort({ createdAt: -1 }).limit(100).lean();
  return {
    unreadCount: notifications.filter((notification) => !notification.readAt).length,
    notifications: notifications.map((notification) => ({
      id: notification._id.toString(),
      type: notification.type,
      title: notification.title,
      message: notification.message,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
      verificationClaimId: notification.verificationClaimId?.toString(),
      productId: notification.productId?.toString(),
    })),
  };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const notification = await NotificationModel.findOneAndUpdate(
    { _id: notificationId, recipientUserId: userId, readAt: { $exists: false } },
    { $set: { readAt: new Date() } },
    { new: true },
  ).lean();
  if (notification) return notification;
  const existing = await NotificationModel.findOne({ _id: notificationId, recipientUserId: userId }).lean();
  if (!existing) throw serviceError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  return existing;
}

async function summarizeClaims(claims: Array<{
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  supplierId: Types.ObjectId;
  status: ClaimStatus;
  cycle: number;
  submittedAt: Date;
  assignedVerifierId?: Types.ObjectId;
  assignedAt?: Date;
  review?: VerificationClaim['review'];
}>) {
  const productIds = [...new Set(claims.map((claim) => claim.productId.toString()))].map(oid);
  const supplierIds = [...new Set(claims.map((claim) => claim.supplierId.toString()))].map(oid);
  const verifierIds = [...new Set(claims.flatMap((claim) => claim.assignedVerifierId ? [claim.assignedVerifierId.toString()] : []))].map(oid);
  const [products, suppliers, verifiers] = await Promise.all([
    ProductModel.find({ _id: { $in: productIds } }).select('name').lean(),
    UserModel.find({ _id: { $in: supplierIds } }).select('fullName companyName').lean(),
    UserModel.find({ _id: { $in: verifierIds } }).select('fullName companyName').lean(),
  ]);
  const productById = new Map(products.map((product) => [product._id.toString(), product]));
  const supplierById = new Map(suppliers.map((supplier) => [supplier._id.toString(), supplier]));
  const verifierById = new Map(verifiers.map((verifier) => [verifier._id.toString(), verifier]));
  return claims.map((claim) => {
    const product = productById.get(claim.productId.toString());
    const supplier = supplierById.get(claim.supplierId.toString());
    const verifier = claim.assignedVerifierId ? verifierById.get(claim.assignedVerifierId.toString()) : undefined;
    return {
      id: claim._id.toString(),
      productId: claim.productId.toString(),
      productName: product?.name ?? 'Product unavailable',
      supplierId: claim.supplierId.toString(),
      supplierName: supplier?.companyName ?? supplier?.fullName ?? 'Supplier unavailable',
      status: claim.status,
      cycle: claim.cycle,
      submittedAt: claim.submittedAt,
      assignedAt: claim.assignedAt,
      assignedVerifier: verifier ? { id: verifier._id.toString(), name: verifier.fullName, organization: verifier.companyName } : null,
      review: claim.review,
    };
  });
}

async function getClaimDetails(claim: {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  supplierId: Types.ObjectId;
  carbonAssessmentId: Types.ObjectId;
  evidenceDocumentIds: Types.ObjectId[];
  status: ClaimStatus;
  cycle: number;
  submittedAt: Date;
  assignedVerifierId?: Types.ObjectId;
  assignedByAdminId?: Types.ObjectId;
  assignedAt?: Date;
  review?: VerificationClaim['review'];
  history: VerificationClaim['history'];
}) {
  const [product, supplier, profile, registration, assessment, documents, claims, historyActors] = await Promise.all([
    ProductModel.findOne({ _id: claim.productId, supplierId: claim.supplierId }).lean(),
    UserModel.findById(claim.supplierId).select('fullName email companyName').lean(),
    SupplierCompanyProfileModel.findOne({ userId: claim.supplierId }).lean(),
    RegistrationApplicationModel.findOne({ applicantUserId: claim.supplierId })
      .select('profile organizationName')
      .lean(),
    CarbonAssessmentModel.findOne({
      _id: claim.carbonAssessmentId,
      productId: claim.productId,
      supplierId: claim.supplierId,
    }).lean(),
    UploadedDocumentModel.find({
      _id: { $in: claim.evidenceDocumentIds },
      productId: claim.productId,
      supplierId: claim.supplierId,
      kind: 'EVIDENCE',
    }).select('-storageKey').lean(),
    SustainabilityClaimModel.find({ productId: claim.productId, supplierId: claim.supplierId }).lean(),
    UserModel.find({ _id: { $in: claim.history.map((entry) => entry.actorUserId) } }).select('fullName').lean(),
  ]);
  if (!product || !supplier) throw serviceError(404, 'CLAIM_CONTEXT_NOT_FOUND', 'Claim product or supplier information is unavailable.');
  const summary = (await summarizeClaims([claim]))[0];
  const actorById = new Map(historyActors.map((actor) => [actor._id.toString(), actor.fullName]));
  return {
    ...summary,
    product: {
      id: product._id.toString(),
      name: product.name,
      description: product.description,
      category: product.category,
      brandName: product.brandName,
      productCode: product.productCode,
      specifications: product.specifications,
      manufacturingLocation: product.manufacturingLocation,
      materials: product.materials,
      manufacturingProcess: product.manufacturingProcess,
      productionDetails: product.productionDetails,
      status: product.status,
    },
    supplier: {
      id: supplier._id.toString(),
      name: profile?.contactPerson ?? supplier.fullName,
      email: profile?.contactEmail ?? supplier.email,
      companyName: profile?.companyName ?? supplier.companyName,
      registrationNumber: profile?.registrationNumber,
      description: profile?.description,
      businessCategory: profile?.businessCategory,
      address: profile?.address,
      contactPhone: profile?.contactPhone,
      website: profile?.website,
      applicationProfile: registration?.profile,
    },
    carbonAssessment: assessment,
    claims: claims.map((item) => ({
      id: item._id.toString(),
      title: item.title,
      description: item.description,
      category: item.category,
      supportingExplanation: item.supportingExplanation,
      status: item.status,
      evidenceDocumentIds: item.evidenceDocumentIds.map((id) => id.toString()),
    })),
    evidence: documents.map((document) => ({
      id: document._id.toString(),
      fileName: document.fileName,
      contentType: document.contentType,
      size: document.size,
      category: document.category,
      claimId: document.claimId?.toString(),
      activitySection: document.activitySection,
    })),
    assignment: {
      verifierId: claim.assignedVerifierId?.toString(),
      assignedByAdminId: claim.assignedByAdminId?.toString(),
      assignedAt: claim.assignedAt,
    },
    history: claim.history.map((entry) => ({
      action: entry.action,
      actorUserId: entry.actorUserId.toString(),
      actorName: actorById.get(entry.actorUserId.toString()) ?? 'User',
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      verifierId: entry.verifierId?.toString(),
      previousVerifierId: entry.previousVerifierId?.toString(),
      comments: entry.comments,
      reason: entry.reason,
      at: entry.at,
    })),
  };
}
