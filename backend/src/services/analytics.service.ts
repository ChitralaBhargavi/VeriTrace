import { Types } from 'mongoose';
import {
  AdminActivityModel,
  ProductModel,
  ProductStatus,
  SupplierCompanyProfileModel,
  SustainabilityClaimModel,
  UserModel,
  UserRole,
  VerificationRecordModel,
} from '../models';

const publicProductStatuses: ProductStatus[] = [
  'PENDING',
  'UNDER_REVIEW',
  'ACCEPTED',
  'REJECTED',
  'REVISION_REQUIRED',
];

export async function getRoleAnalytics(role: UserRole, userId: string) {
  const productFilter: Record<string, unknown> = {};
  if (role === 'SUPPLIER') productFilter['supplierId'] = new Types.ObjectId(userId);
  if (role === 'SUSTAINABILITY_MANAGER') productFilter['status'] = { $in: publicProductStatuses };
  if (role === 'THIRD_PARTY_VERIFIER') {
    productFilter['status'] = { $in: publicProductStatuses };
  }

  const products = await ProductModel.find(productFilter)
    .select('name category status supplierId submittedAt createdAt updatedAt')
    .sort({ submittedAt: -1, createdAt: -1 })
    .lean();
  const productIds = products.map(({ _id }) => _id);
  const supplierIds = [...new Set(products.map(({ supplierId }) => supplierId.toString()))]
    .map((id) => new Types.ObjectId(id));

  const [users, suppliers, claims, verificationRecords, activities, userTotals] = await Promise.all([
    role === 'ORGANIZATION_ADMIN'
      ? UserModel.find().select('role accountStatus createdAt').sort({ createdAt: -1 }).lean()
      : Promise.resolve([]),
    supplierIds.length
      ? UserModel.find({ _id: { $in: supplierIds } }).select('companyName fullName').lean()
      : Promise.resolve([]),
    productIds.length
      ? SustainabilityClaimModel.find({ productId: { $in: productIds } })
          .select('productId status createdAt')
          .lean()
      : Promise.resolve([]),
    productIds.length
      ? VerificationRecordModel.find({ productId: { $in: productIds } })
          .select('productId productName supplierName decision decidedAt claimDecisions')
          .sort({ decidedAt: -1 })
          .lean()
      : Promise.resolve([]),
    role === 'ORGANIZATION_ADMIN'
      ? AdminActivityModel.find().select('type createdAt').sort({ createdAt: -1 }).lean()
      : Promise.resolve([]),
    role === 'ORGANIZATION_ADMIN'
      ? Promise.all([
          UserModel.countDocuments(),
          UserModel.countDocuments({ role: 'SUPPLIER' }),
          UserModel.countDocuments({ role: 'SUPPLIER', accountStatus: 'PENDING' }),
        ])
      : Promise.resolve([0, 0, 0]),
  ]);
  const profiles = supplierIds.length
    ? await SupplierCompanyProfileModel.find({ userId: { $in: supplierIds } })
        .select('userId companyName')
        .lean()
    : [];
  const profileById = new Map(profiles.map((profile) => [profile.userId.toString(), profile.companyName]));
  const userById = new Map(suppliers.map((supplier) => [
    supplier._id.toString(),
    supplier.companyName ?? profileById.get(supplier._id.toString()) ?? supplier.fullName,
  ]));
  const productById = new Map(products.map((product) => [product._id.toString(), product]));

  const safeProducts = products.map((product) => ({
    id: product._id.toString(),
    name: product.name,
    category: product.category,
    status: product.status,
    supplier: userById.get(product.supplierId.toString()) ?? 'Supplier unavailable',
    submittedAt: product.submittedAt?.toISOString() ?? null,
    createdAt: product.createdAt?.toISOString() ?? null,
    updatedAt: product.updatedAt?.toISOString() ?? null,
  }));
  const safeRecords = verificationRecords.map((record) => {
    const product = productById.get(record.productId.toString());
    const claimCounts = { ACCEPTED: 0, REJECTED: 0, NEEDS_REVISION: 0, PENDING: 0 };
    for (const claim of record.claimDecisions) {
      if (claim.decision in claimCounts) claimCounts[claim.decision as keyof typeof claimCounts] += 1;
    }
    return {
      productId: record.productId.toString(),
      product: product?.name ?? record.productName,
      supplier: product ? userById.get(product.supplierId.toString()) ?? 'Supplier unavailable' : record.supplierName,
      decision: record.decision,
      decidedAt: record.decidedAt.toISOString(),
      claimCounts,
    };
  });
  const claimCounts = claims.reduce(
    (counts, claim) => {
      counts[claim.status] = (counts[claim.status] ?? 0) + 1;
      return counts;
    },
    { ACCEPTED: 0, REJECTED: 0, NEEDS_REVISION: 0, PENDING: 0 } as Record<string, number>,
  );
  const countsByStatus = safeProducts.reduce(
    (counts, product) => {
      counts[product.status] = (counts[product.status] ?? 0) + 1;
      return counts;
    },
    {} as Record<string, number>,
  );
  return {
    role,
    counts: {
      totalProducts: safeProducts.length,
      totalSuppliers: role === 'ORGANIZATION_ADMIN'
        ? userTotals[1]
        : role === 'SUPPLIER'
          ? 1
          : new Set(safeProducts.map((product) => product.supplier)).size,
      totalUsers: role === 'ORGANIZATION_ADMIN' ? userTotals[0] : undefined,
      pendingSupplierApprovals: role === 'ORGANIZATION_ADMIN'
        ? userTotals[2]
        : undefined,
      totalSubmitted: safeProducts.filter((product) => product.status !== 'DRAFT').length,
      totalClaims: claims.length,
      claimCounts,
      productCounts: countsByStatus,
    },
    products: safeProducts,
    claims: claims.map((claim) => ({
      productId: claim.productId.toString(),
      status: claim.status,
      createdAt: claim.createdAt?.toISOString() ?? null,
    })),
    decisions: safeRecords,
    registrations: role === 'ORGANIZATION_ADMIN'
      ? users.filter((user) => user.role === 'SUPPLIER').map((user) => ({
          createdAt: user.createdAt?.toISOString() ?? null,
          accountStatus: user.accountStatus,
        }))
      : [],
    platformActivities: role === 'ORGANIZATION_ADMIN'
      ? activities.map((activity) => ({
          type: activity.type,
          createdAt: activity.createdAt?.toISOString() ?? null,
        }))
      : [],
  };
}
