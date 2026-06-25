import { useState } from 'react';
import { Navbar, TileCard, TileGrid, Modal } from '@gcp-portal/ui';
import { reports, type ReportTile } from './config/reports';
import './app.css';

export function App() {
  const [selectedReport, setSelectedReport] = useState<ReportTile | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const handleOpen = (report: ReportTile) => {
    setSelectedReport(report);
    setIframeLoaded(false);
  };

  const handleClose = () => {
    setSelectedReport(null);
    setIframeLoaded(false);
  };

  return (
    <div className="page">
      <Navbar title="Analytics Reports" />

      <main className="page__content">
        <div className="page__header">
          <h1 className="page__title">Available Reports</h1>
        </div>

        <TileGrid columns={2}>
          {reports.map((report) => (
            <TileCard
              key={report.id}
              icon="📊"
              title={report.title}
              description={report.description}
              onClick={() => handleOpen(report)}
            />
          ))}
        </TileGrid>
      </main>

      <Modal
        isOpen={!!selectedReport}
        title={selectedReport?.title ?? ''}
        onClose={handleClose}
        size="fullscreen"
      >
        {selectedReport && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '1rem' }}>
            <p style={{ color: 'var(--color-text-2)', fontSize: '0.9rem', flexShrink: 0 }}>
              {selectedReport.description}
            </p>
            <div className="report-iframe-container" style={{ flex: 1 }}>
              {!iframeLoaded && (
                <div className="iframe-loading">
                  <span className="spinner" />
                  Loading report…
                </div>
              )}
              <iframe
                src={selectedReport.embedUrl}
                title={selectedReport.title}
                onLoad={() => setIframeLoaded(true)}
                allowFullScreen
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default App;
