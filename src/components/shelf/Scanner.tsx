import { useEffect, useId, useRef, useState } from "react";
import { Camera, ImageUp, Loader2 } from "lucide-react";
import { barcodeDigits, isBarcode } from "../../lib/shelfModel";

type CameraState = "starting" | "on" | "denied" | "none" | "insecure" | "failed";

const CAMERA_PROBLEM: Record<Exclude<CameraState, "starting" | "on">, string> = {
  denied: "The camera is blocked for this site. Allow it in your browser's settings, or use a photo or the number below.",
  none: "No camera found. Use a photo or type the number below.",
  insecure: "The camera only works on a secure (https) page. Use a photo or type the number below.",
  failed: "The camera could not start. Use a photo or type the number below.",
};

interface Props {
  /** False while a barcode is being looked up: the camera stays on, reading stops. */
  active: boolean;
  onCode: (code: string) => void;
}

/** Three ways to get a barcode: the live camera, a photo, or typing the number. */
export default function Scanner({ active, onCode }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<CameraState>("starting");
  const [attempt, setAttempt] = useState(0);
  const [photo, setPhoto] = useState<"idle" | "reading" | "nothing">("idle");
  const [typed, setTyped] = useState("");
  const [typedWrong, setTypedWrong] = useState(false);
  const typedErrorId = useId();

  const activeRef = useRef(active);
  activeRef.current = active;
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    const canvas = document.createElement("canvas");

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera(window.isSecureContext ? "none" : "insecure");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
      } catch (e) {
        if (stopped) return;
        const name = e instanceof DOMException ? e.name : "";
        if (name === "NotAllowedError" || name === "SecurityError") setCamera("denied");
        else if (name === "NotFoundError" || name === "OverconstrainedError") setCamera("none");
        else setCamera("failed");
        return;
      }
      const video = videoRef.current;
      if (stopped || !video) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      video.srcObject = stream;
      await video.play().catch(() => {});
      if (stopped) return;
      setCamera("on");

      const { readBarcode } = await import("../../lib/barcodeReader");
      const read = async () => {
        if (stopped) return;
        const ready = activeRef.current && document.visibilityState === "visible" && video.readyState >= 2 && video.videoWidth > 0;
        if (ready) {
          const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (context) {
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            try {
              const code = await readBarcode(context.getImageData(0, 0, canvas.width, canvas.height));
              if (code && !stopped && activeRef.current) onCodeRef.current(code);
            } catch {
              // A frame that could not be read: the next one may be.
            }
          }
        }
        timer = window.setTimeout(read, 160);
      };
      read();
    }

    // Started a moment later, so a mount that is undone at once (React does this in
    // development) never asks for the camera: a phone would show its prompt twice.
    const starter = window.setTimeout(start, 0);
    return () => {
      stopped = true;
      window.clearTimeout(starter);
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [attempt]);

  // A video that was hidden while results were on screen may have paused itself.
  useEffect(() => {
    if (active) videoRef.current?.play().catch(() => {});
  }, [active]);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setPhoto("reading");
    try {
      const { readBarcodeFromFile } = await import("../../lib/barcodeReader");
      const code = await readBarcodeFromFile(file);
      if (code) {
        setPhoto("idle");
        onCode(code);
      } else {
        setPhoto("nothing");
      }
    } catch {
      setPhoto("nothing");
    }
  }

  function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    if (!isBarcode(typed)) {
      setTypedWrong(true);
      return;
    }
    const code = barcodeDigits(typed);
    setTyped("");
    onCode(code);
  }

  const problem = camera !== "starting" && camera !== "on" ? CAMERA_PROBLEM[camera] : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="shelf-viewfinder" data-on={camera === "on"}>
        {/* Always in the page so the stream has somewhere to go; hidden until it plays. */}
        <video ref={videoRef} muted playsInline autoPlay aria-label="Camera preview" hidden={camera !== "on"} />
        {camera === "on" && <div className="shelf-viewfinder-guide" aria-hidden="true" />}
        {camera === "starting" && (
          <p className="flex items-center gap-2 text-sm" role="status">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            Starting the camera…
          </p>
        )}
        {problem && (
          <div className="px-5 text-center">
            <Camera className="w-6 h-6 mx-auto mb-2 opacity-70" aria-hidden="true" />
            <p className="text-sm" role="status">{problem}</p>
            {(camera === "failed" || camera === "denied") && (
              <button type="button" className="mgr-btn mt-3" onClick={() => { setCamera("starting"); setAttempt((n) => n + 1); }}>
                Try the camera again
              </button>
            )}
          </div>
        )}
      </div>
      {camera === "on" && (
        <p className="text-sm text-center" style={{ color: "var(--text-medium)" }}>
          Point the camera at the barcode on the sleeve.
        </p>
      )}

      <div className="flex flex-col gap-2">
        <label className="mgr-btn" data-busy={photo === "reading"}>
          {photo === "reading" ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <ImageUp className="w-4 h-4" aria-hidden="true" />}
          {photo === "reading" ? "Reading the photo…" : "Use a photo of the barcode"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={photo === "reading"}
            onChange={(e) => {
              onPhoto(e.target.files?.[0]);
              e.target.value = ""; // the same photo can be picked again
            }}
          />
        </label>
        {photo === "nothing" && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            No barcode found in that photo. Get closer, keep it flat and in focus, or type the number.
          </p>
        )}

        <form onSubmit={submitTyped} className="flex gap-2" noValidate>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            className="mgr-input"
            placeholder="Or type the barcode number"
            aria-label="Barcode number"
            aria-invalid={typedWrong}
            aria-describedby={typedWrong ? typedErrorId : undefined}
            value={typed}
            onChange={(e) => { setTyped(e.target.value); setTypedWrong(false); }}
          />
          <button type="submit" className="mgr-btn" disabled={!typed.trim()}>Look up</button>
        </form>
        {typedWrong && (
          <p id={typedErrorId} role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            That is not a valid barcode. It has 8, 12 or 13 digits: check them against the sleeve.
          </p>
        )}
      </div>
    </div>
  );
}
