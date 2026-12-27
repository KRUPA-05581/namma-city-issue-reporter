import { CategoryDefinition, DepartmentType } from '../types';

export const DEPARTMENTS: DepartmentType[] = [
  'BBMP Road Infrastructure',
  'BBMP Solid Waste Management',
  'BWSSB Water & Drainage',
  'BESCOM Electrical',
  'Bengaluru Traffic Police (BTP)',
  'BBMP Health & Sanitation',
  'BBMP Forest & Parks',
  'General Municipal Administration',
];

export const CATEGORIES: CategoryDefinition[] = [
  {
    id: 1,
    nameEn: 'Potholes and damaged roads',
    nameKn: 'ರಸ್ತೆ ಗುಂಡಿಗಳು ಮತ್ತು ಹಾಳಾದ ರಸ್ತೆಗಳು',
    icon: 'Hammer',
    color: '#ea580c', // Orange
    department: 'BBMP Road Infrastructure',
    defaultPriority: 'high',
  },
  {
    id: 2,
    nameEn: 'Garbage overflow and waste management',
    nameKn: 'ಕಸದ ರಾಶಿ ಮತ್ತು ತ್ಯಾಜ್ಯ ನಿರ್ವಹಣೆ',
    icon: 'Trash2',
    color: '#16a34a', // Green
    department: 'BBMP Solid Waste Management',
    defaultPriority: 'medium',
  },
  {
    id: 3,
    nameEn: 'Water leakage and drainage problems',
    nameKn: 'ನೀರು ಸೋರಿಕೆ ಮತ್ತು ಒಳಚರಂಡಿ ಸಮಸ್ಯೆಗಳು',
    icon: 'Droplets',
    color: '#0284c7', // Blue
    department: 'BWSSB Water & Drainage',
    defaultPriority: 'high',
  },
  {
    id: 4,
    nameEn: 'Streetlight failures',
    nameKn: 'ಬೀದಿ ದೀಪಗಳ ವೈಫಲ್ಯ',
    icon: 'Lightbulb',
    color: '#eab308', // Amber
    department: 'BESCOM Electrical',
    defaultPriority: 'medium',
  },
  {
    id: 5,
    nameEn: 'Traffic and parking problems',
    nameKn: 'ಸಂಚಾರ ಮತ್ತು ಪಾರ್ಕಿಂಗ್ ಸಮಸ್ಯೆಗಳು',
    icon: 'Car',
    color: '#dc2626', // Red
    department: 'Bengaluru Traffic Police (BTP)',
    defaultPriority: 'medium',
  },
  {
    id: 6,
    nameEn: 'Broken footpaths',
    nameKn: 'ಹಾಳಾದ ಪಾದಚಾರಿ ಮಾರ್ಗಗಳು',
    icon: 'Footprints',
    color: '#854d0e', // Brown
    department: 'BBMP Road Infrastructure',
    defaultPriority: 'low',
  },
  {
    id: 7,
    nameEn: 'Public sanitation issues',
    nameKn: 'ಸಾರ್ವಜನಿಕ ನೈರ್ಮಲ್ಯ ಸಮಸ್ಯೆಗಳು',
    icon: 'Sparkles',
    color: '#0d9488', // Teal
    department: 'BBMP Health & Sanitation',
    defaultPriority: 'medium',
  },
  {
    id: 8,
    nameEn: 'Water supply problems',
    nameKn: 'ಕುಡಿಯುವ ನೀರಿನ ಪೂರೈಕೆ ಸಮಸ್ಯೆ',
    icon: 'Waves',
    color: '#2563eb', // Royal Blue
    department: 'BWSSB Water & Drainage',
    defaultPriority: 'critical',
  },
  {
    id: 9,
    nameEn: 'Illegal dumping',
    nameKn: 'ಅಕ್ರಮವಾಗಿ ಕಸ ಸುರಿಯುವುದು',
    icon: 'AlertOctagon',
    color: '#9333ea', // Purple
    department: 'BBMP Solid Waste Management',
    defaultPriority: 'high',
  },
  {
    id: 10,
    nameEn: 'Other civic issues',
    nameKn: 'ಇತರ ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳು',
    icon: 'HelpCircle',
    color: '#64748b', // Slate
    department: 'General Municipal Administration',
    defaultPriority: 'low',
  },
];

export const STATUS_LABELS: Record<
  string,
  { labelEn: string; labelKn: string; color: string; badgeBg: string }
> = {
  submitted: {
    labelEn: 'Submitted',
    labelKn: 'ಸಲ್ಲಿಸಲಾಗಿದೆ',
    color: '#3b82f6',
    badgeBg: 'bg-blue-100 text-blue-800 border-blue-300',
  },
  under_review: {
    labelEn: 'Under Review',
    labelKn: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
    color: '#8b5cf6',
    badgeBg: 'bg-purple-100 text-purple-800 border-purple-300',
  },
  approved: {
    labelEn: 'Approved',
    labelKn: 'ಅನುಮೋದಿಸಲಾಗಿದೆ',
    color: '#0d9488',
    badgeBg: 'bg-teal-100 text-teal-800 border-teal-300',
  },
  assigned: {
    labelEn: 'Assigned to Dept',
    labelKn: 'ಇಲಾಖೆಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ',
    color: '#eab308',
    badgeBg: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  in_progress: {
    labelEn: 'Work in Progress',
    labelKn: 'ಕೆಲಸ ಪ್ರಗತಿಯಲ್ಲಿದೆ',
    color: '#f97316',
    badgeBg: 'bg-orange-100 text-orange-800 border-orange-300',
  },
  resolved: {
    labelEn: 'Resolved',
    labelKn: 'ಪರಿಹರಿಸಲಾಗಿದೆ',
    color: '#16a34a',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  rejected: {
    labelEn: 'Rejected',
    labelKn: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
    color: '#ef4444',
    badgeBg: 'bg-red-100 text-red-800 border-red-300',
  },
};

export const PRIORITY_LABELS: Record<
  string,
  { labelEn: string; labelKn: string; badgeBg: string }
> = {
  low: { labelEn: 'Low', labelKn: 'ಕಡಿಮೆ', badgeBg: 'bg-slate-100 text-slate-700 border-slate-300' },
  medium: { labelEn: 'Medium', labelKn: 'ಮಧ್ಯಮ', badgeBg: 'bg-blue-100 text-blue-700 border-blue-300' },
  high: { labelEn: 'High', labelKn: 'ಹೆಚ್ಚು', badgeBg: 'bg-amber-100 text-amber-800 border-amber-300' },
  critical: { labelEn: 'Critical', labelKn: 'ತುರ್ತು / ಗಂಭೀರ', badgeBg: 'bg-red-100 text-red-800 border-red-400 font-bold' },
};
