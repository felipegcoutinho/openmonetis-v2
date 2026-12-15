import { QRCodeSVG } from "qrcode.react";
import { formatMobilePairingQrCodeValue } from "../mobile-pairing.presentation";

interface MobilePairingQrCodeProps {
  serverOrigin: string;
  code: string;
}

export function MobilePairingQrCode({ serverOrigin, code }: MobilePairingQrCodeProps) {
  return (
    <div className="grid justify-items-center gap-2 text-center">
      <div
        aria-label="QR Code de pareamento do aplicativo Android"
        className="overflow-hidden rounded-xl border bg-background p-2"
        role="img"
      >
        <QRCodeSVG
          aria-hidden="true"
          className="size-52 max-w-full"
          level="M"
          marginSize={3}
          size={208}
          value={formatMobilePairingQrCodeValue(serverOrigin, code)}
        />
      </div>
      <p className="text-muted-foreground text-xs">
        No aplicativo OpenMonetis para Android, toque em Escanear QR Code e aponte a câmera.
      </p>
    </div>
  );
}
