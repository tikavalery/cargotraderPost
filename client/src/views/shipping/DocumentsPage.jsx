import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import AppShell from '../../layout/AppShell';
import { usePermissions } from '../../hooks/usePermissions';
import { useToast } from '../../context/ToastContext';
import ShipmentDocumentsPanel from '../../components/shipping/ShipmentDocumentsPanel';

export default function DocumentsPage() {
  const { canUploadShipmentDocuments } = usePermissions();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const shipmentParam = searchParams.get('shipment') || '';
  const [uploadRequest, setUploadRequest] = useState(0);

  return (
    <AppShell
      className="app-shell--shipping"
      searchPlaceholder="Search documents, shipment IDs, file names…"
      breadcrumbs={[
        { label: 'CargoTrader', to: '/dashboard' },
        { label: 'Shipping', to: '/shipping' },
        { label: 'Logistics', to: '/shipping' },
        { label: 'Documents', current: true }
      ]}
      navbarRight={
        canUploadShipmentDocuments ? (
          <button
            type="button"
            className="btn-primary-orange ship-upload-nav-btn"
            onClick={() => setUploadRequest((n) => n + 1)}
          >
            <i className="fas fa-plus" aria-hidden />
            <span className="ship-upload-nav-label">Upload Document</span>
          </button>
        ) : null
      }
    >
      <div className="content ship-page ship-list-page ship-documents-page">
        <ShipmentDocumentsPanel
          showToast={showToast}
          initialShipmentId={shipmentParam}
          uploadRequest={uploadRequest}
        />
      </div>
    </AppShell>
  );
}
