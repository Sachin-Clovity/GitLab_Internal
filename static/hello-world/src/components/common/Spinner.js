import React from 'react';

export default function Spinner({ size = 'sm' }) {
  const s = size === 'lg' ? 'w-8 h-8 border-4' : 'w-4 h-4 border-2';
  return (
    <span
      className={`inline-block ${s} border-blue-200 border-t-blue-700 rounded-full animate-spin`}
      style={{ verticalAlign: 'middle' }}
    />
  );
}
