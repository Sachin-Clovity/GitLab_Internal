import React from 'react';

const MAP = {
  success:  { cls: 'bg-green-100 text-green-800',  icon: '✓' },
  failed:   { cls: 'bg-red-100 text-red-800',      icon: '✗' },
  running:  { cls: 'bg-blue-100 text-blue-800',    icon: '▶' },
  pending:  { cls: 'bg-yellow-100 text-yellow-800',icon: '⏳' },
  canceled: { cls: 'bg-gray-100 text-gray-600',    icon: '⊘' },
  skipped:  { cls: 'bg-gray-100 text-gray-600',    icon: '⏭' },
};

export default function PipelineBadge({ status }) {
  const { cls, icon } = MAP[status] || { cls: 'bg-gray-100 text-gray-600', icon: '?' };
  return <span className={`pill ${cls}`}>{icon} {status}</span>;
}
