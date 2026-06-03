import React from 'react';

export default function Stat({ label, value, color = 'text-blue-700' }) {
  return (
    <div className="text-center min-w-[72px]">
      <div className={`text-3xl font-bold ${color}`}>{value ?? '—'}</div>
      <div className="text-xs text-gray-500 font-semibold uppercase tracking-wider mt-1">{label}</div>
    </div>
  );
}
