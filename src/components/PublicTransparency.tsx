import React from 'react';
import {
  Award,
  Building2
} from 'lucide-react';
import { Complaint, WardStat } from '../types';
import { DepartmentStat } from '../services/api';

interface PublicTransparencyProps {
  complaints: Complaint[];
  wards: WardStat[];
  departments: DepartmentStat[];
  lang: 'en' | 'kn';
}

export const PublicTransparency: React.FC<PublicTransparencyProps> = ({
  wards,
  departments,
  lang,
}) => {
  const sortedWards = [...wards].sort((a, b) => {
    if (b.resolutionRate !== a.resolutionRate) return b.resolutionRate - a.resolutionRate;
    return b.totalComplaints - a.totalComplaints;
  });
  const hasAnyComplaints = wards.some((w) => w.totalComplaints > 0);

  const DEPT_COLORS: Record<string, string> = {
    ROADS: '#ea580c',
    SWM: '#16a34a',
    BWSSB: '#0284c7',
    BESCOM: '#eab308',
    BTP: '#dc2626',
    HEALTH: '#0d9488',
    FOREST: '#15803d',
    GENERAL: '#64748b',
  };

  const dynamicDepartments = departments.map((dept) => ({
    ...dept,
    color: DEPT_COLORS[dept.code] || '#0d9488',
  }));

  return (
    <div className="space-y-6">
      {/* Transparency Header Banner */}
      <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white rounded-2xl p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-xs font-bold text-emerald-200 uppercase tracking-wider">
              <Award className="w-4 h-4 text-amber-400" />
              <span>
                {lang === 'en'
                  ? 'Open Governance & Civic Accountability'
                  : 'ಮುಕ್ತ ಆಡಳಿತ ಮತ್ತು ನಾಗರಿಕ ಹೊಣೆಗಾರಿಕೆ'}
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight mt-1">
              {lang === 'en'
                ? 'Bengaluru Public Civic Transparency Dashboard'
                : 'ಬೆಂಗಳೂರು ಸಾರ್ವಜನಿಕ ಪಾರದರ್ಶಕತೆ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್'}
            </h1>
            <p className="text-xs text-emerald-100 max-w-2xl mt-1">
              {lang === 'en'
                ? 'Empowering citizens with open data on municipal resolution speeds, ward-level performance rankings, and departmental scorecards.'
                : 'ಬಿಬಿಎಂಪಿ ಮತ್ತು ಸಂಬಂಧಿತ ಇಲಾಖೆಗಳ ಕಾರ್ಯಕ್ಷಮತೆ, ವಾರ್ಡ್ ಮಟ್ಟದ ಪರಿಹಾರ ದರಗಳು ಮತ್ತು ಮುಕ್ತ ಅಂಕಿಅಂಶಗಳು.'}
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-xl border border-white/20 text-center">
            <p className="text-[10px] text-emerald-200 font-semibold uppercase">Citywide Avg SLA</p>
            <p className="text-xl font-black text-white">48 Hours</p>
            <p className="text-[10px] text-emerald-300">BBMP Citizen Charter</p>
          </div>
        </div>
      </div>

      {/* Dynamic Department Performance Scorecards */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-1.5">
            <Building2 className="w-4 h-4 text-emerald-600" />
            <span>
              {lang === 'en'
                ? 'Department Resolution Scorecards (Live)'
                : 'ಇಲಾಖಾವಾರು ಪರಿಹಾರ ಕಾರ್ಯಕ್ಷಮತೆ'}
            </span>
          </h3>
          <span className="text-xs text-slate-500">Synchronized with Complaint Store</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {dynamicDepartments.map((dept, idx) => {
            return (
              <div
                key={idx}
                className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: dept.color }}
                  ></span>
                  <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                    {dept.avgDays !== null ? `Avg ${dept.avgDays} days` : 'Avg N/A'}
                  </span>
                </div>

                <p className="font-bold text-slate-900 text-xs leading-snug">{dept.name}</p>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1 font-semibold">
                    <span className="text-slate-600">Resolution Rate</span>
                    <span className="text-emerald-700">{dept.rate}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                      style={{ width: `${dept.rate}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                  <span>{dept.total} reported</span>
                  <span className="text-emerald-600 font-semibold">{dept.resolved} fixed</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bengaluru Ward-Wise Ranking Leaderboard */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-1.5">
              <Award className="w-4 h-4 text-amber-500" />
              <span>
                {lang === 'en'
                  ? 'Bengaluru Ward Performance Leaderboard'
                  : 'ಬೆಂಗಳೂರು ವಾರ್ಡ್‌ಗಳ ಪರಿಹಾರ ಶ್ರೇಯಾಂಕ'}
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Ranked by complaint resolution efficiency & citizen feedback
            </p>
          </div>
          <span className="text-xs font-semibold bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-lg">
            {hasAnyComplaints ? `Top Performer: ${sortedWards[0]?.wardName}` : 'No complaints submitted yet'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-white border-b border-slate-200 text-slate-600 font-bold uppercase text-[11px]">
              <tr>
                <th className="p-3.5">Rank & Ward</th>
                <th className="p-3.5">Zone</th>
                <th className="p-3.5">Total Issues</th>
                <th className="p-3.5">Resolved</th>
                <th className="p-3.5">Avg Turnaround</th>
                <th className="p-3.5">Efficiency Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {sortedWards.map((w, index) => (
                <tr key={w.wardNumber} className="hover:bg-slate-50 transition">
                  <td className="p-3.5 whitespace-nowrap">
                    <div className="flex items-center space-x-2.5">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[10px] ${
                          index === 0
                            ? 'bg-amber-400 text-slate-900 shadow'
                            : index === 1
                            ? 'bg-slate-300 text-slate-800'
                            : index === 2
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <div>
                        <p className="font-bold text-slate-900">{w.wardName}</p>
                        <p className="text-[10px] text-slate-400">Ward #{w.wardNumber}</p>
                      </div>
                    </div>
                  </td>

                  <td className="p-3.5 whitespace-nowrap text-slate-700">{w.zone}</td>

                  <td className="p-3.5 whitespace-nowrap text-slate-700">{w.totalComplaints}</td>

                  <td className="p-3.5 whitespace-nowrap font-bold text-emerald-700">
                    {w.resolvedComplaints}
                  </td>

                  <td className="p-3.5 whitespace-nowrap text-slate-600">
                    {w.avgResolutionDays !== null ? `${w.avgResolutionDays} days` : 'N/A'}
                  </td>

                  <td className="p-3.5 whitespace-nowrap">
                    <div className="flex items-center space-x-2">
                      <div className="w-20 bg-slate-100 h-2 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 rounded-full"
                          style={{ width: `${w.resolutionRate}%` }}
                        />
                      </div>
                      <span className="font-bold text-slate-800">{w.resolutionRate}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
