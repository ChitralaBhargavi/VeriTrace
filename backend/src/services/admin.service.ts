import {
  AccountStatus,
  AdminActivityModel,
  ProductModel,
  ProductStatus,
  RegistrationApplicationModel,
  RegistrationDocumentModel,
  UserModel,
  UserRole,
} from '../models';

const publicUserFields = 'fullName email companyName role accountStatus createdAt';

function toAdminUser(user: {
  _id: { toString(): string };
  fullName: string;
  email: string;
  companyName?: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt?: Date;
}) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    ...(user.companyName ? { companyName: user.companyName } : {}),
    role: user.role,
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
  };
}

export async function getDashboardSummary() {
  const [
    totalUsers,
    pendingRegistrations,
    approvedUsers,
    rejectedUsers,
    totalSuppliers,
    totalProducts,
    productsPendingVerification,
    recentlyRegisteredUsers,
  ] = await Promise.all([
    UserModel.countDocuments(),
    UserModel.countDocuments({ role: { $in: ['SUPPLIER', 'THIRD_PARTY_VERIFIER'] }, accountStatus: 'PENDING' }),
    UserModel.countDocuments({ accountStatus: 'APPROVED' }),
    UserModel.countDocuments({ accountStatus: 'REJECTED' }),
    UserModel.countDocuments({ role: 'SUPPLIER' }),
    ProductModel.countDocuments(),
    ProductModel.countDocuments({ status: { $in: ['PENDING', 'UNDER_REVIEW'] } }),
    UserModel.find().select(publicUserFields).sort({ createdAt: -1 }).limit(8).lean(),
  ]);

  return {
    counts: {
      totalUsers,
      pendingRegistrations,
      approvedUsers,
      rejectedUsers,
      totalSuppliers,
      totalProducts,
      productsPendingVerification,
    },
    recentlyRegisteredUsers: recentlyRegisteredUsers.map(toAdminUser),
  };
}

export async function listUsers(input: {
  search?: string;
  role?: UserRole;
  accountStatus?: AccountStatus;
}) {
  const filter: Record<string, unknown> = {};
  if (input.role) {
    filter['role'] = input.role;
  }
  if (input.accountStatus) {
    filter['accountStatus'] = input.accountStatus;
  }
  if (input.search) {
    const escaped = input.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter['$or'] = [
      { fullName: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }

  const users = await UserModel.find(filter)
    .select(publicUserFields)
    .sort({ createdAt: -1 })
    .limit(250)
    .lean();
  return users.map(toAdminUser);
}

export async function listRegistrations(input: {
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';
  role?: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';
  search?: string;
} = {}) {
  const applications = await RegistrationApplicationModel.find({
    ...(input.status ? { status: input.status } : {}),
    ...(input.role ? { requestedRole: input.role } : {}),
  }).sort({ submittedAt: -1 }).lean();
  const search = input.search?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const userIds = applications.map((application) => application.applicantUserId);
  const [users, documents] = await Promise.all([
    UserModel.find({ _id: { $in: userIds } }).select(publicUserFields).lean(),
    RegistrationDocumentModel.aggregate<{ _id: string; count: number }>([
      { $match: { applicantUserId: { $in: userIds } } },
      { $group: { _id: { $toString: '$applicantUserId' }, count: { $sum: 1 } } },
    ]),
  ]);
  const userById = new Map(users.map((user) => [user._id.toString(), user]));
  const documentCountByUser = new Map(documents.map((document) => [document._id, document.count]));
  const result = applications.flatMap((application) => {
    const user = userById.get(application.applicantUserId.toString());
    if (!user) return [];
    if (search && !new RegExp(search, 'i').test(`${user.fullName} ${user.email} ${application.organizationName}`)) return [];
    return [{
      ...toAdminUser(user),
      requestedRole: application.requestedRole,
      applicationStatus: application.status,
      organizationName: application.organizationName,
      submittedAt: application.submittedAt,
      documentCount: documentCountByUser.get(application.applicantUserId.toString()) ?? 0,
      reviewedAt: application.reviewedAt,
    }];
  });

  if ((!input.status || input.status === 'PENDING') && (!input.role || input.role === 'SUPPLIER')) {
    const legacyFilter: Record<string, unknown> = {
      role: 'SUPPLIER',
      accountStatus: 'PENDING',
      _id: { $nin: userIds },
    };
    if (search) {
      legacyFilter['$or'] = [
        { fullName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
      ];
    }
    const legacy = await UserModel.find(legacyFilter).select(publicUserFields).sort({ createdAt: 1 }).lean();
    result.push(...legacy.map((user) => ({
      ...toAdminUser(user),
      requestedRole: 'SUPPLIER' as const,
      applicationStatus: 'PENDING' as const,
      organizationName: user.companyName ?? '',
      submittedAt: user.createdAt ?? new Date(0),
      documentCount: 0,
      reviewedAt: undefined,
    })));
  }
  return result;
}

export async function getRegistrationDetails(userId: string) {
  const [application, user, documents] = await Promise.all([
    RegistrationApplicationModel.findOne({ applicantUserId: userId }).lean(),
    UserModel.findById(userId).select(publicUserFields).lean(),
    RegistrationDocumentModel.find({ applicantUserId: userId })
      .select('fileName contentType size category uploadedAt')
      .sort({ uploadedAt: 1 })
      .lean(),
  ]);
  if (!application || !user) return null;
  const reviewer = application.reviewedBy
    ? await UserModel.findById(application.reviewedBy).select('fullName email').lean()
    : null;
  return {
    user: toAdminUser(user),
    application: {
      requestedRole: application.requestedRole,
      organizationName: application.organizationName,
      profile: application.profile,
      status: application.status,
      submittedAt: application.submittedAt,
      reviewedBy: reviewer ? {
        id: application.reviewedBy?.toString(),
        fullName: reviewer.fullName,
        email: reviewer.email,
      } : undefined,
      reviewedAt: application.reviewedAt,
      rejectionReason: application.rejectionReason,
      internalReviewNote: application.internalReviewNote,
      emailStatus: application.emailStatus,
      emailError: application.emailError,
    },
    documents: documents.map((document) => ({
      id: document._id.toString(),
      fileName: document.fileName,
      contentType: document.contentType,
      size: document.size,
      category: document.category,
      uploadedAt: document.uploadedAt,
    })),
  };
}

export async function listProducts(input: { search?: string; status?: ProductStatus }) {
  const filter: Record<string, unknown> = {};
  if (input.status) {
    filter['status'] = input.status;
  }
  if (input.search) {
    const escaped = input.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter['name'] = { $regex: escaped, $options: 'i' };
  }

  const products = await ProductModel.find(filter)
    .select('+qrPublicId')
    .sort({ createdAt: -1 })
    .limit(250)
    .lean();
  const supplierIds = products.map((product) => product.supplierId);
  const suppliers = await UserModel.find({ _id: { $in: supplierIds } })
    .select('companyName fullName email')
    .lean();
  const supplierById = new Map(suppliers.map((supplier) => [supplier._id.toString(), supplier]));

  return products.map((product) => {
    const supplier = supplierById.get(product.supplierId.toString());
    const verificationStatus =
      product.status === 'ACCEPTED'
        ? 'ACCEPTED'
        : product.status === 'REJECTED'
          ? 'REJECTED'
          : product.status === 'REVISION_REQUIRED'
            ? 'REVISION_REQUIRED'
          : ['PENDING', 'UNDER_REVIEW'].includes(product.status)
            ? 'PENDING'
            : 'NOT_SUBMITTED';

    return {
      id: product._id.toString(),
      name: product.name,
      supplier: supplier?.companyName ?? supplier?.fullName ?? 'Supplier record unavailable',
      submittedAt: product.submittedAt ?? null,
      status: product.status,
      verificationStatus,
      qrActive: product.status === 'ACCEPTED' && Boolean(product.qrPublicId),
    };
  });
}

export async function listActivity() {
  const activity = await AdminActivityModel.find()
    .sort({ createdAt: -1 })
    .limit(100)
    .select('type actorUserId targetUserId targetName targetEmail details createdAt')
    .lean();
  return activity.map((event) => ({
    id: event._id.toString(),
    type: event.type,
    actorUserId: event.actorUserId?.toString(),
    targetUserId: event.targetUserId?.toString(),
    targetName: event.targetName,
    targetEmail: event.targetEmail,
    details: event.details,
    createdAt: event.createdAt,
  }));
}
