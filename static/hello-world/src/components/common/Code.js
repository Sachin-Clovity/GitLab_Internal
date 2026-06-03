import React from 'react';

export default function Code({ children }) {
  return (
    <code className="block w-full px-3 py-2 mb-2 bg-gray-50 border border-gray-200 rounded font-mono text-xs text-gray-800 break-all">
      {children}
    </code>
  );
}
