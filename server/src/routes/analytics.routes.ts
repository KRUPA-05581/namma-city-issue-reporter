import { Router } from 'express';
import { prisma } from '../db/prisma.js';

export const analyticsRouter = Router();

// Strictly live database statistics — zero dummy baseline counts
analyticsRouter.get('/public', async (_req, res, next) => {
  try {
    const [departments, wards, complaints] = await Promise.all([
      prisma.department.findMany({ where: { isActive: true }, orderBy: { id: 'asc' } }),
      prisma.ward.findMany({ orderBy: { wardNumber: 'asc' } }),
      prisma.complaint.findMany({
        where: { deletedAt: null },
        select: {
          departmentId: true,
          wardId: true,
          status: true,
          submittedAt: true,
          resolvedAt: true,
          category: { select: { defaultDepartmentId: true } },
        },
      }),
    ]);

    const computeAvgDays = (items: Array<{ submittedAt: Date; resolvedAt: Date | null }>) => {
      const durations = items
        .filter((c) => c.resolvedAt)
        .map((c) => Math.max(0, (c.resolvedAt!.getTime() - c.submittedAt.getTime()) / (1000 * 60 * 60 * 24)));
      if (durations.length === 0) return null;
      return Number((durations.reduce((sum, d) => sum + d, 0) / durations.length).toFixed(1));
    };

    const departmentStats = departments.map((dept) => {
      const matching = complaints.filter(
        (c) => (c.departmentId ?? c.category.defaultDepartmentId) === dept.id
      );
      const resolvedItems = matching.filter((c) => c.status === 'resolved');
      const resolved = resolvedItems.length;
      const approved = matching.filter((c) => c.status === 'approved').length;
      const rate = matching.length > 0 ? Math.round((resolved / matching.length) * 100) : 0;

      return {
        id: dept.id,
        code: dept.code,
        name: dept.nameEn,
        total: matching.length,
        approved,
        resolved,
        rate,
        avgDays: computeAvgDays(resolvedItems),
      };
    });

    const wardStats = wards.map((w) => {
      const matching = complaints.filter((c) => c.wardId === w.id);
      const resolvedItems = matching.filter((c) => c.status === 'resolved');
      const total = matching.length;
      const totalResolved = resolvedItems.length;
      const resolutionRate = total > 0 ? Number(((totalResolved / total) * 100).toFixed(1)) : 0;

      return {
        wardName: w.wardName,
        wardNumber: w.wardNumber,
        zone: w.zone,
        totalComplaints: total,
        resolvedComplaints: totalResolved,
        avgResolutionDays: computeAvgDays(resolvedItems),
        resolutionRate,
      };
    });

    res.json({ departments: departmentStats, wards: wardStats });
  } catch (err) {
    next(err);
  }
});
