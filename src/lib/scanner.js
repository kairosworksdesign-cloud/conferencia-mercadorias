import { BarcodeScanner } from "@capacitor-mlkit/barcode-scanning";

export async function checkScannerPermission() {
  const { camera } = await BarcodeScanner.checkPermissions();
  return camera; // 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale'
}

export async function requestScannerPermission() {
  const { camera } = await BarcodeScanner.requestPermissions();
  return camera;
}

// Opens ML Kit's native full-screen scanner and resolves with the first
// barcode found, or null if the user backs out without scanning anything.
export async function scanBarcode() {
  const { barcodes } = await BarcodeScanner.scan();
  return barcodes && barcodes.length ? barcodes[0].rawValue : null;
}
