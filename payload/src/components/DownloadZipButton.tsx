// src/components/DownloadZipButton.tsx
'use client';
import React, { useState } from 'react';
import { useSelection } from '@payloadcms/ui';

export const DownloadZipButton: React.FC = () => {
  // In v3, 'selected' is a Map where keys are the IDs
  const { selected } = useSelection();
  const [loading, setLoading] = useState(false);

  // Convert the Map keys into an array of strings
  const selectedIds = Array.from(selected.keys());

  const handleDownload = async () => {
    if (selectedIds.length === 0) return;
    setLoading(true);

    try {
      const res = await fetch(`/api/download-zip?ids=${selectedIds.join(',')}`);
      if (!res.ok) throw new Error('Download failed');

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `media-selection-${Date.now()}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      alert('Error downloading ZIP. Ensure you are logged in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button 
      onClick={handleDownload} 
      disabled={loading || selectedIds.length === 0}
      className="btn btn--style-primary"
      style={{ marginLeft: '10px' }}
    >
      {loading ? 'Zipping...' : `Download Zip (${selectedIds.length})`}
    </button>
  );
};
