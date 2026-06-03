import React from 'react';

const MAP = {
  active:      { label: 'ACTIVE',       cls: 'bg-green-100 text-green-800' },
  not_started: { label: 'NOT STARTED',  cls: 'bg-yellow-100 text-yellow-800' },
  error:       { label: 'ERROR',        cls: 'bg-red-100 text-red-800' },
  loading:     { label: 'LOADING…',     cls: 'bg-gray-100 text-gray-500' },
  connected:   { label: 'CONNECTED',    cls: 'bg-green-100 text-green-800' },
  disconnected:{ label: 'DISCONNECTED', cls: 'bg-red-100 text-red-800' },
};

export default function Badge({ status }) {
  const { label, cls } = MAP[status] || MAP.loading;
  return (
    <span className={`pill ${cls}`}>{label}</span>
  );
}
