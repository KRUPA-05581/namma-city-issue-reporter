import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Filter, Flame } from 'lucide-react';
import { Complaint } from '../types';
import { CATEGORIES, STATUS_LABELS } from '../translations/i18n';
import { isSafeImageUrl } from '../services/storage';

interface BengaluruMapProps {
  complaints: Complaint[];
  onSelectComplaint: (complaintId: string) => void;
  onUpvoteComplaint: (complaintId: string) => void;
  lang: 'en' | 'kn';
}

export const BengaluruMap: React.FC<BengaluruMapProps> = ({
  complaints,
  onSelectComplaint,
  onUpvoteComplaint,
  lang,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const heatmapLayerRef = useRef<L.LayerGroup | null>(null);
  const openPopupIdRef = useRef<string | null>(null);

  const [showHeatmap, setShowHeatmap] = useState(false);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<number | 'all'>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string | 'all'>('all');

  // Center of Bengaluru: Vidhana Soudha coordinates
  const BENGALURU_CENTER: [number, number] = [12.9716, 77.5946];

  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: BENGALURU_CENTER,
        zoom: 12,
        maxBounds: [
          [12.75, 77.40],
          [13.20, 77.85],
        ],
        zoomControl: false,
      });

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      // OpenStreetMap standard tile layer
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Namma City BLR',
        maxZoom: 18,
      }).addTo(map);

      markersLayerRef.current = L.layerGroup().addTo(map);
      heatmapLayerRef.current = L.layerGroup();

      mapInstanceRef.current = map;

      // Invalidate size to guarantee crisp tile render after DOM mount
      setTimeout(() => {
        map.invalidateSize();
      }, 150);
    }

    return () => {
      // Memory cleanup: destroy map instance and event listeners
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersLayerRef.current = null;
        heatmapLayerRef.current = null;
      }
    };
  }, []);

  // Update Markers and Heatmap when complaints or filters change
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current || !heatmapLayerRef.current) return;

    const markersGroup = markersLayerRef.current;
    const heatmapGroup = heatmapLayerRef.current;

    markersGroup.clearLayers();
    heatmapGroup.clearLayers();

    const filtered = complaints.filter((c) => {
      // Coordinate validity check
      if (!c.location || typeof c.location.lat !== 'number' || typeof c.location.lng !== 'number' || isNaN(c.location.lat) || isNaN(c.location.lng)) {
        return false;
      }
      const matchesCat =
        selectedCategoryFilter === 'all' || c.categoryId === selectedCategoryFilter;
      const matchesStatus =
        selectedStatusFilter === 'all' || c.status === selectedStatusFilter;
      return matchesCat && matchesStatus;
    });

    // Populate standard markers
    filtered.forEach((complaint) => {
      const cat = CATEGORIES.find((cat) => cat.id === complaint.categoryId) || CATEGORIES[0];
      const isCritical = complaint.priority === 'critical';
      const isResolved = complaint.status === 'resolved';

      // Custom SVG Pin Icon
      const pinColor = isResolved ? '#16a34a' : cat.color;
      const svgMarker = `
        <div style="position: relative; width: 34px; height: 42px; cursor: pointer;">
          <svg viewBox="0 0 34 42" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 3px 5px rgba(0,0,0,0.3));">
            <path d="M17 0C7.61 0 0 7.61 0 17C0 27.5 17 42 17 42C17 42 34 27.5 34 17C34 7.61 26.39 0 17 0Z" fill="${pinColor}"/>
            <circle cx="17" cy="16" r="11" fill="white"/>
            ${
              isCritical
                ? '<circle cx="17" cy="16" r="14" stroke="#ef4444" stroke-width="2" class="pulse-urgent" fill="none"/>'
                : ''
            }
          </svg>
          <div style="position: absolute; top: 8px; left: 9px; width: 16px; height: 16px; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: bold; color: ${pinColor};">
            ${Number(complaint.categoryId) || ''}
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        className: 'custom-map-pin',
        html: svgMarker,
        iconSize: [34, 42],
        iconAnchor: [17, 42],
        popupAnchor: [0, -38],
      });

      const marker = L.marker([complaint.location.lat, complaint.location.lng], {
        icon: customIcon,
      });

      // Safe DOM-based Marker Popup (avoids string-interpolated HTML/DOM IDs)
      const statusMeta = STATUS_LABELS[complaint.status] || STATUS_LABELS.submitted;
      const popupEl = document.createElement('div');
      popupEl.style.width = '260px';
      popupEl.style.fontFamily = 'Inter, sans-serif';

      const mediaWrap = document.createElement('div');
      mediaWrap.style.cssText =
        'position: relative; height: 120px; border-radius: 8px; overflow: hidden; background: #e2e8f0; margin-bottom: 8px; display: flex; align-items: center; justify-content: center;';

      const createNoPhotoFallback = () => {
        const placeholder = document.createElement('div');
        placeholder.style.cssText = 'color: #64748b; font-size: 11px; font-weight: 600;';
        placeholder.textContent = lang === 'en' ? 'No photo provided' : 'ಚಿತ್ರ ನೀಡಿಲ್ಲ';
        return placeholder;
      };

      if (isSafeImageUrl(complaint.photoUrl)) {
        const img = document.createElement('img');
        img.src = complaint.photoUrl;
        img.alt = complaint.title;
        img.style.cssText = 'width: 100%; height: 100%; object-fit: cover;';
        img.onerror = () => {
          img.replaceWith(createNoPhotoFallback());
        };
        mediaWrap.appendChild(img);
      } else {
        mediaWrap.appendChild(createNoPhotoFallback());
      }

      const idBadge = document.createElement('span');
      idBadge.textContent = complaint.id;
      idBadge.style.cssText =
        'position: absolute; top: 6px; right: 6px; background: rgba(0,0,0,0.7); color: white; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 600;';
      mediaWrap.appendChild(idBadge);

      const statusBadge = document.createElement('span');
      statusBadge.textContent = lang === 'en' ? statusMeta.labelEn : statusMeta.labelKn;
      statusBadge.style.cssText = `position: absolute; bottom: 6px; left: 6px; background: ${statusMeta.color}; color: white; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600;`;
      mediaWrap.appendChild(statusBadge);
      popupEl.appendChild(mediaWrap);

      const titleEl = document.createElement('h4');
      titleEl.textContent = complaint.title;
      titleEl.style.cssText =
        'font-weight: 700; font-size: 13px; line-height: 1.3; color: #0f172a; margin: 0 0 4px 0;';
      popupEl.appendChild(titleEl);

      const addressEl = document.createElement('p');
      addressEl.textContent = `📍 ${complaint.location.address}`;
      addressEl.style.cssText =
        'font-size: 11px; color: #64748b; margin: 0 0 8px 0;';
      popupEl.appendChild(addressEl);

      const actionsEl = document.createElement('div');
      actionsEl.style.cssText =
        'display: flex; align-items: center; justify-content: space-between; border-top: 1px solid #f1f5f9; padding-top: 8px;';

      const upvoteBtn = document.createElement('button');
      upvoteBtn.type = 'button';
      upvoteBtn.textContent = `👍 ${complaint.upvotes}`;
      upvoteBtn.style.cssText = `background: ${complaint.upvotedByMe ? '#dcfce7' : '#f1f5f9'}; color: ${complaint.upvotedByMe ? '#15803d' : '#334155'}; border: 1px solid ${complaint.upvotedByMe ? '#86efac' : '#cbd5e1'}; padding: 4px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;`;
      upvoteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openPopupIdRef.current = complaint.id;
        onUpvoteComplaint(complaint.id);
      });

      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.textContent = lang === 'en' ? 'Track Status' : 'ಸ್ಥಿತಿ ವೀಕ್ಷಿಸಿ';
      viewBtn.style.cssText =
        'background: #16a34a; color: white; border: none; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;';
      viewBtn.addEventListener('click', () => {
        onSelectComplaint(complaint.id);
      });

      actionsEl.appendChild(upvoteBtn);
      actionsEl.appendChild(viewBtn);
      popupEl.appendChild(actionsEl);

      marker.bindPopup(popupEl);

      marker.on('popupopen', () => {
        openPopupIdRef.current = complaint.id;
      });
      marker.on('popupclose', () => {
        if (openPopupIdRef.current === complaint.id) {
          openPopupIdRef.current = null;
        }
      });

      markersGroup.addLayer(marker);

      if (openPopupIdRef.current === complaint.id) {
        marker.openPopup();
      }
    });

    // Populate Heatmap circles
    filtered.forEach((c) => {
      const radius = c.priority === 'critical' ? 450 : c.priority === 'high' ? 350 : 250;
      const color =
        c.priority === 'critical'
          ? '#ef4444'
          : c.priority === 'high'
          ? '#f97316'
          : '#eab308';

      const heatCircle = L.circle([c.location.lat, c.location.lng], {
        color: 'transparent',
        fillColor: color,
        fillOpacity: 0.35,
        radius: radius,
      });

      heatmapGroup.addLayer(heatCircle);
    });

    if (showHeatmap) {
      if (!mapInstanceRef.current.hasLayer(heatmapGroup)) {
        heatmapGroup.addTo(mapInstanceRef.current);
      }
    } else {
      if (mapInstanceRef.current.hasLayer(heatmapGroup)) {
        heatmapGroup.remove();
      }
    }
  }, [complaints, selectedCategoryFilter, selectedStatusFilter, showHeatmap, lang]);

  return (
    <div className="relative w-full h-[calc(100vh-12rem)] sm:h-[calc(100vh-8.5rem)] min-h-[450px] rounded-2xl overflow-hidden shadow-lg border border-slate-200 bg-white">
      {/* Map Control Bar Overlay */}
      <div className="absolute top-4 left-4 right-4 z-[400] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto bg-white/90 backdrop-blur-md p-2 rounded-xl shadow-md border border-slate-200">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-700 px-2">
            <Filter className="w-3.5 h-3.5 text-emerald-600" />
            <span>{lang === 'en' ? 'Category:' : 'ವರ್ಗ:'}</span>
          </div>

          <select
            value={selectedCategoryFilter}
            onChange={(e) =>
              setSelectedCategoryFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="all">
              {lang === 'en' ? '🌟 All 10 Categories' : '🌟 ಎಲ್ಲ 10 ವರ್ಗಗಳು'}
            </option>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id}. {lang === 'en' ? c.nameEn : c.nameKn}
              </option>
            ))}
          </select>

          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value)}
            className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="all">{lang === 'en' ? 'All Statuses' : 'ಎಲ್ಲ ಸ್ಥಿತಿಗಳು'}</option>
            <option value="submitted">{lang === 'en' ? 'Submitted' : 'ಸಲ್ಲಿಸಲಾಗಿದೆ'}</option>
            <option value="under_review">{lang === 'en' ? 'Under Review' : 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ'}</option>
            <option value="approved">{lang === 'en' ? 'Approved' : 'ಅನುಮೋದಿಸಲಾಗಿದೆ'}</option>
            <option value="assigned">{lang === 'en' ? 'Assigned to Dept' : 'ಇಲಾಖೆಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ'}</option>
            <option value="in_progress">{lang === 'en' ? 'Work in Progress' : 'ಪ್ರಗತಿಯಲ್ಲಿದೆ'}</option>
            <option value="resolved">{lang === 'en' ? 'Resolved' : 'ಪರಿಹರಿಸಲಾಗಿದೆ'}</option>
            <option value="rejected">{lang === 'en' ? 'Rejected' : 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ'}</option>
          </select>
        </div>

        {/* Right Toggle Buttons */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Heatmap Toggle Button */}
          <button
            onClick={() => setShowHeatmap(!showHeatmap)}
            className={`flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-bold shadow-md transition ${
              showHeatmap
                ? 'bg-gradient-to-r from-red-600 to-amber-600 text-white shadow-red-500/20'
                : 'bg-white/95 text-slate-700 hover:bg-white border border-slate-200'
            }`}
          >
            <Flame className={`w-4 h-4 ${showHeatmap ? 'text-white' : 'text-amber-500'}`} />
            <span>
              {lang === 'en'
                ? showHeatmap
                  ? 'Heatmap: Active'
                  : 'Civic Problem Heatmap'
                : showHeatmap
                ? 'ಹೀಟ್‌ಮ್ಯಾಪ್: ಸಕ್ರಿಯ'
                : 'ಸಮಸ್ಯೆಗಳ ಹೀಟ್‌ಮ್ಯಾಪ್'}
            </span>
          </button>
        </div>
      </div>

      {/* Map Legend Banner at Bottom-Left */}
      <div className="absolute bottom-6 left-6 z-[400] bg-white/90 backdrop-blur-md p-3 rounded-xl shadow-lg border border-slate-200 hidden sm:block max-w-xs text-xs">
        <p className="font-bold text-slate-800 mb-1.5 flex items-center justify-between">
          <span>{lang === 'en' ? 'Live Bengaluru Markers' : 'ಬೆಂಗಳೂರು ಸೂಚಕಗಳು'}</span>
          <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded font-mono">
            {complaints.length} reports
          </span>
        </p>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-600">
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-600"></span>
            <span>{lang === 'en' ? 'Potholes / Roads' : 'ರಸ್ತೆ ಗುಂಡಿ'}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-green-600"></span>
            <span>{lang === 'en' ? 'Garbage Overflow' : 'ಕಸದ ಸಮಸ್ಯೆ'}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-600"></span>
            <span>{lang === 'en' ? 'Water Leakage' : 'ನೀರು ಸೋರಿಕೆ'}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600"></span>
            <span>{lang === 'en' ? 'Traffic / Parking' : 'ಸಂಚಾರ ಸಮಸ್ಯೆ'}</span>
          </div>
        </div>
      </div>

      {/* The Leaflet Canvas */}
      <div ref={mapContainerRef} className="w-full h-full" />
    </div>
  );
};
