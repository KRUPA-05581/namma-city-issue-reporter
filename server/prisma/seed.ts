import 'dotenv/config';
import { PrismaClient, ComplaintPriority } from '@prisma/client';

const prisma = new PrismaClient();

const PERMISSIONS = [
  { code: 'complaint:approve', description: 'Approve verified complaints for assignment' },
  { code: 'complaint:review', description: 'Move submitted complaints into under review' },
  { code: 'complaint:assign', description: 'Assign approved complaints to departments and officers' },
  { code: 'complaint:progress', description: 'Update assigned complaint progress and resolve' },
  { code: 'complaint:reject', description: 'Reject invalid, duplicate, or out-of-scope complaints' },
  { code: 'complaint:delete', description: 'Soft-delete complaints' },
  { code: 'pii:view', description: 'View private citizen contact details (audited)' },
  { code: 'audit:read', description: 'Read immutable audit logs' },
  { code: 'ai:correct', description: 'Record corrections to AI predictions' },
  { code: 'user:manage', description: 'Create and deactivate officer/staff accounts' },
];

const ROLE_DEFS: Record<string, { description: string; perms: string[] }> = {
  admin: {
    description: 'Full municipal administrator',
    perms: PERMISSIONS.map((p) => p.code),
  },
  officer: {
    description: 'Department field engineer / officer scoped to their own department',
    perms: ['complaint:progress', 'complaint:review', 'pii:view', 'ai:correct'],
  },
  moderator: {
    description: 'Future role: control-room triage moderator (extendable)',
    perms: ['complaint:review', 'complaint:approve', 'complaint:reject', 'ai:correct'],
  },
  citizen: {
    description: 'Optional registered citizen account',
    perms: [],
  },
};

const DEPARTMENTS = [
  { code: 'ROADS', nameEn: 'BBMP Road Infrastructure', nameKn: 'ಬಿಬಿಎಂಪಿ ರಸ್ತೆ ಮೂಲಸೌಕರ್ಯ' },
  { code: 'SWM', nameEn: 'BBMP Solid Waste Management', nameKn: 'ಬಿಬಿಎಂಪಿ ಘನತ್ಯಾಜ್ಯ ನಿರ್ವಹಣೆ' },
  { code: 'BWSSB', nameEn: 'BWSSB Water & Drainage', nameKn: 'ಬಿಡಬ್ಲ್ಯೂಎಸ್‌ಎಸ್‌ಬಿ ನೀರು ಮತ್ತು ಒಳಚರಂಡಿ' },
  { code: 'BESCOM', nameEn: 'BESCOM Electrical', nameKn: 'ಬೆಸ್ಕಾಂ ವಿದ್ಯುತ್ ವಿಭಾಗ' },
  { code: 'BTP', nameEn: 'Bengaluru Traffic Police (BTP)', nameKn: 'ಬೆಂಗಳೂರು ಸಂಚಾರ ಪೊಲೀಸ್' },
  { code: 'HEALTH', nameEn: 'BBMP Health & Sanitation', nameKn: 'ಬಿಬಿಎಂಪಿ ಆರೋಗ್ಯ ಮತ್ತು ನೈರ್ಮಲ್ಯ' },
  { code: 'FOREST', nameEn: 'BBMP Forest & Parks', nameKn: 'ಬಿಬಿಎಂಪಿ ಅರಣ್ಯ ಮತ್ತು ಉದ್ಯಾನ' },
  { code: 'GENERAL', nameEn: 'General Municipal Administration', nameKn: 'ಸಾಮಾನ್ಯ ಪಾಲಿಕೆ ಆಡಳಿತ' },
];

const CATEGORIES: Array<{
  id: number;
  nameEn: string;
  nameKn: string;
  icon: string;
  color: string;
  deptCode: string;
  defaultPriority: ComplaintPriority;
}> = [
  { id: 1, nameEn: 'Potholes and damaged roads', nameKn: 'ರಸ್ತೆ ಗುಂಡಿಗಳು ಮತ್ತು ಹಾಳಾದ ರಸ್ತೆಗಳು', icon: 'Hammer', color: '#ea580c', deptCode: 'ROADS', defaultPriority: 'high' },
  { id: 2, nameEn: 'Garbage overflow and waste management', nameKn: 'ಕಸದ ರಾಶಿ ಮತ್ತು ತ್ಯಾಜ್ಯ ನಿರ್ವಹಣೆ', icon: 'Trash2', color: '#16a34a', deptCode: 'SWM', defaultPriority: 'medium' },
  { id: 3, nameEn: 'Water leakage and drainage problems', nameKn: 'ನೀರು ಸೋರಿಕೆ ಮತ್ತು ಒಳಚರಂಡಿ ಸಮಸ್ಯೆಗಳು', icon: 'Droplets', color: '#0284c7', deptCode: 'BWSSB', defaultPriority: 'high' },
  { id: 4, nameEn: 'Streetlight failures', nameKn: 'ಬೀದಿ ದೀಪಗಳ ವೈಫಲ್ಯ', icon: 'Lightbulb', color: '#eab308', deptCode: 'BESCOM', defaultPriority: 'medium' },
  { id: 5, nameEn: 'Traffic and parking problems', nameKn: 'ಸಂಚಾರ ಮತ್ತು ಪಾರ್ಕಿಂಗ್ ಸಮಸ್ಯೆಗಳು', icon: 'Car', color: '#dc2626', deptCode: 'BTP', defaultPriority: 'medium' },
  { id: 6, nameEn: 'Broken footpaths', nameKn: 'ಹಾಳಾದ ಪಾದಚಾರಿ ಮಾರ್ಗಗಳು', icon: 'Footprints', color: '#854d0e', deptCode: 'ROADS', defaultPriority: 'low' },
  { id: 7, nameEn: 'Public sanitation issues', nameKn: 'ಸಾರ್ವಜನಿಕ ನೈರ್ಮಲ್ಯ ಸಮಸ್ಯೆಗಳು', icon: 'Sparkles', color: '#0d9488', deptCode: 'HEALTH', defaultPriority: 'medium' },
  { id: 8, nameEn: 'Water supply problems', nameKn: 'ಕುಡಿಯುವ ನೀರಿನ ಪೂರೈಕೆ ಸಮಸ್ಯೆ', icon: 'Waves', color: '#2563eb', deptCode: 'BWSSB', defaultPriority: 'critical' },
  { id: 9, nameEn: 'Illegal dumping', nameKn: 'ಅಕ್ರಮವಾಗಿ ಕಸ ಸುರಿಯುವುದು', icon: 'AlertOctagon', color: '#9333ea', deptCode: 'SWM', defaultPriority: 'high' },
  { id: 10, nameEn: 'Other civic issues', nameKn: 'ಇತರ ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳು', icon: 'HelpCircle', color: '#64748b', deptCode: 'GENERAL', defaultPriority: 'low' },
];

// Reference Bengaluru wards ONLY — zero dummy complaint statistics
const WARDS = [
  { wardNumber: 151, wardName: 'Koramangala', zone: 'South', centerLat: 12.9352, centerLng: 77.6245 },
  { wardNumber: 80, wardName: 'Indiranagar', zone: 'East', centerLat: 12.9784, centerLng: 77.6408 },
  { wardNumber: 153, wardName: 'Jayanagar', zone: 'South', centerLat: 12.9298, centerLng: 77.5834 },
  { wardNumber: 84, wardName: 'Whitefield / Hagadur', zone: 'Mahadevapura', centerLat: 12.9856, centerLng: 77.7289 },
  { wardNumber: 150, wardName: 'Bellandur', zone: 'Mahadevapura', centerLat: 12.9282, centerLng: 77.6743 },
  { wardNumber: 174, wardName: 'HSR Layout', zone: 'Bommanahalli', centerLat: 12.9116, centerLng: 77.6528 },
  { wardNumber: 65, wardName: 'Malleshwaram', zone: 'West', centerLat: 13.0031, centerLng: 77.5702 },
  { wardNumber: 111, wardName: 'Shantala Nagar (MG Road / Brigade)', zone: 'East', centerLat: 12.9738, centerLng: 77.6074 },
  { wardNumber: 94, wardName: 'Gandhinagar (Majestic)', zone: 'West', centerLat: 12.9767, centerLng: 77.5713 },
  { wardNumber: 198, wardName: 'Electronic City', zone: 'Bommanahalli', centerLat: 12.8452, centerLng: 77.6602 },
  { wardNumber: 4, wardName: 'Yelahanka Satellite Town', zone: 'Yelahanka', centerLat: 13.0998, centerLng: 77.5963 },
  { wardNumber: 160, wardName: 'Rajarajeshwari Nagar', zone: 'Rajarajeshwari Nagar', centerLat: 12.9222, centerLng: 77.5159 },
];

async function main() {
  // 1. Seed permissions
  const permMap = new Map<string, number>();
  for (const p of PERMISSIONS) {
    const rec = await prisma.permission.upsert({
      where: { code: p.code },
      update: { description: p.description },
      create: p,
    });
    permMap.set(rec.code, rec.id);
  }

  // 2. Seed roles & role_permissions
  for (const [roleName, def] of Object.entries(ROLE_DEFS)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: { description: def.description },
      create: { name: roleName, description: def.description },
    });
    for (const permCode of def.perms) {
      const permissionId = permMap.get(permCode);
      if (permissionId) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId } },
          update: {},
          create: { roleId: role.id, permissionId },
        });
      }
    }
  }

  // 3. Seed departments
  const deptMap = new Map<string, number>();
  for (const d of DEPARTMENTS) {
    const rec = await prisma.department.upsert({
      where: { code: d.code },
      update: { nameEn: d.nameEn, nameKn: d.nameKn },
      create: d,
    });
    deptMap.set(rec.code, rec.id);
  }

  // 4. Seed categories
  for (const c of CATEGORIES) {
    const defaultDepartmentId = deptMap.get(c.deptCode)!;
    await prisma.category.upsert({
      where: { id: c.id },
      update: {
        nameEn: c.nameEn,
        nameKn: c.nameKn,
        icon: c.icon,
        color: c.color,
        defaultPriority: c.defaultPriority,
        defaultDepartmentId,
      },
      create: {
        id: c.id,
        nameEn: c.nameEn,
        nameKn: c.nameKn,
        icon: c.icon,
        color: c.color,
        defaultPriority: c.defaultPriority,
        defaultDepartmentId,
      },
    });
  }

  // 5. Seed Bengaluru reference wards with ZERO baseline/dummy statistics
  for (const w of WARDS) {
    await prisma.ward.upsert({
      where: { wardNumber: w.wardNumber },
      update: {
        wardName: w.wardName,
        zone: w.zone,
        centerLat: w.centerLat,
        centerLng: w.centerLng,
        baselineTotal: 0,
        baselineResolved: 0,
        baselineAvgDays: 0,
      },
      create: {
        ...w,
        baselineTotal: 0,
        baselineResolved: 0,
        baselineAvgDays: 0,
      },
    });
  }

  // 6. Initialize tracking counter at 0 (no demo complaints or users seeded)
  const currentYear = new Date().getFullYear();
  await prisma.trackingCounter.upsert({
    where: { year: currentYear },
    update: {},
    create: { year: currentYear, lastValue: 0 },
  });

  console.log('Seed completed cleanly: system roles, permissions, departments, 10 categories, and 12 reference wards.');
  console.log('Zero demo complaints, zero fake users, zero sample notifications, and zero dummy statistics were created.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
