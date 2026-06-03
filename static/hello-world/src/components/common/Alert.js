import React from 'react';

const STYLES = {
  success: 'bg-green-50 border border-green-200 text-green-800',
  error:   'bg-red-50 border border-red-200 text-red-800',
  info:    'bg-blue-50 border border-blue-200 text-blue-800',
  warning: 'bg-yellow-50 border border-yellow-200 text-yellow-800',
};

export default function Alert({ type = 'info', children }) {
  return (
    <div className={`rounded-md px-4 py-3 text-sm mb-4 ${STYLES[type] || STYLES.info}`}>
      {children}
    </div>
  );
}
