import React from 'react';

export default function Step({ n, children }) {
  return (
    <div className="flex gap-3 mb-4">
      <div className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-700 text-white text-xs font-bold flex items-center justify-center">
        {n}
      </div>
      <div className="text-sm text-gray-700 pt-0.5">{children}</div>
    </div>
  );
}
