import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
}

/**
 * Renderiza un código QR estándar (ISO/IEC 18004) como SVG puro sin dangerouslySetInnerHTML,
 * 100% compatible con CSP estricta y escaneable por Microsoft/Google Authenticator.
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 184,
  label = 'Código QR de configuración TOTP',
}) => {
  const { pathData, moduleCount } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const parts: string[] = [];

    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (data[row * count + col]) {
          parts.push(`M${col},${row}h1v1h-1z`);
        }
      }
    }

    return { pathData: parts.join(''), moduleCount: count };
  }, [value]);

  const quietZone = 3;
  const viewBoxSize = moduleCount + quietZone * 2;

  return (
    <div className="inline-flex rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-slate-200">
      <svg
        width={size}
        height={size}
        viewBox={`${-quietZone} ${-quietZone} ${viewBoxSize} ${viewBoxSize}`}
        role="img"
        aria-label={label}
        shapeRendering="crispEdges"
      >
        <rect
          x={-quietZone}
          y={-quietZone}
          width={viewBoxSize}
          height={viewBoxSize}
          fill="#ffffff"
        />
        <path d={pathData} fill="#0f172a" />
      </svg>
    </div>
  );
};
